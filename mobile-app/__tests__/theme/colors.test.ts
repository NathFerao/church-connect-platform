import { colors, getColors } from '../../src/theme/colors';

describe('getColors', () => {
  it('returns the light palette', () => {
    expect(getColors(false)).toEqual({
      primary: '#4F46E5', secondary: '#7C3AED',
      background: '#F9FAFB', surface: '#FFFFFF', text: '#111827', textSecondary: '#6B7280',
    });
  });

  it('returns the dark palette', () => {
    expect(getColors(true)).toEqual({
      primary: '#4F46E5', secondary: '#7C3AED',
      background: '#111827', surface: '#1F2937', text: '#F9FAFB', textSecondary: '#9CA3AF',
    });
  });

  it('keeps the default brand colours as fallbacks', () => {
    expect(colors.primary).toBe('#4F46E5');
    expect(colors.secondary).toBe('#7C3AED');
  });
});
