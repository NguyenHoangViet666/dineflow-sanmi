import React, { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View, Pressable, Platform } from 'react-native';

const baseUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000');

const p0Modules = [
  { index: '01', name: 'Bàn phụ trách', detail: 'Theo dõi các bàn đang mở phiên phục vụ' },
  { index: '02', name: 'Phiếu nháp tại bàn', detail: 'Ghi nhận món Hàn · Trung · Nhật theo yêu cầu khách' },
  { index: '03', name: 'Gửi lượt gọi món', detail: 'Bồi bàn xác nhận và chuyển từng đợt món xuống bếp' },
  { index: '04', name: 'Báo món từ KDS', detail: 'Nhận thông báo khi món hoàn tất để dọn lên bàn' },
];

export default function App() {
  const [status, setStatus] = useState('Not checked');

  async function checkApi() {
    setStatus('Checking API...');
    try {
      const [healthResponse, infoResponse] = await Promise.all([
        fetch(`${baseUrl}/healthz`),
        fetch(`${baseUrl}/api/v1/info`),
      ]);
      if (!healthResponse.ok || !infoResponse.ok) {
        throw new Error(`HTTP ${healthResponse.status} / ${infoResponse.status}`);
      }
      const [health, info] = await Promise.all([
        healthResponse.json(),
        infoResponse.json(),
      ]);
      setStatus(`API: ${health.status} · ${info.restaurant} (${info.apiVersion})`);
    } catch {
      setStatus('Cannot reach API. Review EXPO_PUBLIC_API_URL and network.');
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topRule} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <View style={styles.brandRow}>
            <Text style={styles.brandWord}>SANMI</Text>
            <View style={styles.sealBox}>
              <Text style={styles.sealText}>三味</Text>
            </View>
          </View>
          <Text style={styles.stationTag}>DINEFLOW · TABLET</Text>
        </View>

        <View style={styles.heroBlock}>
          <Text style={styles.eyebrow}>SỔ PHỤC VỤ TẠI BÀN</Text>
          <Text style={styles.title}>Waiter Mobile</Text>
          <Text style={styles.body}>
            Khung ứng dụng tuần 1 với tông gỗ trầm dịu mắt dưới ánh đèn lồng. Đăng nhập nhân viên, phiên bàn, gửi lượt món và đồng bộ KDS sẽ được triển khai ở các chặng P0 tiếp theo.
          </Text>
        </View>

        <View style={styles.lacquerCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.section}>Kết nối máy chủ</Text>
            <Text style={styles.cardCode}>PING</Text>
          </View>
          <Text style={styles.metaLabel}>Target API: {baseUrl}</Text>
          <View style={styles.statusBox}>
            <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={checkApi}
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          >
            <Text style={styles.buttonText}>Check backend</Text>
          </Pressable>
        </View>

        <View style={styles.timberCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.section}>Lộ trình phân hệ P0</Text>
            <Text style={styles.cardCode}>PLACEHOLDER</Text>
          </View>
          {p0Modules.map((item, idx) => (
            <View
              key={item.index}
              style={[styles.moduleRow, idx > 0 && styles.moduleRowBorder]}
            >
              <Text style={styles.moduleIndex}>{item.index}</Text>
              <View style={styles.moduleCopy}>
                <Text style={styles.moduleTitle}>{item.name}</Text>
                <Text style={styles.moduleDetail}>{item.detail}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#140f0c',
  },
  topRule: {
    height: 3,
    backgroundColor: '#992b21',
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingVertical: 26,
    gap: 20,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#3a2b21',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandWord: {
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: 3,
    color: '#f2e6d4',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
  },
  sealBox: {
    borderWidth: 1,
    borderColor: '#ba4638',
    backgroundColor: 'rgba(153, 43, 33, 0.22)',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  sealText: {
    fontSize: 11,
    color: '#eb9d8e',
    letterSpacing: 1,
  },
  stationTag: {
    fontSize: 11,
    letterSpacing: 1.6,
    color: '#8a7560',
  },
  heroBlock: {
    gap: 8,
    paddingBottom: 6,
  },
  eyebrow: {
    fontSize: 12,
    color: '#d5a168',
    letterSpacing: 2,
    fontWeight: '600',
  },
  title: {
    fontSize: 34,
    fontWeight: '600',
    color: '#f2e6d4',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
  },
  body: {
    fontSize: 15,
    lineHeight: 24,
    color: '#b9a58f',
  },
  lacquerCard: {
    backgroundColor: '#1f1712',
    padding: 20,
    borderWidth: 1,
    borderColor: '#5c4332',
    borderTopWidth: 2,
    borderTopColor: '#992b21',
    gap: 12,
  },
  timberCard: {
    backgroundColor: '#1b1410',
    padding: 20,
    borderWidth: 1,
    borderColor: '#3a2b21',
    borderLeftWidth: 3,
    borderLeftColor: '#a6794b',
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  section: {
    fontSize: 19,
    fontWeight: '600',
    color: '#f2e6d4',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
  },
  cardCode: {
    fontSize: 11,
    letterSpacing: 1.4,
    color: '#8a7560',
    borderWidth: 1,
    borderColor: '#3a2b21',
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  metaLabel: {
    fontSize: 13,
    color: '#8a7560',
  },
  statusBox: {
    backgroundColor: '#0d0907',
    borderWidth: 1,
    borderColor: '#3a2b21',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  status: {
    fontSize: 14,
    color: '#d5a168',
  },
  button: {
    alignSelf: 'flex-start',
    backgroundColor: '#992b21',
    borderWidth: 1,
    borderColor: '#ba4638',
    paddingHorizontal: 20,
    paddingVertical: 12,
    marginTop: 2,
  },
  buttonPressed: {
    backgroundColor: '#7f2219',
  },
  buttonText: {
    color: '#fff4e6',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  moduleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 10,
  },
  moduleRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#31241b',
  },
  moduleIndex: {
    fontSize: 13,
    color: '#d5a168',
    letterSpacing: 1,
    paddingTop: 2,
    minWidth: 24,
  },
  moduleCopy: {
    flex: 1,
    gap: 2,
  },
  moduleTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#f2e6d4',
  },
  moduleDetail: {
    fontSize: 13,
    lineHeight: 20,
    color: '#b9a58f',
  },
});
