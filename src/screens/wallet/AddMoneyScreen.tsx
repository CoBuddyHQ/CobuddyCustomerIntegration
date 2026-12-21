import { useTranslation } from 'react-i18next';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, Linking, View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, TextInput, Platform, KeyboardAvoidingView, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useAdminValues } from '../../config/adminValues';
import { paymentApi, walletApi } from '../../services/api';
import { resolveCheckoutUrl } from '../../services/api/payment.api';
import { useAuthStore } from '../../store/slices/authStore';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const PRESET_AMOUNTS = ['500', '1000', '2000', '5000'];
const DEFAULT_PAYMENT = { id: 'instant_upi', icon: 'flash-outline', title: 'CoBuddy Instant Pay', sub: 'UPI / Debit Card / NetBanking' };

export const AddMoneyScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('wallet.addMoney');
  const admin = useAdminValues();
  const nonKycLimit = admin.walletBalanceLimits?.nonKycMax ?? 10000;
  const simulatedPaymentsEnabled = Boolean(
    admin?.configLoaded && admin?.features?.simulatedPayments,
  );
  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'AddMoneyScreen'>>();
  const [amount, setAmount] = useState('');
  const [selectedMethod, setSelectedMethod] = useState<any>(DEFAULT_PAYMENT);

  const [currentBalance, setCurrentBalance] = useState<number | null>(null);
  const [isLoadingBalance, setIsLoadingBalance] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [pendingTopupOrderId, setPendingTopupOrderId] = useState<string | null>(null);
  const userId = useAuthStore((s) => s.user?.id);
  const pendingTopupKey = userId ? `wallet_topup_pending_${userId}` : null;
  const topupLockRef = useRef(false);

  const checkPendingTopup = useCallback(async () => {
    if (!pendingTopupKey) return;
    try {
      const raw = await AsyncStorage.getItem(pendingTopupKey);
      if (!raw) {
        setPendingTopupOrderId(null);
        return;
      }
      const parsed = JSON.parse(raw) as { orderId?: string; amount?: number };
      if (!parsed?.orderId) return;
      setPendingTopupOrderId(parsed.orderId);
      const ord = await paymentApi.getOrderStatus(parsed.orderId);
      if (ord?.status === 'paid') {
        await AsyncStorage.removeItem(pendingTopupKey).catch(() => {});
        setPendingTopupOrderId(null);
        const wb = await walletApi.getWalletBalance().catch(() => null);
        if (wb?.balance !== undefined) setCurrentBalance(wb.balance);
        Alert.alert('Money Added!', 'Your wallet top-up was verified by the Customer Backend.', [
          { text: 'Done', onPress: () => smartGoBack() },
        ]);
      } else if (ord?.status === 'failed') {
        await AsyncStorage.removeItem(pendingTopupKey).catch(() => {});
        setPendingTopupOrderId(null);
        Alert.alert('Top-up Failed', 'Previous top-up attempt did not complete. You can try again.');
      }
    } catch {
      // Non-fatal check
    }
  }, [pendingTopupKey, smartGoBack]);

  useFocusEffect(
    useCallback(() => {
      void checkPendingTopup();
    }, [checkPendingTopup]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkPendingTopup();
    });
    return () => sub.remove();
  }, [checkPendingTopup]);

  useEffect(() => {
    let isMounted = true;
    setIsLoadingBalance(true);
    walletApi.getWalletBalance().then(wb => {
      if (isMounted && wb?.balance !== undefined) setCurrentBalance(wb.balance);
    }).catch(() => {
      if (isMounted) setCurrentBalance(null);
    }).finally(() => {
      if (isMounted) setIsLoadingBalance(false);
    });
    walletApi.getPaymentMethods().then(list => {
      if (isMounted && !route.params?.selectedMethod && Array.isArray(list) && list.length > 0) {
        const def = list.find((m) => m.isDefault) || list[0];
        setSelectedMethod(def);
      }
    }).catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [route.params?.selectedMethod]);

  useEffect(() => {
    if (route.params?.selectedMethod) {
        setSelectedMethod(route.params.selectedMethod);
        navigation.setParams({ selectedMethod: undefined });
    }
  }, [route.params?.selectedMethod, navigation]);

  const handleProceed = async () => {
    const val = parseInt(amount, 10);
    if (!amount || isNaN(val) || val < 100 || isProcessing || topupLockRef.current) return;
    topupLockRef.current = true;
    setIsProcessing(true);
    try {
      const order = await paymentApi.createWalletTopupOrder(val, `Wallet top-up via ${selectedMethod.title}`);
      if (pendingTopupKey) {
        await AsyncStorage.setItem(
          pendingTopupKey,
          JSON.stringify({ orderId: order.orderId, amount: val, updatedAt: Date.now() }),
        ).catch(() => {});
      }
      setPendingTopupOrderId(order.orderId);

      if (
        ((typeof __DEV__ !== 'undefined' && __DEV__) || simulatedPaymentsEnabled) &&
        order.orderId.startsWith('order_sim_')
      ) {
        const res = await paymentApi.verifyWalletTopup({
          razorpay_order_id: order.orderId,
          razorpay_payment_id: `pay_sim_${Date.now()}`,
          razorpay_signature: 'simulated_signature',
        });
        if (pendingTopupKey) await AsyncStorage.removeItem(pendingTopupKey).catch(() => {});
        setPendingTopupOrderId(null);
        const wb = await walletApi.getWalletBalance().catch(() => null);
        const updatedBal = wb?.balance ?? res?.balance ?? ((currentBalance ?? 0) + val);
        setCurrentBalance(updatedBal);
        Alert.alert(
          'Money Added!',
          `₹${val.toLocaleString('en-IN')} has been added to your wallet. New balance: ₹${Number(updatedBal).toLocaleString('en-IN')}.`,
          [{ text: 'Done', onPress: () => smartGoBack() }],
        );
        return;
      }

      const checkoutUrl = resolveCheckoutUrl(order.checkoutPath);
      if (!checkoutUrl) {
        throw new Error('Checkout gateway URL is unavailable.');
      }
      await Linking.openURL(checkoutUrl);
      Alert.alert(
        'Checkout Opened',
        'Complete payment in Razorpay Checkout. Return here afterward and your wallet balance will update automatically once verified.',
      );
    } catch (e: any) {
      Alert.alert(
        'Top-up Failed',
        e?.response?.data?.message || e?.message || 'Unable to process top-up right now.',
      );
    } finally {
      topupLockRef.current = false;
      setIsProcessing(false);
    }
  };

  const handleDemoTopup = async () => {
    const val = parseInt(amount, 10);
    if (!simulatedPaymentsEnabled || !amount || isNaN(val) || val < 100 || isProcessing || topupLockRef.current) return;
    topupLockRef.current = true;
    setIsProcessing(true);
    try {
      const order = await paymentApi.createWalletTopupOrder(val, `Staging Demo wallet top-up`);
      const res = await paymentApi.verifyWalletTopup({
        razorpay_order_id: order.orderId,
        razorpay_payment_id: `pay_sim_${Date.now()}`,
        razorpay_signature: 'simulated_signature',
      });
      if (pendingTopupKey) await AsyncStorage.removeItem(pendingTopupKey).catch(() => {});
      setPendingTopupOrderId(null);
      const wb = await walletApi.getWalletBalance().catch(() => null);
      const updatedBal = wb?.balance ?? res?.balance ?? ((currentBalance ?? 0) + val);
      setCurrentBalance(updatedBal);
      Alert.alert(
        'Money Added! (Staging Demo)',
        `₹${val.toLocaleString('en-IN')} was credited in staging test mode. New balance: ₹${Number(updatedBal).toLocaleString('en-IN')}.`,
        [{ text: 'Done', onPress: () => smartGoBack() }],
      );
    } catch (e: any) {
      Alert.alert(
        'Demo Top-up Failed',
        e?.response?.data?.message || e?.message || 'Unable to complete demo top-up right now.',
      );
    } finally {
      topupLockRef.current = false;
      setIsProcessing(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Add Money')}</Text>
        <View style={styles.backBtn} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            
            <View style={styles.balanceInfoBox}>
                <Text style={styles.balanceInfoLabel}>{t('balanceLabel', 'CURRENT BALANCE')}</Text>
                <Text style={styles.balanceInfoValue}>
                  {isLoadingBalance
                    ? 'Loading...'
                    : currentBalance === null
                      ? 'Unavailable'
                      : `₹${currentBalance.toLocaleString()}`}
                </Text>
            </View>

            <View style={styles.inputContainer}>
                <Text style={styles.rupeeSymbol}>₹</Text>
                <TextInput 
                    style={styles.amountInput}
                    value={amount}
                    onChangeText={setAmount}
                    placeholder={t('placeholder.0', '0')}
                    placeholderTextColor={_tc.textSecondary}
                    keyboardType="number-pad"
                    maxLength={5}
                    autoFocus
                />
            </View>

            <View style={styles.chipsRow}>
                {PRESET_AMOUNTS.map(preset => (
                    <TouchableOpacity 
                        key={preset} 
                        style={styles.presetChip}
                        activeOpacity={0.7}
                        onPress={() => setAmount(preset)} accessibilityRole="button" accessibilityLabel={t('a11yPreset', '+ ₹ preset')}
                    >
                        <Text style={styles.presetText}>+ ₹{preset}</Text>
                    </TouchableOpacity>
                ))}
            </View>
            <Text style={styles.helperText}>
              {t('helperText', 'Minimum top-up is ₹100. Non-KYC wallet limit: ₹{{limit}}.', {
                limit: nonKycLimit.toLocaleString(),
              })}
            </Text>

            <View style={styles.paymentCard}>
                <Text style={styles.sectionTitle}>{t('sectionTitle', 'PAYING FROM')}</Text>
                
                <View style={styles.paymentRow}>
                    <View style={styles.paymentIconWrap}>
                        <Icon name={selectedMethod.icon} size={24} color={_tc.primary} />
                    </View>
                    <View style={styles.paymentMeta}>
                        <Text style={styles.paymentTitle}>{selectedMethod.title}</Text>
                        <Text style={styles.paymentSub}>{selectedMethod.sub}</Text>
                    </View>
                    <TouchableOpacity 
                        style={styles.changeBtn} 
                        activeOpacity={0.7}
                        onPress={() => navigation.navigate('PaymentMethodsScreen', { mode: 'select', currentId: selectedMethod.id })} accessibilityRole="button" accessibilityLabel={t('a11yChange', 'Change')}
                    >
                        <Text style={styles.changeText}>{t('btnChange', 'Change')}</Text>
                    </TouchableOpacity>
                </View>

            <View style={[styles.trustBanner, { borderColor: 'rgba(212, 175, 55, 0.25)', backgroundColor: 'rgba(212, 175, 55, 0.06)' }]}>
                    <Icon name="shield-check-outline" size={16} color={_tc.primary} />
                    <View style={{ flex: 1 }}>
                <Text style={[styles.trustTitle, { color: _tc.primary }]}>{t('trustTitle', 'Instant Wallet Credit')}</Text>
                <Text style={styles.trustSub}>{t('trustSub', 'Funds are credited only after verified Razorpay server confirmation.')}</Text>
                    </View>
                </View>
                {pendingTopupOrderId ? (
                  <TouchableOpacity
                    onPress={() => void checkPendingTopup()}
                    accessibilityRole="button"
                    style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: 'rgba(212,175,55,0.1)', borderWidth: 1, borderColor: 'rgba(212,175,55,0.35)' }}
                  >
                    <Text style={{ color: _tc.primary, fontSize: 12, fontWeight: '700' }}>
                      Pending Top-up ({pendingTopupOrderId}) — Tap to Verify Status
                    </Text>
                  </TouchableOpacity>
                ) : null}
            </View>

        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
          {simulatedPaymentsEnabled && amount && parseInt(amount, 10) >= 100 ? (
            <TouchableOpacity
              style={[styles.demoTopupBtn, isProcessing ? styles.proceedBtnDisabled : null]}
              disabled={isProcessing}
              activeOpacity={0.8}
              onPress={handleDemoTopup}
              accessibilityRole="button"
              accessibilityLabel="Demo Top-up (No Real Charge)"
            >
              <Text style={styles.demoTopupText}>
                Demo Top-up ₹{parseInt(amount, 10).toLocaleString('en-IN')} (Staging · ₹0 Real Charge)
              </Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity 
              style={[styles.proceedBtn, (!amount || parseInt(amount, 10) < 100 || isProcessing) ? styles.proceedBtnDisabled : null]}
              disabled={!amount || parseInt(amount, 10) < 100 || isProcessing}
              activeOpacity={0.8}
              onPress={handleProceed} accessibilityRole="button" accessibilityLabel={t('a11yProceedToPay', 'Proceed to pay')}
          >
              <Text style={styles.proceedText}>
                {isProcessing
                  ? 'Processing...'
                  : amount && parseInt(amount, 10) >= 100
                    ? `Add ₹${parseInt(amount, 10).toLocaleString('en-IN')}`
                    : t('proceedToPay', 'Enter ₹100 or more')}
              </Text>
          </TouchableOpacity>
      </View>

    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          scrollContent: { padding: 20, paddingBottom: 40 },
          balanceInfoBox: { alignItems: 'center', marginBottom: 32 },
          balanceInfoLabel: { fontSize: 11, color: _tc.textSecondary, letterSpacing: 1, fontWeight: 'bold', marginBottom: 4 },
          balanceInfoValue: { fontSize: 16, color: _tc.textPrimary, fontWeight: '600' },
          inputContainer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 32 },
          rupeeSymbol: { fontSize: 40, color: _tc.textPrimary, fontWeight: 'bold', marginRight: 8, marginTop: Platform.OS === 'ios' ? 0 : -4 },
          amountInput: { fontSize: 48, color: _tc.textPrimary, fontWeight: 'bold', minWidth: 60, textAlign: 'center', padding: 0 },
          chipsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
          presetChip: { flex: 1, backgroundColor: _tc.subtleTint, paddingVertical: 12, marginHorizontal: 4, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: _tc.border },
          presetText: { fontSize: 14, fontWeight: '600', color: _tc.textPrimary },
          helperText: { fontSize: 12, color: _tc.textSecondary, textAlign: 'center', marginBottom: 40 },
          paymentCard: { backgroundColor: _tc.surface, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: _tc.border },
          sectionTitle: { fontSize: 11, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1, marginBottom: 16 },
          paymentRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 20 },
          paymentIconWrap: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center' },
          paymentMeta: { flex: 1 },
          paymentTitle: { fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 2 },
          paymentSub: { fontSize: 12, color: _tc.textSecondary },
          changeBtn: { backgroundColor: _tc.subtleTint, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 100, borderWidth: 1, borderColor: _tc.border },
          changeText: { fontSize: 12, fontWeight: 'bold', color: _tc.textPrimary },
          trustBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(245, 158, 11, 0.05)', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.2)' },
          trustTitle: { fontSize: 12, fontWeight: 'bold', color: _tc.warning, marginBottom: 2 },
          trustSub: { fontSize: 10, color: _tc.textSecondary },
          footer: { padding: 20, paddingBottom: Platform.OS === 'ios' ? 34 : 20, borderTopWidth: 1, borderTopColor: _tc.border, backgroundColor: _tc.background, gap: 10 },
          demoTopupBtn: { borderColor: _tc.primary, borderWidth: 1, backgroundColor: 'rgba(212, 175, 55, 0.12)', paddingVertical: 14, borderRadius: 16, alignItems: 'center' },
          demoTopupText: { fontSize: 14, fontWeight: '700', color: _tc.primary },
          proceedBtn: { backgroundColor: _tc.primary, paddingVertical: 18, borderRadius: 16, alignItems: 'center' },
          proceedBtnDisabled: { opacity: 0.5 },
          proceedText: { fontSize: 16, fontWeight: 'bold', color: _tc.surface }
        });
