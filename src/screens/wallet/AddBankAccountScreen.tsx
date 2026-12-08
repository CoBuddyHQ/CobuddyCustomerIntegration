import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, StatusBar,
  TextInput, ScrollView, Alert, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { walletApi } from '../../services/api';

export const AddBankAccountScreen = () => {
  const { t } = useTranslation('wallet.addBankAccount');
  const { smartGoBack } = useSmartNavigation();
  const [accName, setAccName] = useState('');
  const [accNumber, setAccNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const cleanAcc = accNumber.replace(/\D/g, '');
  const cleanIfsc = ifsc.trim().toUpperCase();
  const isValid = accName.trim().length >= 2 && cleanAcc.length >= 9 && /^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc);

  const handleSave = async () => {
    if (!isValid || isSaving) return;
    setIsSaving(true);
    try {
      await walletApi.addBankAccount({
        accName: accName.trim(),
        accNumber: cleanAcc,
        ifsc: cleanIfsc,
      });
      Alert.alert('Bank Account Linked', 'Your bank account is verified and ready for withdrawals.', [
        { text: 'OK', onPress: () => smartGoBack() },
      ]);
    } catch (e: any) {
      Alert.alert('Failed to Link Bank', e?.response?.data?.message || e?.message || 'Please check account details.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => smartGoBack()}
          accessibilityRole="button"
          accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Add Bank Account')}</Text>
        <View style={styles.backButton} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.infoBanner}>
            <Icon name="bank-check" size={20} color={theme.colors.primary} />
            <Text style={styles.infoText}>
              Withdrawals are transferred directly to your linked bank account. Only masked account digits are displayed.
            </Text>
          </View>

          <Text style={styles.label}>ACCOUNT HOLDER NAME</Text>
          <TextInput
            style={styles.input}
            value={accName}
            onChangeText={setAccName}
            placeholder="Full name as on bank passbook"
            placeholderTextColor={theme.colors.textSecondary}
            autoCapitalize="words"
          />

          <Text style={styles.label}>ACCOUNT NUMBER</Text>
          <TextInput
            style={styles.input}
            value={accNumber}
            onChangeText={(txt) => setAccNumber(txt.replace(/\D/g, '').slice(0, 18))}
            placeholder="Enter 9–18 digit account number"
            placeholderTextColor={theme.colors.textSecondary}
            keyboardType="number-pad"
            maxLength={18}
          />

          <Text style={styles.label}>IFSC CODE</Text>
          <TextInput
            style={styles.input}
            value={ifsc}
            onChangeText={(txt) => setIfsc(txt.toUpperCase().slice(0, 11))}
            placeholder="HDFC0001234"
            placeholderTextColor={theme.colors.textSecondary}
            autoCapitalize="characters"
            maxLength={11}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.saveBtn, (!isValid || isSaving) && styles.saveBtnDisabled]}
          disabled={!isValid || isSaving}
          onPress={handleSave}
          accessibilityRole="button"
        >
          {isSaving ? (
            <ActivityIndicator color={theme.colors.background} />
          ) : (
            <Text style={styles.saveBtnText}>Verify & Save Bank Account</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    minHeight: 60,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  backButton: { width: 40, paddingVertical: 8 },
  headerTitle: { color: theme.colors.textPrimary, fontSize: 18, fontWeight: '700' },
  content: { padding: 20, gap: 12 },
  infoBanner: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(212, 175, 55, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.2)',
    alignItems: 'center',
    marginBottom: 4,
  },
  infoText: { flex: 1, color: theme.colors.textSecondary, fontSize: 13, lineHeight: 18 },
  label: { color: theme.colors.textSecondary, fontSize: 11, fontWeight: '700', marginTop: 8, letterSpacing: 0.8 },
  input: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: theme.colors.textPrimary,
    fontSize: 16,
  },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: theme.colors.border },
  saveBtn: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
  },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { color: theme.colors.background, fontSize: 16, fontWeight: '700' },
});
