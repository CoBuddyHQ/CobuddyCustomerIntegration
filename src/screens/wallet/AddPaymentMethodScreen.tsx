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
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const AddPaymentMethodScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('wallet.addPaymentMethod');
  const { smartGoBack } = useSmartNavigation();
  const [label, setLabel] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [network, setNetwork] = useState<'Visa' | 'Mastercard' | 'RuPay'>('Visa');
  const [isDefault, setIsDefault] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    const cleanDigits = cardLast4.replace(/\D/g, '');
    if (cleanDigits.length < 4) {
      Alert.alert('Invalid Details', 'Enter at least the last 4 digits of your card.');
      return;
    }
    const last4 = cleanDigits.slice(-4);
    const title = label.trim() || `${network} Card`;
    setIsSaving(true);
    try {
      await walletApi.addPaymentMethod({
        type: 'card',
        title,
        sub: `${network} •••• ${last4}`,
        maskedNumber: last4,
        icon: 'credit-card-outline',
        isDefault,
      });
      Alert.alert('Saved', 'Payment method added successfully.', [
        { text: 'OK', onPress: () => smartGoBack() },
      ]);
    } catch (e: any) {
      Alert.alert('Failed', e?.response?.data?.message || e?.message || 'Could not save payment method.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => smartGoBack()}
          accessibilityRole="button"
          accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Add New Card')}</Text>
        <View style={styles.backButton} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.infoBanner}>
            <Icon name="shield-check-outline" size={20} color={_tc.primary} />
            <Text style={styles.infoText}>
              Cards and UPI handles are tokenized directly inside official Razorpay Checkout. KoBuddy never stores raw card numbers, CVV, or bank credentials. Direct saving here is disabled until provider tokenization is enabled.
            </Text>
          </View>

          <Text style={styles.label}>CARD NETWORK</Text>
          <View style={styles.chipRow}>
            {(['Visa', 'Mastercard', 'RuPay'] as const).map((net) => (
              <TouchableOpacity
                key={net}
                style={[styles.chip, network === net && styles.chipActive]}
                onPress={() => setNetwork(net)}
                accessibilityRole="button"
              >
                <Text style={[styles.chipText, network === net && styles.chipTextActive]}>{net}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>LAST 4 DIGITS</Text>
          <TextInput
            style={styles.input}
            value={cardLast4}
            onChangeText={(txt) => setCardLast4(txt.replace(/\D/g, '').slice(0, 4))}
            placeholder="4242"
            placeholderTextColor={_tc.textSecondary}
            keyboardType="number-pad"
            maxLength={4}
          />

          <Text style={styles.label}>NICKNAME (OPTIONAL)</Text>
          <TextInput
            style={styles.input}
            value={label}
            onChangeText={setLabel}
            placeholder="Personal HDFC Card"
            placeholderTextColor={_tc.textSecondary}
          />

          <TouchableOpacity
            style={styles.toggleRow}
            onPress={() => setIsDefault(!isDefault)}
            accessibilityRole="button"
          >
            <Icon
              name={isDefault ? 'checkbox-marked' : 'checkbox-blank-outline'}
              size={22}
              color={isDefault ? _tc.primary : _tc.textSecondary}
            />
            <Text style={styles.toggleLabel}>Set as default payment method</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.saveBtn, (isSaving || cardLast4.length < 4) && styles.saveBtnDisabled]}
          disabled={isSaving || cardLast4.length < 4}
          onPress={handleSave}
          accessibilityRole="button"
        >
          {isSaving ? (
            <ActivityIndicator color={_tc.background} />
          ) : (
            <Text style={styles.saveBtnText}>Save Payment Method</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: {
            minHeight: 60,
            paddingHorizontal: 16,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          backButton: { width: 40, paddingVertical: 8 },
          headerTitle: { color: _tc.textPrimary, fontSize: 18, fontWeight: '700' },
          content: { padding: 20, gap: 14 },
          infoBanner: {
            flexDirection: 'row',
            gap: 10,
            padding: 14,
            borderRadius: 14,
            backgroundColor: 'rgba(212, 175, 55, 0.08)',
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.2)',
            alignItems: 'center',
          },
          infoText: { flex: 1, color: _tc.textSecondary, fontSize: 13, lineHeight: 18 },
          label: { color: _tc.textSecondary, fontSize: 11, fontWeight: '700', marginTop: 8, letterSpacing: 0.8 },
          chipRow: { flexDirection: 'row', gap: 10 },
          chip: {
            flex: 1,
            paddingVertical: 12,
            borderRadius: 12,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
            alignItems: 'center',
          },
          chipActive: { borderColor: _tc.primary, backgroundColor: 'rgba(212, 175, 55, 0.12)' },
          chipText: { color: _tc.textSecondary, fontWeight: '600' },
          chipTextActive: { color: _tc.primary },
          input: {
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
            borderRadius: 12,
            paddingHorizontal: 14,
            paddingVertical: 14,
            color: _tc.textPrimary,
            fontSize: 16,
          },
          toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
          toggleLabel: { color: _tc.textPrimary, fontSize: 14 },
          footer: { padding: 16, borderTopWidth: 1, borderTopColor: _tc.border },
          saveBtn: {
            backgroundColor: _tc.primary,
            paddingVertical: 16,
            borderRadius: 14,
            alignItems: 'center',
          },
          saveBtnDisabled: { opacity: 0.5 },
          saveBtnText: { color: _tc.background, fontSize: 16, fontWeight: '700' },
        });
