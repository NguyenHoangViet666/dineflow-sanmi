import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { createAccess, passwordError, storageKey } from '../shared/session';
import { privateStorage } from '../shared/device';
import { baseUrl, OperationError, request } from './operations';
import { Action, Brand, color, getMessage, Message, ui } from './ui';
import { Workstation } from './Workstation';

const access = createAccess(request, privateStorage, storageKey('waiter', baseUrl), 'tablet');

function SignIn({ warning }: { warning: string }) {
  const [loginError, setLoginError] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [changing, setChanging] = useState(false);
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [changed, setChanged] = useState(false);

  function switchForm() {
    setChanging(!changing);
    setChanged(false);
    setLoginError('');
    setNext('');
    setConfirmation('');
  }

  async function login() {
    if (loggingIn || !username.trim() || !password) return;
    setChanged(false);
    if (changing) {
      const issue = passwordError(password, next, confirmation);
      if (issue) return setLoginError(issue);
    }
    setLoggingIn(true);
    setLoginError('');
    try {
      if (changing) {
        await access.changePassword(username, password, next);
        switchForm();
        setChanged(true);
      } else {
        await access.login(username, password);
      }
      setPassword('');
    } catch (error) {
      if (error instanceof OperationError && error.code === 'PASSWORD_CHANGE_REQUIRED') setChanging(true);
      setLoginError(getMessage(error));
    } finally {
      setLoggingIn(false);
    }
  }

  return (
    <View style={[ui.panel, styles.loginPanel]}>
      <Brand />
      <View style={[ui.rule, { gap: 4 }]}>
        <Text accessibilityRole="header" style={ui.title}>{changing ? 'Đổi mật khẩu' : 'Bàn phục vụ'}</Text>
        <Text style={ui.muted}>{changing ? 'Dùng 12 đến 128 ký tự. Các thiết bị cần đăng nhập lại sau khi đổi.'
          : 'Đăng nhập để xem các phiên được giao.'}</Text>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={ui.label}>Tên đăng nhập</Text>
        <TextInput accessibilityLabel="Tên đăng nhập" autoCapitalize="none" autoComplete="username" autoCorrect={false}
          maxLength={64} editable={!loggingIn} style={ui.input} value={username} onChangeText={setUsername} />
      </View>
      <View style={{ gap: 6 }}>
        <Text style={ui.label}>{changing ? 'Mật khẩu hiện tại' : 'Mật khẩu'}</Text>
        <TextInput accessibilityLabel={changing ? 'Mật khẩu hiện tại' : 'Mật khẩu'} autoComplete="current-password"
          autoCapitalize="none" editable={!loggingIn} secureTextEntry maxLength={128} style={ui.input} value={password}
          onChangeText={setPassword} returnKeyType={changing ? 'next' : 'done'} onSubmitEditing={changing ? undefined : login} />
      </View>
      {changing && <>
        <View style={{ gap: 6 }}>
          <Text style={ui.label}>Mật khẩu mới</Text>
          <TextInput accessibilityLabel="Mật khẩu mới" value={next} onChangeText={setNext} secureTextEntry
            maxLength={128} autoCapitalize="none" editable={!loggingIn} autoComplete="new-password" style={ui.input} />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={ui.label}>Nhập lại mật khẩu mới</Text>
          <TextInput accessibilityLabel="Nhập lại mật khẩu mới" value={confirmation} onChangeText={setConfirmation}
            maxLength={128} autoCapitalize="none" editable={!loggingIn} autoComplete="new-password" style={ui.input}
            secureTextEntry returnKeyType="done" onSubmitEditing={login} />
        </View>
      </>}
      {changed && <Message positive>Đã đổi mật khẩu. Hãy đăng nhập lại.</Message>}
      {!!(loginError || warning) && <Message>{loginError || warning}</Message>}
      <Action label={loggingIn ? 'Đang xử lý…' : changing ? 'Lưu mật khẩu mới' : 'Đăng nhập'} onPress={login}
        primary disabled={loggingIn || !username.trim() || !password} />
      <Action label={changing ? 'Về đăng nhập' : 'Đổi mật khẩu'} disabled={loggingIn} onPress={switchForm} />
    </View>
  );
}

export default function App() {
  const { auth, checking, retry, warning } = useSyncExternalStore(access.subscribe, access.snapshot);
  const expire = useCallback(() => { if (auth) access.expire(auth.token); }, [auth]);
  useEffect(() => {
    access.start();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void access.resume(); });
    return () => subscription.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar style="light" />
        <KeyboardAvoidingView style={ui.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {auth ? <>
            {!!warning && <Message>{warning}</Message>}
            <Workstation key={auth.employee.id} auth={auth} onExpired={expire} logout={access.logout} />
          </> : (
            <ScrollView contentContainerStyle={styles.loginArea} keyboardShouldPersistTaps="handled">
              {checking ? <Text style={ui.muted}>Đang kiểm tra phiên đăng nhập…</Text> : retry ? (
                <View style={[ui.panel, styles.loginPanel]}>
                  <Brand />
                  <Message>{warning}</Message>
                  <Action label="Thử lại" primary onPress={access.restore} />
                  <Action label="Đăng nhập tài khoản khác" onPress={access.logout} />
                </View>
              ) : <SignIn warning={warning} />}
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  loginArea: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 18 },
  loginPanel: { width: '100%', maxWidth: 460, borderTopColor: color.red, borderTopWidth: 3, padding: 24, gap: 16 },
});
