import { useState, useEffect, useCallback } from 'react';
import authUtils from '@/utils/authUtils';
import {
  type SystemFeatureKey,
  type SystemFeaturesPayload,
  FEATURE_STORAGE_KEY,
  FEATURE_EVENT_NAME,
  getStoredFeatureConfig,
  saveStoredFeatureConfig,
  normalizeFeatureConfig,
  isFeatureEnabledForUser,
  isGlobalFeatureEnabled,
} from './featureFlags';

const FEATURES_CACHE_TTL_MS = 30_000;
let sharedInFlightFetch: Promise<SystemFeaturesPayload> | null = null;
let sharedLastFetchedAt = 0;

export function resetFeatureFlagsCacheForTest() {
  sharedInFlightFetch = null;
  sharedLastFetchedAt = 0;
}

export function useFeatureFlags() {
  const [config, setConfig] = useState<SystemFeaturesPayload>(() => getStoredFeatureConfig());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const refresh = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && sharedLastFetchedAt > 0 && now - sharedLastFetchedAt < FEATURES_CACHE_TTL_MS) {
      const cached = getStoredFeatureConfig();
      setConfig(cached);
      setIsLoading(false);
      return cached;
    }

    setIsLoading(true);
    try {
      if (!sharedInFlightFetch) {
        sharedInFlightFetch = (async () => {
          try {
            const response = await fetch('/api/settings/features', { cache: 'no-store' });
            if (response.ok) {
              const result = await response.json();
              if (result?.success && result?.config) {
                const normalized = normalizeFeatureConfig(result.config);
                sharedLastFetchedAt = Date.now();
                saveStoredFeatureConfig(normalized);
                return normalized;
              }
            }
          } catch {
            // Giữ nguyên cấu hình từ localStorage nếu offline
          } finally {
            sharedInFlightFetch = null;
          }
          return getStoredFeatureConfig();
        })();
      }
      const resolved = await sharedInFlightFetch;
      setConfig(resolved);
      return resolved;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setConfig(getStoredFeatureConfig());
    refresh();

    const handleCustomUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<SystemFeaturesPayload>;
      sharedLastFetchedAt = Date.now();
      if (customEvent.detail) {
        setConfig(normalizeFeatureConfig(customEvent.detail));
      } else {
        setConfig(getStoredFeatureConfig());
      }
    };

    const handleStorageUpdate = (e: StorageEvent) => {
      if (e.key === FEATURE_STORAGE_KEY) {
        setConfig(getStoredFeatureConfig());
      }
    };

    window.addEventListener(FEATURE_EVENT_NAME, handleCustomUpdate);
    window.addEventListener('storage', handleStorageUpdate);
    return () => {
      window.removeEventListener(FEATURE_EVENT_NAME, handleCustomUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
    };
  }, [refresh]);

  const updateConfig = useCallback(
    async (nextConfig: SystemFeaturesPayload): Promise<{ success: boolean; error?: string }> => {
      setIsSaving(true);
      const normalized = normalizeFeatureConfig({
        ...nextConfig,
        updatedAt: new Date().toISOString(),
      });

      // Lưu ngay vào localStorage để giao diện phản hồi tức thì
      setConfig(normalized);
      saveStoredFeatureConfig(normalized);

      try {
        const response = await fetch('/api/settings/features', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(normalized),
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          return {
            success: false,
            error: result.error || 'Đã lưu cục bộ nhưng chưa đồng bộ được lên máy chủ.',
          };
        }
        if (result.config) {
          const serverConfig = normalizeFeatureConfig(result.config);
          setConfig(serverConfig);
          saveStoredFeatureConfig(serverConfig);
        }
        return { success: true };
      } catch {
        return {
          success: true, // Vẫn hoạt động tốt với localStorage ở chế độ demo/offline
        };
      } finally {
        setIsSaving(false);
      }
    },
    []
  );

  const isFeatureEnabled = useCallback(
    (featureKey: SystemFeatureKey, customUser?: Record<string, unknown> | null): boolean => {
      const activeUser =
        customUser !== undefined
          ? customUser
          : (authUtils.getUserData() as Record<string, unknown> | null);
      return isFeatureEnabledForUser(featureKey, activeUser, config);
    },
    [config]
  );

  const isGlobalEnabled = useCallback(
    (featureKey: SystemFeatureKey): boolean => {
      return isGlobalFeatureEnabled(featureKey, config);
    },
    [config]
  );

  return {
    config,
    isFeatureEnabled,
    isGlobalEnabled,
    updateConfig,
    isLoading,
    isSaving,
    refresh,
  };
}

export default useFeatureFlags;
