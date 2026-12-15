import {
  DEFAULT_FEATURE_CONFIG,
  isGlobalFeatureEnabled,
  normalizeFeatureConfig,
  type SystemFeatureKey,
  type SystemFeaturesPayload,
} from './featureFlags';

const SETTINGS_KEY = 'system_features_config';

interface LooseSupabaseClient {
  from?: (table: string) => {
    select?: (columns: string) => {
      eq?: (column: string, value: string) => {
        maybeSingle?: () => PromiseLike<{ data?: { value?: unknown } | null; error?: unknown }>;
      };
    };
  };
}

/**
 * Đọc cấu hình Feature Flags từ bảng `app_settings` phía Server.
 * An toàn tuyệt đối với môi trường unit test mock (tự động fallback về DEFAULT_FEATURE_CONFIG).
 */
export async function fetchServerFeatureConfig(
  supabase: unknown
): Promise<SystemFeaturesPayload> {
  try {
    const client = supabase as LooseSupabaseClient | null | undefined;
    const maybeSingleFn = client
      ?.from?.('app_settings')
      ?.select?.('value')
      ?.eq?.('key', SETTINGS_KEY)?.maybeSingle;

    if (typeof maybeSingleFn !== 'function') {
      return DEFAULT_FEATURE_CONFIG;
    }

    const res = await maybeSingleFn();
    if (!res || res.error || !res.data || !res.data.value) {
      return DEFAULT_FEATURE_CONFIG;
    }

    return normalizeFeatureConfig(res.data.value as Partial<SystemFeaturesPayload>);
  } catch {
    return DEFAULT_FEATURE_CONFIG;
  }
}

export async function isServerModuleEnabled(
  supabase: unknown,
  featureKey: SystemFeatureKey
): Promise<boolean> {
  const config = await fetchServerFeatureConfig(supabase);
  return isGlobalFeatureEnabled(featureKey, config);
}
