import { useEffect, useState } from 'react';
import { BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { reservationApi } from './api';
import type { Reservation } from './api';
import { initialFilters, MenuScreen } from './Menu';
import { BookingScreen, LookupScreen } from './Reservations';
import { Button, Heading, palette, styles, useLoad } from './ui';

const hero = require('../customer-web/public/home/assets/hero-table-mobile.webp');
const logo = require('../customer-web/public/home/assets/sanmi-mark.png');
const tabs = [
  { id: 'home', label: 'Trang chủ' }, { id: 'menu', label: 'Thực đơn' },
  { id: 'booking', label: 'Đặt bàn' }, { id: 'lookup', label: 'Tra cứu' },
] as const;
type Screen = (typeof tabs)[number]['id'];

function GuestApp() {
  const [screen, setScreen] = useState<Screen>('home');
  const [lookupSeed, setLookupSeed] = useState<Reservation>();
  const [filters, setFilters] = useState(initialFilters);
  const config = useLoad(reservationApi.loadConfig);
  const hours = config.data?.serviceHours;

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'home' || screen === 'booking') return false;
      setScreen('home');
      return true;
    });
    return () => subscription.remove();
  }, [screen]);

  function navigate(next: Screen) {
    if (next === screen) return;
    setScreen(next);
  }

  function manageNewReservation(reservation: Reservation) {
    setLookupSeed(reservation);
    setScreen('lookup');
  }

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style="light" />
      <View style={local.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="SANMI, Trang chủ" onPress={() => navigate('home')}
          style={({ pressed }) => [local.brand, pressed && styles.pressed]}>
          <Image source={logo} style={local.logo} />
          <Text style={local.wordmark}>SANMI</Text>
        </Pressable>
        <Text style={local.seal} accessibilityElementsHidden>三味</Text>
      </View>

      {screen === 'home' && (
        <ScrollView style={styles.page} contentContainerStyle={styles.content}>
          <Image source={hero} resizeMode="cover" style={local.hero}
            accessibilityLabel="Các món ăn Đông Á bày trên bàn gỗ SANMI" accessible />
          <View style={styles.stack}>
            <Heading title="Bàn ăn Đông Á">Gặp nhau bên những món Hàn, Trung và Nhật tại SANMI.</Heading>
            <View style={local.actions}>
              <View style={local.action}><Button label="Đặt bàn" onPress={() => navigate('booking')} testID="home-booking" /></View>
              <View style={local.action}><Button label="Xem thực đơn" kind="outline" onPress={() => navigate('menu')} /></View>
            </View>
          </View>
          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Giờ phục vụ</Text>
            {hours?.map(({ opens, closes }) => <Text style={styles.body} key={opens}>{opens}–{closes}</Text>)}
            {!hours?.length && <Text style={styles.muted}>
              {config.error || config.data ? 'Chưa tải được giờ phục vụ.' : 'Đang tải giờ phục vụ…'}
            </Text>}
            {config.error && <Button label="Tải lại giờ phục vụ" onPress={config.retry} kind="outline" />}
          </View>
        </ScrollView>
      )}
      {screen === 'menu' && <MenuScreen hours={hours} filters={filters} setFilters={setFilters} />}
      <ScrollView style={[styles.page, screen !== 'booking' && local.hidden]} contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <BookingScreen active={screen === 'booking'} config={config} onManage={manageNewReservation}
          onBack={() => navigate('home')} />
      </ScrollView>
      <ScrollView style={[styles.page, screen !== 'lookup' && local.hidden]} contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <LookupScreen key={lookupSeed?.code ?? 'lookup'} active={screen === 'lookup'} seed={lookupSeed} />
      </ScrollView>

      <View accessibilityRole="tablist" style={local.nav}>
        {tabs.map(tab => (
          <Pressable key={tab.id} testID={`tab-${tab.id}`} accessibilityRole="tab"
            accessibilityState={{ selected: screen === tab.id }} onPress={() => navigate(tab.id)}
            style={({ pressed }) => [local.tab, screen === tab.id && local.tabCurrent, pressed && styles.pressed]}>
            <Text numberOfLines={1} style={[local.tabLabel, screen === tab.id && local.tabLabelCurrent]}>{tab.label}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><GuestApp /></SafeAreaProvider>;
}

const local = StyleSheet.create({
  hidden: { display: 'none' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20,
    minHeight: 58, borderBottomWidth: 1, borderBottomColor: palette.line, backgroundColor: palette.page },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44 },
  logo: { width: 34, height: 34 },
  wordmark: { color: palette.text, fontSize: 17, letterSpacing: 4, fontWeight: '700' },
  seal: { color: palette.softRed, borderColor: palette.red, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2 },
  hero: { width: '100%', height: undefined, aspectRatio: 1.28, borderRadius: 12, backgroundColor: palette.card },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  action: { flex: 1, minWidth: 115 },
  nav: { flexDirection: 'row', backgroundColor: palette.panel, borderTopWidth: 1, borderTopColor: palette.line },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderTopWidth: 2, borderTopColor: 'transparent' },
  tabCurrent: { borderTopColor: palette.bronze, backgroundColor: palette.card },
  tabLabel: { fontSize: 13, fontWeight: '600', color: palette.body },
  tabLabelCurrent: { color: palette.bronze },
});
