import AsyncStorage from '@react-native-async-storage/async-storage';
import { useThemeStore } from '../../src/stores/theme.store';

const KEY = '@church_connect_dark_mode';

beforeEach(async () => {
  await AsyncStorage.clear();
  useThemeStore.setState({ isDark: false, isLoaded: false });
});

describe('theme store', () => {
  it('defaults to light mode, not loaded', () => {
    expect(useThemeStore.getState()).toMatchObject({ isDark: false, isLoaded: false });
  });

  it('loadTheme reads "true" from AsyncStorage as dark mode', async () => {
    await AsyncStorage.setItem(KEY, 'true');
    await useThemeStore.getState().loadTheme();
    expect(useThemeStore.getState()).toMatchObject({ isDark: true, isLoaded: true });
  });

  it('loadTheme treats a missing value as light mode', async () => {
    await useThemeStore.getState().loadTheme();
    expect(useThemeStore.getState()).toMatchObject({ isDark: false, isLoaded: true });
  });

  it('loadTheme still marks the theme loaded when storage throws', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('boom'));
    await useThemeStore.getState().loadTheme();
    expect(useThemeStore.getState()).toMatchObject({ isDark: false, isLoaded: true });
  });

  it('toggleDark flips the value and persists it', async () => {
    await useThemeStore.getState().toggleDark();
    expect(useThemeStore.getState().isDark).toBe(true);
    expect(await AsyncStorage.getItem(KEY)).toBe('true');

    await useThemeStore.getState().toggleDark();
    expect(useThemeStore.getState().isDark).toBe(false);
    expect(await AsyncStorage.getItem(KEY)).toBe('false');
  });

  it('setDark sets and persists an explicit value', async () => {
    await useThemeStore.getState().setDark(true);
    expect(useThemeStore.getState().isDark).toBe(true);
    expect(await AsyncStorage.getItem(KEY)).toBe('true');
  });

  it('a persisted preference survives a reload', async () => {
    await useThemeStore.getState().setDark(true);
    useThemeStore.setState({ isDark: false, isLoaded: false });
    await useThemeStore.getState().loadTheme();
    expect(useThemeStore.getState().isDark).toBe(true);
  });
});
