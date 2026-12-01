import { renderHook, act } from '@testing-library/react-native';
import { useAppTheme } from '../../src/hooks/useAppTheme';
import { getColors } from '../../src/theme/colors';
import { useThemeStore } from '../../src/stores/theme.store';
import { resetStores, setLoggedIn } from '../helpers/render';
import { makeChurch, makeUser } from '../helpers/fixtures';

beforeEach(() => resetStores());

describe('useAppTheme', () => {
  it('uses the default brand colours when there is no church', () => {
    const { result } = renderHook(() => useAppTheme());
    expect(result.current).toEqual({
      isDark: false, c: getColors(false), primary: '#4F46E5', secondary: '#7C3AED',
    });
  });

  it("applies the church's primary and secondary colours", () => {
    setLoggedIn(makeUser(), makeChurch({ primaryColor: '#AA0000', secondaryColor: '#00BB00' }));
    const { result } = renderHook(() => useAppTheme());
    expect(result.current.primary).toBe('#AA0000');
    expect(result.current.secondary).toBe('#00BB00');
  });

  it('switches the surface palette with dark mode', () => {
    const { result } = renderHook(() => useAppTheme());
    act(() => useThemeStore.setState({ isDark: true }));
    expect(result.current.isDark).toBe(true);
    expect(result.current.c).toEqual(getColors(true));
  });
});
