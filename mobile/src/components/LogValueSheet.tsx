// mobile/src/components/LogValueSheet.tsx
import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, Modal, KeyboardAvoidingView, Platform
} from 'react-native';
import { Habit } from '../types';

interface Props {
  habit: Habit | null;
  currentValue: number;
  onConfirm: (value: number) => void;
  onClose: () => void;
}

export function LogValueSheet({ habit, currentValue, onConfirm, onClose }: Props) {
  const [input, setInput] = useState(String(currentValue || ''));

  useEffect(() => {
    setInput(String(currentValue || ''));
  }, [habit?.id, currentValue]);

  if (!habit) return null;

  function handleConfirm() {
    const val = parseFloat(input);
    if (isNaN(val) || val < 0) return;
    onConfirm(val);
    onClose();
  }

  return (
    <Modal transparent animationType="slide" visible={!!habit} onRequestClose={onClose}>
      <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheet}>
        <Text style={s.title}>{habit.name}</Text>
        <View style={s.row}>
          <TextInput
            style={s.input}
            value={input}
            onChangeText={setInput}
            keyboardType="decimal-pad"
            autoFocus
            placeholder="0"
            placeholderTextColor="#555"
          />
          {habit.unit && <Text style={s.unit}>{habit.unit}</Text>}
        </View>
        {habit.goal && (
          <Text style={s.goal}>Goal: {habit.goal} {habit.unit ?? ''}</Text>
        )}
        <TouchableOpacity style={s.btn} onPress={handleConfirm}>
          <Text style={s.btnText}>Log</Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: '#1c1c1c', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 32, paddingBottom: 48 },
  title: { color: '#fff', fontSize: 20, fontWeight: '700', marginBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  input: { flex: 1, backgroundColor: '#2a2a2a', color: '#fff', borderRadius: 12,
    padding: 16, fontSize: 24, marginRight: 12 },
  unit: { color: '#aaa', fontSize: 18 },
  goal: { color: '#888', fontSize: 14, marginBottom: 20 },
  btn: { backgroundColor: '#6C63FF', borderRadius: 12, padding: 16, alignItems: 'center' },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
