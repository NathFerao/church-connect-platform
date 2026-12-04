import { colors, getColors } from '../../src/theme/colors';

describe('getColors', () => {
  it('returns the light palette: white surfaces, one accent, hairline dividers', () => {
    expect(getColors(false)).toEqual({
      primary: '#4F46E5', secondary: '#7C3AED',
      background: '#FFFFFF', surface: '#FFFFFF', surfaceMuted: '#F2F2F7',
      text: '#1C1C1E', textSecondary: '#6E6E73', divider: '#E5E5EA',
    });
  });

  it('returns the dark palette: black surfaces, same accent, dim dividers', () => {
    expect(getColors(true)).toEqual({
      primary: '#4F46E5', secondary: '#7C3AED',
      background: '#000000', surface: '#000000', surfaceMuted: '#1C1C1E',
      text: '#F2F2F7', textSecondary: '#98989F', divider: '#2C2C2E',
    });
  });

  it('keeps surfaces flat: cards sit on the background, not on a tinted layer', () => {
    for (const isDark of [false, true]) {
      const c = getColors(isDark);
      expect(c.surface).toBe(c.background);
    }
  });

  it('keeps the default brand colours as fallbacks', () => {
    expect(colors.primary).toBe('#4F46E5');
    expect(colors.secondary).toBe('#7C3AED');
  });
});
