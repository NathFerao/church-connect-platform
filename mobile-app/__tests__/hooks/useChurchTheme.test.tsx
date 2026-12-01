import { renderHook } from '@testing-library/react-native';
import { MD3DarkTheme, MD3LightTheme } from 'react-native-paper';
import { useChurchTheme } from '../../src/hooks/useChurchTheme';
import { useThemeStore } from '../../src/stores/theme.store';
import { resetStores, setLoggedIn } from '../helpers/render';
import { makeChurch, makeUser } from '../helpers/fixtures';

beforeEach(() => resetStores());

describe('useChurchTheme', () => {
  it('builds a light MD3 theme with the default colours when there is no church', () => {
    const { result } = renderHook(() => useChurchTheme());
    const t = result.current;
    expect(t.dark).toBe(false);
    expect(t.colors.background).toBe(MD3LightTheme.colors.background);
    expect(t.colors.primary).toBe('#4F46E5');
    expect(t.colors.secondary).toBe('#7C3AED');
    expect(t.colors.primaryContainer).toBe('#4F46E518');
    expect(t.colors.secondaryContainer).toBe('#7C3AED18');
  });

  it("uses the church's colours", () => {
    setLoggedIn(makeUser(), makeChurch({ primaryColor: '#112233', secondaryColor: '#445566' }));
    const { result } = renderHook(() => useChurchTheme());
    expect(result.current.colors.primary).toBe('#112233');
    expect(result.current.colors.secondary).toBe('#445566');
    expect(result.current.colors.primaryContainer).toBe('#11223318');
    expect(result.current.colors.secondaryContainer).toBe('#44556618');
  });

  it('builds on the MD3 dark theme with a stronger container tint in dark mode', () => {
    useThemeStore.setState({ isDark: true });
    setLoggedIn(makeUser(), makeChurch({ primaryColor: '#112233', secondaryColor: '#445566' }));
    const { result } = renderHook(() => useChurchTheme());
    const t = result.current;
    expect(t.dark).toBe(true);
    expect(t.colors.background).toBe(MD3DarkTheme.colors.background);
    expect(t.colors.primary).toBe('#112233');
    expect(t.colors.primaryContainer).toBe('#11223333');
    expect(t.colors.secondaryContainer).toBe('#44556633');
  });
});
