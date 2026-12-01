import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
  Keyboard,
} from 'react-native';
import { TextInput, Button, Text, Divider, ActivityIndicator } from 'react-native-paper';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AuthStackParamList } from '../navigation/AppNavigator';
import { useAuthStore } from '../stores/auth.store';
import { useThemeStore } from '../stores/theme.store';
import { getColors, colors } from '../theme/colors';
import api from '../services/api';

WebBrowser.maybeCompleteAuthSession();

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ?? 'https://church-connect-api-qylf.onrender.com/api/v1';

const OAUTH_REDIRECT_URI = Linking.createURL('auth/callback');

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

export default function RegisterScreen({ navigation }: Props) {
  const { isDark } = useThemeStore();
  const c = getColors(isDark);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const setAuth = useAuthStore((s) => s.setAuth);

  // ── Deep link listener (same as LoginScreen) ───────────────────────────────
  useEffect(() => {
    const handleIncomingUrl = async ({ url }: { url: string }) => {
      if (!url.includes('auth/callback')) return;
      const tokenMatch = url.match(/[?&]token=([^&]+)/);
      if (tokenMatch) await exchangeTokenForAuth(decodeURIComponent(tokenMatch[1]));
    };

    const subscription = Linking.addEventListener('url', handleIncomingUrl);
    Linking.getInitialURL().then((url) => {
      if (url?.includes('auth/callback')) handleIncomingUrl({ url });
    });
    return () => subscription.remove();
  }, []);

  const exchangeTokenForAuth = async (token: string) => {
    setGoogleLoading(true);
    try {
      const { data } = await api.get('/auth/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const user = data.data?.user ?? data.data;
      const churchData = data.data?.church ?? null;
      const church = churchData
        ? {
            id: churchData.id,
            name: churchData.name,
            logoUrl: churchData.logoUrl ?? null,
            primaryColor: churchData.primaryColor ?? colors.primary,
            secondaryColor: churchData.secondaryColor ?? colors.secondary,
          }
        : null;
      await setAuth(user, church, token);
    } catch {
      Alert.alert('Sign-in Failed', 'Could not retrieve your profile. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  // ── Google OAuth ───────────────────────────────────────────────────────────
  const handleGoogleLogin = async () => {
    Keyboard.dismiss();
    setGoogleLoading(true);
    try {
      const authUrl =
        `${API_BASE_URL}/auth/google` +
        `?source=mobile&redirect_uri=${encodeURIComponent(OAUTH_REDIRECT_URI)}`;

      const result = await WebBrowser.openAuthSessionAsync(
        authUrl,
        OAUTH_REDIRECT_URI,
        { createTask: false, showInRecents: false }
      );

      if (result.type === 'success') {
        const tokenMatch = result.url.match(/[?&]token=([^&]+)/);
        if (tokenMatch) await exchangeTokenForAuth(decodeURIComponent(tokenMatch[1]));
      }
    } catch (error: any) {
      Alert.alert('Sign-in Failed', error?.message || 'Something went wrong. Please try again.');
    } finally {
      // Re-enable the buttons whether sign-in succeeded, failed, or was cancelled/dismissed
      setGoogleLoading(false);
    }
  };

  // ── Register ───────────────────────────────────────────────────────────────
  const handleRegister = async () => {
    Keyboard.dismiss();
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !password || !confirmPassword) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }
    if (password.length < 8) {
      Alert.alert('Error', 'Password must be at least 8 characters');
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert('Error', 'Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/auth/register', {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        password,
      });
      const { user, token } = data.data;
      const church = user.church
        ? {
            id: user.church.id,
            name: user.church.name,
            logoUrl: user.church.logoUrl ?? null,
            primaryColor: user.church.primaryColor ?? colors.primary,
            secondaryColor: user.church.secondaryColor ?? colors.secondary,
          }
        : null;
      await setAuth(user, church, token);
    } catch (error: any) {
      Alert.alert('Registration Failed', error?.response?.data?.error || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const goToLogin = () => {
    Keyboard.dismiss();
    setTimeout(() => navigation.navigate('Login'), 50);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: c.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text variant="headlineMedium" style={[styles.title, { color: c.text }]}>
          Create Account
        </Text>
        <Text variant="bodyMedium" style={[styles.subtitle, { color: c.textSecondary }]}>
          Join your church community
        </Text>

        {/* Google button */}
        <TouchableOpacity
          style={[
            styles.googleBtn,
            { backgroundColor: isDark ? '#1F2937' : 'white', borderColor: isDark ? '#374151' : '#D1D5DB' },
            (googleLoading || loading) && styles.btnDisabled,
          ]}
          onPress={handleGoogleLogin}
          disabled={googleLoading || loading}
          activeOpacity={0.8}
        >
          {googleLoading
            ? <ActivityIndicator size={18} color={c.textSecondary} />
            : <Text style={styles.googleG}>G</Text>
          }
          <Text style={[styles.googleBtnText, { color: c.text }]}>Continue with Google</Text>
        </TouchableOpacity>

        {/* Divider */}
        <View style={styles.orRow}>
          <Divider style={[styles.orLine, { backgroundColor: isDark ? '#374151' : '#E5E7EB' }]} />
          <Text variant="bodySmall" style={[styles.orText, { color: c.textSecondary }]}>or</Text>
          <Divider style={[styles.orLine, { backgroundColor: isDark ? '#374151' : '#E5E7EB' }]} />
        </View>

        {/* Form fields */}
        <View style={styles.nameRow}>
          <TextInput
            label="First Name"
            value={firstName}
            onChangeText={setFirstName}
            style={[styles.input, styles.nameInput]}
            mode="outlined"
            autoCapitalize="words"
          />
          <TextInput
            label="Last Name"
            value={lastName}
            onChangeText={setLastName}
            style={[styles.input, styles.nameInput]}
            mode="outlined"
            autoCapitalize="words"
          />
        </View>

        <TextInput
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          style={styles.input}
          mode="outlined"
        />

        <TextInput
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          right={
            <TextInput.Icon
              icon={showPassword ? 'eye-off' : 'eye'}
              onPress={() => setShowPassword((v) => !v)}
            />
          }
          style={styles.input}
          mode="outlined"
        />

        <TextInput
          label="Confirm Password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry={!showConfirm}
          right={
            <TextInput.Icon
              icon={showConfirm ? 'eye-off' : 'eye'}
              onPress={() => setShowConfirm((v) => !v)}
            />
          }
          style={styles.input}
          mode="outlined"
        />

        <Text variant="bodySmall" style={[styles.passwordHint, { color: c.textSecondary }]}>
          Password must be at least 8 characters
        </Text>

        <Button
          mode="contained"
          onPress={handleRegister}
          loading={loading}
          disabled={loading || googleLoading}
          style={styles.button}
        >
          Create Account
        </Button>

        <View style={styles.loginRow}>
          <Text variant="bodyMedium" style={{ color: c.textSecondary }}>
            Already have an account?{' '}
          </Text>
          <TouchableOpacity onPress={goToLogin}>
            <Text variant="bodyMedium" style={styles.loginLink}>Sign in</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  title: { fontWeight: 'bold', marginBottom: 8 },
  subtitle: { marginBottom: 28 },
  googleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    borderWidth: 1.5, borderRadius: 8, paddingVertical: 12, marginBottom: 20,
  },
  btnDisabled: { opacity: 0.6 },
  googleG: { fontSize: 17, fontWeight: '800', color: '#4285F4' },
  googleBtnText: { fontSize: 15, fontWeight: '600' },
  orRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  orLine: { flex: 1, height: 1 },
  orText: { marginHorizontal: 12 },
  nameRow: { flexDirection: 'row', gap: 12 },
  nameInput: { flex: 1 },
  input: { marginBottom: 14 },
  passwordHint: { marginBottom: 20, marginTop: -8 },
  button: { marginTop: 4 },
  loginRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  loginLink: { color: colors.primary, fontWeight: '600' },
});