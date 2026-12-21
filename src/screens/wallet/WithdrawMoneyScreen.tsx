import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, StatusBar,
  TextInput, ScrollView, Alert, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { walletApi, WithdrawalMethod } from '../../services/api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const WithdrawMoneyScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('wallet.withdrawMoney');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'WithdrawMoneyScreen'>>();
  const { smartGoBack } = useSmartNavigation();

  const [balance, setBalance] = useState<number>(0);
  const [methods, setMethods] = useState<WithdrawalMethod[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<WithdrawalMethod | null>(null);
  const [amountText, setAmountText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [wb, wm] = await Promise.all([
        walletApi.getWalletBalance(),
        walletApi.getWithdrawalMethods(),
      ]);
      setBalance(Number(wb?.balance ?? 0));
      const list = Array.isArray(wm) ? wm : [];
      setMethods(list);
      const paramMethod = route.params?.selectedMethod as unknown as WithdrawalMethod | undefined;
      if (paramMethod?.id) {
        setSelectedMethod(paramMethod);
      } else if (list.length > 0) {
        setSelectedMethod((prev) => prev && list.some((m) => m.id === prev.id) ? prev : list[0]);
      } else {
        setSelectedMethod(null);
      }
    } catch {
      // keep previous values
    } finally {
      setIsLoading(false);
    }
  }, [route.params?.selectedMethod]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  useEffect(() => {
    const paramMethod = route.params?.selectedMethod as unknown as WithdrawalMethod | undefined;
    if (paramMethod?.id) setSelectedMethod(paramMethod);
  }, [route.params?.selectedMethod]);

  const numericAmount = parseFloat(amountText) || 0;
  const isValid = numericAmount >= 100 && numericAmount <= balance && Boolean(selectedMethod);

  const handleWithdraw = async () => {
    if (!selectedMethod) {
      navigation.navigate('AddBankAccountScreen');
      return;
    }
    if (!isValid || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await walletApi.withdrawMoney(numericAmount, selectedMethod.id, selectedMethod.type);
      Alert.alert(
        'Withdrawal Initiated',
        res?.message || `₹${numericAmount.toLocaleString('en-IN')} withdrawn to ${selectedMethod.title}.`,
        [{ text: 'OK', onPress: () => smartGoBack() }],
      );
    } catch (e: any) {
      Alert.alert('Withdrawal Failed', e?.response?.data?.message || e?.message || 'Could not process withdrawal.');
    } finally {
      setIsSubmitting(false);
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
        <Text style={styles.headerTitle}>{t('headerTitle', 'Withdraw Money')}</Text>
        <View style={styles.backButton} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.balanceCard}>
            <Text style={styles.balanceLabel}>AVAILABLE WALLET BALANCE</Text>
            {isLoading ? (
              <ActivityIndicator color={_tc.primary} style={{ marginTop: 8 }} />
            ) : (
              <Text style={styles.balanceValue}>₹{balance.toLocaleString('en-IN')}</Text>
            )}
          </View>

          <Text style={styles.label}>AMOUNT TO WITHDRAW</Text>
          <View style={styles.amountWrap}>
            <Text style={styles.rupee}>₹</Text>
            <TextInput
              style={styles.amountInput}
              value={amountText}
              onChangeText={(txt) => setAmountText(txt.replace(/\D/g, ''))}
              placeholder="0"
              placeholderTextColor={_tc.textSecondary}
              keyboardType="number-pad"
              maxLength={6}
            />
          </View>
          <View style={styles.presets}>
            {[500, 1000, 2000].map((val) => (
              <TouchableOpacity
                key={val}
                style={styles.presetChip}
                onPress={() => setAmountText(String(Math.min(balance, val)))}
                disabled={balance < 100}
                accessibilityRole="button"
              >
                <Text style={styles.presetText}>₹{val}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={styles.presetChip}
              onPress={() => setAmountText(String(Math.floor(balance)))}
              disabled={balance < 100}
              accessibilityRole="button"
            >
              <Text style={styles.presetText}>Max</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.hint}>Minimum withdrawal: ₹100. Funds transfer to your selected account.</Text>

          <Text style={styles.label}>DESTINATION ACCOUNT</Text>
          {selectedMethod ? (
            <View style={styles.methodCard}>
              <Icon name={selectedMethod.icon || 'bank'} size={24} color={_tc.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.methodTitle}>{selectedMethod.title}</Text>
                <Text style={styles.methodSub}>{selectedMethod.sub}</Text>
              </View>
              <TouchableOpacity
                onPress={() => navigation.navigate('WithdrawalMethodsScreen', { currentId: selectedMethod.id })}
                accessibilityRole="button"
              >
                <Text style={styles.changeLink}>Change</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.methodCard}
              onPress={() => navigation.navigate('AddBankAccountScreen')}
              accessibilityRole="button"
            >
              <Icon name="bank-plus" size={24} color={_tc.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.methodTitle}>No payout account linked</Text>
                <Text style={styles.methodSub}>Tap to add a verified bank account or UPI ID</Text>
              </View>
              <Icon name="chevron-right" size={22} color={_tc.textSecondary} />
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.withdrawBtn, (!selectedMethod ? false : (!isValid || isSubmitting)) && styles.withdrawBtnDisabled]}
          disabled={selectedMethod ? (!isValid || isSubmitting) : false}
          onPress={handleWithdraw}
          accessibilityRole="button"
        >
          {isSubmitting ? (
            <ActivityIndicator color={_tc.background} />
          ) : (
            <Text style={styles.withdrawBtnText}>
              {!selectedMethod
                ? 'Link Bank Account First'
                : `Withdraw ₹${numericAmount > 0 ? numericAmount.toLocaleString('en-IN') : '0'}`}
            </Text>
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
          content: { padding: 20, gap: 12 },
          balanceCard: {
            backgroundColor: _tc.surface,
            borderRadius: 18,
            padding: 20,
            alignItems: 'center',
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.25)',
          },
          balanceLabel: { color: _tc.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
          balanceValue: { color: _tc.textPrimary, fontSize: 34, fontWeight: 'bold', marginTop: 6 },
          label: { color: _tc.textSecondary, fontSize: 11, fontWeight: '700', marginTop: 10, letterSpacing: 0.8 },
          amountWrap: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
            borderRadius: 14,
            paddingHorizontal: 16,
          },
          rupee: { fontSize: 28, fontWeight: 'bold', color: _tc.primary, marginRight: 8 },
          amountInput: { flex: 1, fontSize: 32, fontWeight: 'bold', color: _tc.textPrimary, paddingVertical: 14 },
          presets: { flexDirection: 'row', gap: 8 },
          presetChip: {
            flex: 1,
            paddingVertical: 10,
            borderRadius: 12,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
            alignItems: 'center',
          },
          presetText: { color: _tc.primary, fontWeight: '700' },
          hint: { color: _tc.textSecondary, fontSize: 12 },
          methodCard: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
            borderRadius: 16,
            padding: 16,
          },
          methodTitle: { color: _tc.textPrimary, fontSize: 15, fontWeight: '600' },
          methodSub: { color: _tc.textSecondary, fontSize: 12, marginTop: 2 },
          changeLink: { color: _tc.primary, fontWeight: '700' },
          footer: { padding: 16, borderTopWidth: 1, borderTopColor: _tc.border },
          withdrawBtn: { backgroundColor: _tc.primary, paddingVertical: 16, borderRadius: 14, alignItems: 'center' },
          withdrawBtnDisabled: { opacity: 0.5 },
          withdrawBtnText: { color: _tc.background, fontSize: 16, fontWeight: '700' },
        });
