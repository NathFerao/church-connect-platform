/**
 * Static colour tokens used inside StyleSheet.create() calls.
 *
 * Design: flat neutral surfaces, one accent (the church's primary colour, applied
 * through useAppTheme / useChurchTheme), and hairline dividers instead of
 * stacked, tinted cards. Keep colour use to the accent for active states,
 * primary actions and links.
 */
export const colors = {
  // Brand: fallbacks used until the church's branding loads
  primary: '#4F46E5',
  secondary: '#7C3AED',

  // Light
  background: '#FFFFFF',
  surfaceMuted: '#F2F2F7',
  text: '#1C1C1E',
  textSecondary: '#6E6E73',
  divider: '#E5E5EA',

  // Dark
  backgroundDark: '#000000',
  surfaceMutedDark: '#1C1C1E',
  textDark: '#F2F2F7',
  textSecondaryDark: '#98989F',
  dividerDark: '#2C2C2E',
} as const;

/**
 * Helper: returns the right token set for the current mode.
 * `surface` equals `background` on purpose: content sits flat on the page.
 */
export function getColors(isDark: boolean) {
  return {
    primary: colors.primary,
    secondary: colors.secondary,
    background: isDark ? colors.backgroundDark : colors.background,
    surface: isDark ? colors.backgroundDark : colors.background,
    surfaceMuted: isDark ? colors.surfaceMutedDark : colors.surfaceMuted,
    text: isDark ? colors.textDark : colors.text,
    textSecondary: isDark ? colors.textSecondaryDark : colors.textSecondary,
    divider: isDark ? colors.dividerDark : colors.divider,
  };
}
