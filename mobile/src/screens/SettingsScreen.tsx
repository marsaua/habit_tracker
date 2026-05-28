// mobile/src/screens/SettingsScreen.tsx
import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, Switch, TouchableOpacity, Alert, Platform
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Notifications from 'expo-notifications';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../api/client';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function registerForPushNotifications(): Promise<string | null> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return null;
  const result = await Notifications.getExpoPushTokenAsync();
  return result.data;
}

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { token, clearAuth } = useAppStore();
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notificationTime, setNotificationTime] = useState(new Date());
  const [showPicker, setShowPicker] = useState(false);

  useEffect(() => {
    registerForPushNotifications().then(pushToken => {
      if (pushToken && token) {
        apiFetch('/settings', {
          method: 'PUT', token,
          body: JSON.stringify({ push_token: pushToken }),
        }).catch(() => {});
      }
    });
  }, [token]);

  async function saveSettings(enabled: boolean, time: Date) {
    if (!token) return;
    const hh = String(time.getHours()).padStart(2, '0');
    const mm = String(time.getMinutes()).padStart(2, '0');
    try {
      await apiFetch('/settings', {
        method: 'PUT', token,
        body: JSON.stringify({ notifications_enabled: enabled, notification_time: `${hh}:${mm}` }),
      });
    } catch { /* silently fail — non-critical preference */ }
  }

  function handleToggle(val: boolean) {
    setNotificationsEnabled(val);
    saveSettings(val, notificationTime);
  }

  function handleTimeChange(_: unknown, date?: Date) {
    setShowPicker(Platform.OS === 'ios');
    if (date) {
      setNotificationTime(date);
      saveSettings(notificationsEnabled, date);
    }
  }

  function handleLogout() {
    Alert.alert('Log out?', '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: clearAuth },
    ]);
  }

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <Text style={s.title}>Settings</Text>

      <View style={s.section}>
        <Text style={s.sectionTitle}>Notifications</Text>
        <View style={s.row}>
          <Text style={s.label}>Daily reminder</Text>
          <Switch value={notificationsEnabled} onValueChange={handleToggle}
            trackColor={{ true: '#6C63FF' }} />
        </View>
        {notificationsEnabled && (
          <TouchableOpacity style={s.row} onPress={() => setShowPicker(true)}>
            <Text style={s.label}>Reminder time</Text>
            <Text style={s.value}>
              {String(notificationTime.getHours()).padStart(2, '0')}:
              {String(notificationTime.getMinutes()).padStart(2, '0')}
            </Text>
          </TouchableOpacity>
        )}
        {showPicker && (
          <DateTimePicker
            value={notificationTime}
            mode="time"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={handleTimeChange}
          />
        )}
      </View>

      <View style={s.section}>
        <Text style={s.sectionTitle}>Account</Text>
        <TouchableOpacity style={[s.row, s.logout]} onPress={handleLogout}>
          <Text style={s.logoutText}>Log out</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d', padding: 24 },
  title: { color: '#fff', fontSize: 22, fontWeight: '700', marginBottom: 32 },
  section: { marginBottom: 32 },
  sectionTitle: { color: '#888', fontSize: 12, fontWeight: '600', textTransform: 'uppercase',
    letterSpacing: 1, marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#1c1c1c' },
  label: { color: '#fff', fontSize: 15 },
  value: { color: '#6C63FF', fontSize: 15 },
  logout: { borderBottomWidth: 0 },
  logoutText: { color: '#f87171', fontSize: 15 },
});
