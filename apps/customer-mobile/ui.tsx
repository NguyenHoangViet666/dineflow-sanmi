import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';

export const palette = {
  page: '#171310', panel: '#241c17', card: '#2d211b', line: '#594335',
  text: '#fbecdb', body: '#dfc8b5', secondary: '#bfaa98', bronze: '#e5b57d',
  red: '#a7362e', softRed: '#ffb5a7', green: '#b9d4a7',
};

export function useLoad<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ data?: T; error?: string }>({});

  useEffect(() => {
    let active = true;
    load().then(
      data => { if (active) setState({ data }); },
      error => { if (active) setState({ error: error.message }); },
    );
    return () => { active = false; };
  }, [load, attempt]);

  return {
    ...state,
    retry() {
      setState({});
      setAttempt(previous => previous + 1);
    },
  };
}

export function Button({ label, onPress, kind = 'main', disabled, testID }: {
  label: string; onPress: () => void; kind?: 'main' | 'outline' | 'danger'; disabled?: boolean; testID?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} testID={testID} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, kind !== 'main' && styles.outline,
        kind === 'danger' && styles.danger, disabled && styles.disabled, pressed && styles.pressed]}>
      <Text style={[styles.buttonText, kind === 'danger' && styles.errorText]}>{label}</Text>
    </Pressable>
  );
}

export function Choice({ label, detail, selected, onPress, testID }: {
  label: string; detail?: string; selected: boolean; onPress: () => void; testID?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={detail ? detail + ', ' + label : label}
      accessibilityState={{ selected }} testID={testID} onPress={onPress}
      style={({ pressed }) => [styles.choice, selected && styles.choiceSelected, pressed && styles.pressed]}>
      {detail && <Text style={styles.choiceDetail}>{detail}</Text>}
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={palette.secondary} selectionColor={palette.bronze}
        style={styles.input} {...props} />
    </View>
  );
}

export function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {children && <Text style={styles.body}>{children}</Text>}
    </View>
  );
}

export function Notice({ message, tone = 'error' }: { message: string; tone?: 'error' | 'neutral' }) {
  return (
    <View style={[styles.notice, tone === 'error' && styles.noticeError]}>
      <Text accessibilityLiveRegion="polite" role={tone === 'error' ? 'alert' : 'status'}
        style={[styles.body, tone === 'error' && styles.errorText]}>{message}</Text>
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={palette.bronze} />
      <Text accessibilityLiveRegion="polite" style={styles.body}>{label}</Text>
    </View>
  );
}

const serif = Platform.select({ android: 'serif', ios: 'Georgia', default: 'Georgia, serif' });

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.page },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 22, gap: 22 },
  stack: { gap: 14 },
  form: { gap: 20 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  heading: { gap: 8 },
  title: { color: palette.text, fontFamily: serif, fontSize: 34, lineHeight: 43 },
  sectionTitle: { color: palette.text, fontFamily: serif, fontSize: 24, lineHeight: 31 },
  body: { color: palette.body, fontSize: 15, lineHeight: 24 },
  label: { color: palette.text, fontSize: 15, lineHeight: 22, fontWeight: '600' },
  muted: { color: palette.secondary, fontSize: 13, lineHeight: 20 },
  accent: { color: palette.bronze, fontSize: 14, lineHeight: 22, fontWeight: '600' },
  field: { gap: 7 },
  input: { backgroundColor: palette.panel, borderWidth: 1, borderColor: palette.line, borderRadius: 8,
    color: palette.text, fontSize: 16, minHeight: 52, paddingHorizontal: 13, paddingVertical: 9 },
  button: { minHeight: 50, borderWidth: 1, borderColor: palette.red, backgroundColor: palette.red, borderRadius: 8,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 10 },
  outline: { borderColor: palette.line, backgroundColor: palette.panel },
  danger: { borderColor: palette.red },
  disabled: { opacity: 0.58 },
  pressed: { opacity: 0.76 },
  buttonText: { color: palette.text, textAlign: 'center', fontSize: 15, fontWeight: '700', lineHeight: 22 },
  choice: { borderWidth: 1, borderColor: palette.line, borderRadius: 8, backgroundColor: palette.panel,
    minHeight: 46, paddingHorizontal: 12, paddingVertical: 7, justifyContent: 'center', alignItems: 'center' },
  choiceSelected: { borderColor: palette.bronze, backgroundColor: palette.card },
  choiceText: { color: palette.body, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  choiceTextSelected: { color: palette.bronze },
  choiceDetail: { color: palette.secondary, fontSize: 11, lineHeight: 17 },
  notice: { backgroundColor: palette.panel, borderLeftColor: palette.bronze, borderLeftWidth: 3, padding: 12 },
  noticeError: { borderLeftColor: palette.red },
  errorText: { color: palette.softRed },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  card: { borderWidth: 1, borderColor: palette.line, borderRadius: 10, padding: 15, backgroundColor: palette.panel, gap: 10 },
});
