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
import { openInAppRazorpayCheckout } from '../../services/nativeRazorpayCheckout';
import { useAuthStore } from '../../store/slices/authStore';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";
import { PAYMENT_TEST_MODE } from '../../config/releaseBuild';

const PRESET_AMOUNTS = ['500', '1000', '2000', '5000'];
const DEFAULT_PAYMENT = { id: 'instant_upi', icon: 'flash-outline', title: 'CoBuddy Instant Pay', sub: 'UPI / Debit Card / NetBanking' };

export const AddMoneyScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('wallet.addMoney');
  const admin = useAdminValues();
  const nonKycLimit = admin.walletBalanceLimits?.nonKycMax ?? 10000;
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
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const userId = useAuthStore((s) => s.user?.id);
  const pendingTopupKey = userId ? `wallet_topup_pending_${userId}` : null;
  const topupLockRef = useRef(false);
  const verifyTopupLockRef = useRef(false);

  const checkPendingTopup = useCallback(async () => {
    if (!pendingTopupKey) return;
    try {
      const raw = await AsyncStorage.getItem(pendingTopupKey);
      if (!raw) {
        setPendingTopupOrderId(null);
        setAwaitingVerification(false);
        return;
      }
      const parsed = JSON.parse(raw) as { orderId?: string; amount?: number; awaitingVerification?: boolean };
      if (!parsed?.orderId) return;
      setPendingTopupOrderId(parsed.orderId);
      setAwaitingVerification(Boolean(parsed.awaitingVerification));
      const ord = await paymentApi.getOrderStatus(parsed.orderId);
      if (ord?.status === 'paid') {
        await AsyncStorage.removeItem(pendingTopupKey).catch(() => {});
        setPendingTopupOrderId(null);
        setAwaitingVerification(false);
        const wb = await walletApi.getWalletBalance().catch(() => null);
        if (wb?.balance !== undefined) setCurrentBalance(wb.balance);
        Alert.alert('Money Added!', 'Your wallet top-up was verified by the Customer Backend.', [
          { text: 'Done', onPress: () => smartGoBack() },
        ]);
      } else if (ord?.providerPending) {
        setAwaitingVerification(true);
      } else if (ord?.status === 'failed') {
        await AsyncStorage.removeItem(pendingTopupKey).catch(() => {});
        setPendingTopupOrderId(null);
        setAwaitingVerification(false);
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
    if (!amount || isNaN(val) || val < 100 || isProcessing || awaitingVerification || topupLockRef.current || verifyTopupLockRef.current) return;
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


      const authUser = useAuthStore.getState().user;
      const outcome = await openInAppRazorpayCheckout(
        {
          orderId: order.orderId,
          amount: order.amount,
          currency: order.currency,
          keyId: order.keyId,
          isTestMode: order.isTestMode,
          checkoutPath: order.checkoutPath,
          description: order.isTestMode ? 'CoBuddy Credits (TEST MODE)' : 'CoBuddy Credits Top-up',
        },
        {
          description: order.isTestMode ? 'CoBuddy Credits (TEST MODE)' : 'CoBuddy Credits Top-up',
          prefill: { name: authUser?.name, phone: authUser?.phone, email: authUser?.email },
          notes: { purpose: 'wallet_topup' },
        },
      );
      if (outcome.status === 'success') {
        if (verifyTopupLockRef.current) return;
        verifyTopupLockRef.current = true;
        try {
          if (outcome.payload.razorpay_order_id !== order.orderId) {
            setAwaitingVerification(true);
            Alert.alert('Payment received — checking confirmation', 'Order reference mismatch. Do not pay again; tap Verify Status below.');
            return;
          }
          if (pendingTopupKey) {
            await AsyncStorage.setItem(
              pendingTopupKey,
              JSON.stringify({
                orderId: order.orderId,
                paymentId: outcome.payload.razorpay_payment_id,
                amount: val,
                awaitingVerification: true,
                updatedAt: Date.now(),
              }),
            ).catch(() => {});
          }
          setAwaitingVerification(true);
          try {
            const verified = await paymentApi.verifyWalletTopup({
              razorpay_order_id: outcome.payload.razorpay_order_id,
              razorpay_payment_id: outcome.payload.razorpay_payment_id,
              razorpay_signature: outcome.payload.razorpay_signature,
            });
            setPendingTopupOrderId(null);
            setAwaitingVerification(false);
            if (pendingTopupKey) await AsyncStorage.removeItem(pendingTopupKey).catch(() => {});
            if (typeof verified?.balance === 'number') {
              setCurrentBalance(verified.balance);
            }
            Alert.alert(
              order.isTestMode ? 'Credits Added (Test Mode)' : 'Top-up Successful',
              `₹${val} has been verified and credited to your CoBuddy Credits.`,
            );
          } catch {
            // Provider reported success — keep locked and reconcile via backend status check.
            Alert.alert(
              'Payment received — checking confirmation',
              'Do not pay again. Tap the pending banner below to refresh authoritative server confirmation.',
            );
            void checkPendingTopup();
          }
        } finally {
          verifyTopupLockRef.current = false;
        }
      } else if (outcome.status === 'checking') {
        if (pendingTopupKey) {
          await AsyncStorage.setItem(
            pendingTopupKey,
            JSON.stringify({ orderId: order.orderId, amount: val, awaitingVerification: true, updatedAt: Date.now() }),
          ).catch(() => {});
        }
        setAwaitingVerification(true);
        Alert.alert(
          'Checking Payment Status',
          outcome.reason || 'Do not pay again. Checking authoritative server confirmation.',
        );
        void checkPendingTopup();
      } else if (outcome.status === 'failed') {
        await paymentApi.markOrderFailed(order.orderId, outcome.reason).catch(() => {});
        Alert.alert('Top-up Failed', outcome.reason || 'Payment was not completed.');
        void checkPendingTopup();
      } else if (outcome.status === 'cancelled') {
        Alert.alert('Checkout Closed', 'Top-up checkout was cancelled before payment completed.');
      } else if (outcome.status === 'external_wallet') {
        if (pendingTopupKey) {
          await AsyncStorage.setItem(
            pendingTopupKey,
            JSON.stringify({ orderId: order.orderId, amount: val, awaitingVerification: true, updatedAt: Date.now() }),
          ).catch(() => {});
        }
        setAwaitingVerification(true);
        Alert.alert('Complete in Wallet App', `Finish payment in ${outcome.wallet}, then refresh your balance.`);
      }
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


  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Add CoBuddy Credits</Text>
        <View style={styles.backBtn} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            
            {PAYMENT_TEST_MODE ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: 'rgba(245, 158, 11, 0.12)', borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.35)', marginBottom: 16 }}>
                <Icon name="flask-outline" size={18} color={_tc.warning} />
                <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: _tc.warning }}>
                  TEST / DEMO MODE — NO REAL CHARGE · Booking-only credits cannot be withdrawn.
                </Text>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: 'rgba(16, 185, 129, 0.10)', borderWidth: 1, borderColor: 'rgba(16, 185, 129, 0.30)', marginBottom: 16 }}>
                <Icon name="shield-check-outline" size={18} color={_tc.success} />
                <Text style={{ flex: 1, fontSize: 12, fontWeight: '600', color: _tc.textSecondary }}>
                  Booking-only credits cannot be withdrawn. Mode is confirmed by the server at checkout.
                </Text>
              </View>
            )}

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
                      {awaitingVerification
                        ? `Payment received — checking confirmation (${pendingTopupOrderId})`
                        : `Pending Top-up (${pendingTopupOrderId}) — Tap to Verify Status`}
                    </Text>
                  </TouchableOpacity>
                ) : null}
            </View>

        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
          <TouchableOpacity 
              style={[styles.proceedBtn, (!amount || parseInt(amount, 10) < 100 || isProcessing || awaitingVerification) ? styles.proceedBtnDisabled : null]}
              disabled={!amount || parseInt(amount, 10) < 100 || isProcessing || awaitingVerification}
              activeOpacity={0.8}
              onPress={handleProceed} accessibilityRole="button" accessibilityLabel={t('a11yProceedToPay', 'Proceed to pay')}
          >
              <Text style={styles.proceedText}>
                {awaitingVerification
                  ? 'Checking Confirmation…'
                  : isProcessing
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
          proceedText: { fontSize: 16, fontWeight: 'bold', color: _tc.onPrimary }
        });
