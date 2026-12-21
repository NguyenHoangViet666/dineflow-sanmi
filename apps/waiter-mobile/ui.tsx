import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { OperationError } from './operations';

export const color = {
  background: '#120e0b', panel: '#201812', raised: '#2a1f17', line: '#4e382a',
  gold: '#e4af74', cream: '#f8edda', muted: '#c5af99', jade: '#b2da98',
  rose: '#ffb2a0', red: '#ac3628', paper: '#f1e2c8', ink: '#271910', brown: '#704731',
};
export const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' });
const number = new Intl.NumberFormat('vi-VN');
export const money = (price: number) => number.format(price) + ' ₫';
export const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
export const hasAllergy = (note: string) => /di ung|allerg|phan ve/.test(fold(note));

export function getMessage(error: unknown) {
  return error instanceof OperationError ? error.message : 'Thao tác chưa thành công. Vui lòng thử lại.';
}

export function getStatus(error: unknown) {
  return error instanceof OperationError ? error.status : 0;
}

export function Action({ label, onPress, disabled = false, primary = false, accessibilityLabel, selected, compact }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  accessibilityLabel?: string;
  selected?: boolean;
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, selected }}
      onPress={onPress}
      disabled={disabled}
      style={state => [
        ui.button, primary && ui.primary, compact && ui.compact, selected && ui.selected,
        state.pressed && ui.pressed, 'focused' in state && state.focused === true && ui.focused,
        disabled && ui.disabled,
      ]}
    >
      <Text style={[ui.buttonLabel, selected && { color: color.ink }]}>{label}</Text>
    </Pressable>
  );
}

export function Message({ children, positive = false }: { children: string; positive?: boolean }) {
  return (
    <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[ui.error, positive && ui.success]}>
      {children}
    </Text>
  );
}

export function Brand() {
  return (
    <View style={ui.row}>
      <Image source={require('../customer-web/public/home/assets/sanmi-mark.png')} style={{ width: 32, height: 32 }} />
      <Text style={ui.brand}>SANMI</Text>
    </View>
  );
}

export const ui = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  stack: { gap: 12 },
  topbar: {
    paddingVertical: 8, paddingHorizontal: 18, backgroundColor: '#110c09',
    borderBottomColor: color.line, borderBottomWidth: 1, borderTopColor: color.red, borderTopWidth: 2,
  },
  brand: { fontFamily: serif, fontSize: 21, fontWeight: '700', color: color.cream, letterSpacing: 3 },
  title: { fontFamily: serif, fontSize: 30, fontWeight: '600', color: color.cream },
  heading: { fontFamily: serif, fontWeight: '700', fontSize: 22, color: color.cream },
  label: { fontWeight: '600', fontSize: 15, lineHeight: 21, color: color.cream },
  muted: { color: color.muted, fontSize: 14, lineHeight: 20 },
  kicker: { color: color.gold, fontSize: 12, fontWeight: '700', letterSpacing: 1.35 },
  panel: {
    backgroundColor: color.panel, borderColor: color.line, borderWidth: 1, borderRadius: 8,
    padding: 16, minWidth: 0, gap: 14,
  },
  input: {
    borderColor: '#805f43', borderWidth: 1, borderRadius: 5, paddingVertical: 9,
    paddingHorizontal: 12, minHeight: 48, color: color.cream, backgroundColor: '#120d0a', fontSize: 16,
  },
  button: {
    alignItems: 'center', justifyContent: 'center', minHeight: 48, minWidth: 48,
    paddingHorizontal: 16, paddingVertical: 8, borderWidth: 1, borderColor: '#745239',
    borderRadius: 6, backgroundColor: '#261b14',
  },
  primary: { backgroundColor: color.red, borderColor: '#d05b45' },
  compact: { paddingHorizontal: 10, minHeight: 44, minWidth: 44 },
  selected: { backgroundColor: color.gold, borderColor: color.gold },
  buttonLabel: { color: color.cream, textAlign: 'center', fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.76 },
  focused: { borderColor: color.gold },
  disabled: { opacity: 0.55 },
  error: {
    color: color.rose, lineHeight: 21, paddingVertical: 9, paddingHorizontal: 12, borderWidth: 1,
    borderColor: '#984e42', borderRadius: 5, backgroundColor: '#3c211b',
  },
  success: { color: color.jade, backgroundColor: '#1e2819', borderColor: '#557046' },
  rule: { borderTopColor: color.line, borderTopWidth: 1, paddingTop: 12 },
});
