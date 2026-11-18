import React, { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View, Pressable, Platform } from 'react-native';

const baseUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000');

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
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>SANMI / DineFlow</Text>
        <Text style={styles.title}>Waiter Mobile</Text>
        <Text style={styles.body}>
          Week-1 application skeleton. Authentication, dining sessions, order batches,
          and KDS integration will be implemented after architecture and API design.
        </Text>
        <View style={styles.card}>
          <Text style={styles.section}>Connectivity</Text>
          <Text style={styles.body}>Target API: {baseUrl}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>
          <Pressable accessibilityRole="button" onPress={checkApi} style={styles.button}>
            <Text style={styles.buttonText}>Check backend</Text>
          </Pressable>
        </View>
        <View style={styles.card}>
          <Text style={styles.section}>Future P0 modules</Text>
          <Text style={styles.body}>Assigned tables / Draft order / Order submission / Kitchen updates</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f6f8' },
  content: { flexGrow: 1, padding: 28, gap: 14 },
  eyebrow: { fontSize: 13, color: '#59677a', letterSpacing: 1.2, fontWeight: '600' },
  title: { fontSize: 30, fontWeight: '800', color: '#17212e', marginBottom: 8 },
  body: { fontSize: 16, lineHeight: 24, color: '#465365' },
  card: { backgroundColor: 'white', padding: 20, borderRadius: 16, gap: 12 },
  section: { fontSize: 20, fontWeight: '700', color: '#17212e' },
  status: { fontSize: 14, color: '#24486a' },
  button: { alignSelf: 'flex-start', backgroundColor: '#17212e', paddingHorizontal: 18, paddingVertical: 13, borderRadius: 9 },
  buttonText: { color: 'white', fontWeight: '700' }
});
