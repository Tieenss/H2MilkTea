'use client';

import React, { useSyncExternalStore } from 'react';
import {
  DEFAULT_THEME_ID,
  THEMES_REGISTRY,
  type ThemeDefinition,
  type ThemeId,
} from '@/lib/themes/registry';
import { getAppearanceSettings } from '@/lib/settings/appearanceSettings';
import {
  THEME_ICON_PACKS,
  resolveFeatureIconKey,
  type FeatureIconKey,
} from '@/lib/themes/iconPacks';

function subscribeToTheme(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onStoreChange();
  window.addEventListener('h2_appearance_settings_updated', handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener('h2_appearance_settings_updated', handler);
    window.removeEventListener('storage', handler);
  };
}

function getClientThemeSnapshot(): ThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME_ID;
  return getAppearanceSettings().themeId;
}

function getServerThemeSnapshot(): ThemeId {
  return DEFAULT_THEME_ID;
}

/**
 * Hook an toàn Hydration (dùng useSyncExternalStore) trả về ThemeId đang kích hoạt.
 */
export function useActiveThemeId(): ThemeId {
  return useSyncExternalStore(
    subscribeToTheme,
    getClientThemeSnapshot,
    getServerThemeSnapshot
  );
}

export function useActiveTheme(): ThemeDefinition {
  const id = useActiveThemeId();
  return THEMES_REGISTRY[id] || THEMES_REGISTRY[DEFAULT_THEME_ID];
}

export interface ThemeIconProps {
  name?: FeatureIconKey;
  href?: string;
  itemName?: string;
  themeIdOverride?: ThemeId;
  className?: string;
}

export function ThemeIcon({
  name,
  href,
  itemName,
  themeIdOverride,
  className,
}: ThemeIconProps) {
  const activeThemeId = useActiveThemeId();
  const effectiveThemeId = themeIdOverride || activeThemeId;
  const themeDef = THEMES_REGISTRY[effectiveThemeId] || THEMES_REGISTRY[DEFAULT_THEME_ID];
  const iconKey = name || resolveFeatureIconKey(href, itemName);
  const IconComp = THEME_ICON_PACKS[effectiveThemeId][iconKey];

  return <IconComp className={className} strokeWidth={themeDef.iconStrokeWidth} />;
}
