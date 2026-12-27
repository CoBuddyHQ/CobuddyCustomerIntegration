import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  AppState,
  Linking,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { paymentApi, sessionApi } from '../../services/api';
import { openInAppRazorpayCheckout } from '../../services/nativeRazorpayCheckout';
import { useAuthStore } from '../../store/slices/authStore';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';
import { PAYMENT_TEST_MODE } from '../../config/releaseBuild';

export const TipGratuityScreen = () => {
  const { colors: _tc, isDark: _isDark } = useThemeColors();
  const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('session.tip');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<any>();
  const { companionId, companionName } = route.params || {};
  const { smartGoBack } = useSmartNavigation();

  const [selectedTip, setSelectedTip] = useState<number | null>(null);
  const [customTip, setCustomTip] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [resolvedSessionId, setResolvedSessionId] = useState<string | null>(route.params?.sessionId || null);

  const customInputRef = useRef<TextInput>(null);
  const tipPayLockRef = useRef(false);
  const tipVerifyLockRef = useRef(false);
  const TIPS = [100, 200, 500];

  useEffect(() => {
    if (selectedTip === -1 && customInputRef.current) {
      customInputRef.current.focus();
    }
  }, [selectedTip]);

  const checkPendingTipOrder = useCallback(async () => {
    if (!pendingOrderId) return;
    try {
      const ord = await paymentApi.getOrderStatus(pendingOrderId);
      if (ord?.status === 'paid') {
        setPendingOrderId(null);
        setAwaitingVerification(false);
        Alert.alert(
          'Tip Verified!',
          `Your gratuity tip payment (${ord.paymentId || pendingOrderId}) was verified by the server.`,
          [
            {
              text: 'Continue',
              onPress: () =>
                navigation.navigate('CompanionReviewScreen', {
                  ...(route.params || {}),
                  companionId,
                  companionName,
                  sessionId: resolvedSessionId || route.params?.sessionId,
                }),
            },
          ],
        );
      } else if (ord?.providerPending) {
        setAwaitingVerification(true);
      } else if (ord?.status === 'failed') {
        setPendingOrderId(null);
        setAwaitingVerification(false);
        Alert.alert('Tip Payment Failed', 'Your previous tip payment did not complete. You can retry.');
      }
    } catch {
      // Non-fatal check
    }
  }, [companionId, companionName, navigation, pendingOrderId, resolvedSessionId, route.params]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkPendingTipOrder();
    });
    return () => sub.remove();
  }, [checkPendingTipOrder]);

  const handlePayTip = async () => {
    const amount = selectedTip === -1 ? parseInt(customTip, 10) || 0 : selectedTip || 0;
    if (
      amount <= 0 ||
      isSubmitting ||
      tipPayLockRef.current ||
      awaitingVerification ||
      tipVerifyLockRef.current
    ) {
      return;
    }

    tipPayLockRef.current = true;
    setIsSubmitting(true);
    try {
      let targetSessionId: string | undefined = route.params?.sessionId;
      if (!targetSessionId && route.params?.bookingId) {
        const byBooking = await sessionApi.getSessionForBooking(route.params.bookingId).catch(() => null);
        targetSessionId = byBooking?.id;
      }
      if (!targetSessionId) {
        const current = await sessionApi.getCurrentSession().catch(() => null);
        targetSessionId = current?.id;
      }
      if (!targetSessionId) {
        throw new Error('Could not find the session to apply this tip.');
      }
      setResolvedSessionId(targetSessionId);

      const order = await paymentApi.createTipOrder(targetSessionId, amount);
      setPendingOrderId(order.orderId);
      const authUser = useAuthStore.getState().user;
      const outcome = await openInAppRazorpayCheckout(
        {
          orderId: order.orderId,
          amount: order.amount,
          currency: order.currency,
          keyId: order.keyId,
          isTestMode: order.isTestMode,
          checkoutPath: order.checkoutPath,
          description: `Gratuity tip for ${companionName || 'Companion'}`,
        },
        {
          description: `Gratuity tip for ${companionName || 'Companion'}`,
          prefill: { name: authUser?.name, phone: authUser?.phone, email: authUser?.email },
          notes: { sessionId: targetSessionId, purpose: 'session_tip' },
        },
      );
      if (outcome.status === 'success') {
        if (tipVerifyLockRef.current) return;
        tipVerifyLockRef.current = true;
        try {
          if (outcome.payload.razorpay_order_id !== order.orderId) {
            setAwaitingVerification(true);
            Alert.alert('Payment received — checking confirmation', 'Order reference mismatch. Do not pay again — tap Check Status.');
            return;
          }
          setAwaitingVerification(true);
          try {
            await paymentApi.verifyTipPayment({
              razorpay_order_id: outcome.payload.razorpay_order_id,
              razorpay_payment_id: outcome.payload.razorpay_payment_id,
              razorpay_signature: outcome.payload.razorpay_signature,
            });
            setPendingOrderId(null);
            setAwaitingVerification(false);
            Alert.alert(
              order.isTestMode ? 'Tip Verified (Test Mode)' : 'Tip Sent!',
              `Thank you! Your ₹${amount} gratuity has been verified.`,
            );
          } catch {
            Alert.alert(
              'Payment received — checking confirmation',
              'Do not pay again. Tap the pending banner to verify server confirmation.',
            );
            void checkPendingTipOrder();
          }
        } finally {
          tipVerifyLockRef.current = false;
        }
      } else if (outcome.status === 'checking') {
        setAwaitingVerification(true);
        Alert.alert(
          'Checking Payment Status',
          outcome.reason || 'Do not pay again. Checking authoritative server confirmation.',
        );
        void checkPendingTipOrder();
      } else if (outcome.status === 'failed') {
        await paymentApi.markOrderFailed(order.orderId, outcome.reason).catch(() => {});
        Alert.alert('Tip Payment Failed', outcome.reason || 'No charge was completed.');
      } else if (outcome.status === 'cancelled') {
        Alert.alert('Checkout Closed', 'Tip checkout was cancelled before payment completed.');
      } else if (outcome.status === 'external_wallet') {
        setAwaitingVerification(true);
        Alert.alert('Complete in Wallet App', `Finish payment in ${outcome.wallet}, then tap Check Status.`);
      }
    } catch (e: any) {
      Alert.alert(
        'Could Not Start Tip Payment',
        e?.response?.data?.message || e?.message || 'Tip payment gateway is unavailable right now.',
      );
    } finally {
      tipPayLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const parsedCustomTip = /^\d+$/.test(customTip.trim()) ? parseInt(customTip.trim(), 10) : 0;
  const getButtonLabel = () => {
    if (selectedTip === null) return t('btnSelectTip', 'Select a Tip Amount');
    if (selectedTip === -1) {
      if (parsedCustomTip <= 0) return t('btnEnterCustom', 'Enter Custom Amount');
      return t('btnPayTip', 'Pay Tip (₹{{amount}})', { amount: parsedCustomTip });
    }
    return t('btnPayTip', 'Pay Tip (₹{{amount}})', { amount: selectedTip });
  };

  const isPayDisabled =
    isSubmitting ||
    awaitingVerification ||
    selectedTip === null ||
    (selectedTip === -1 ? parsedCustomTip <= 0 : selectedTip <= 0);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => smartGoBack()} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Add a Tip')}</Text>
        <TouchableOpacity onPress={() => navigation.navigate('CompanionReviewScreen', { ...(route.params || {}), companionId, companionName })} accessibilityRole="button" accessibilityLabel={t('a11ySkip', 'Skip')}>
          <Text style={styles.skipBtn}>{t('skipBtn', 'Skip')}</Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.iconCircle}>
            <Icon name="gift-outline" size={48} color={_tc.primary} />
          </View>

          <Text style={styles.title}>{t('title', 'Show your appreciation')}</Text>
          <Text style={styles.subtitle}>
            {t('subtitle', 'Did {{name}} go above and beyond? A small tip can make their day.', {
              name: companionName || 'your companion',
            })}
          </Text>

          <View style={styles.tipGrid}>
            {TIPS.map((amount) => (
              <TouchableOpacity
                key={amount}
                style={[styles.tipCard, selectedTip === amount && styles.tipCardSelected]}
                onPress={() => {
                  setSelectedTip(amount);
                  setCustomTip('');
                }}
                accessibilityRole="button"
                accessibilityLabel={`₹${amount}`}
              >
                <Text style={[styles.tipAmount, selectedTip === amount && styles.tipAmountSelected]}>₹{amount}</Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              style={[styles.tipCard, selectedTip === -1 && styles.tipCardSelected]}
              onPress={() => setSelectedTip(-1)}
              accessibilityRole="button"
              accessibilityLabel={t('a11yCustomTip', 'Enter custom tip')}
            >
              {selectedTip === -1 ? (
                <View style={styles.customInputWrapper}>
                  <Text style={[styles.tipAmount, styles.tipAmountSelected]}>₹</Text>
                  <TextInput
                    ref={customInputRef}
                    style={styles.customInput}
                    keyboardType="numeric"
                    value={customTip}
                    onChangeText={setCustomTip}
                    placeholder={t('placeholder.0', '0')}
                    placeholderTextColor="rgba(212,175,55,0.5)"
                    maxLength={5}
                  />
                </View>
              ) : (
                <Text style={[styles.tipAmount, selectedTip === -1 && styles.tipAmountSelected]}>{t('customTip', 'Custom')}</Text>
              )}
            </TouchableOpacity>
          </View>

          {pendingOrderId ? (
            <TouchableOpacity
              onPress={() => void checkPendingTipOrder()}
              accessibilityRole="button"
              style={styles.pendingBanner}
            >
              <Text style={styles.pendingText}>
                {awaitingVerification
                  ? `Payment received — checking confirmation (${pendingOrderId})`
                  : `Tip checkout open (${pendingOrderId}) — Tap to verify status`}
              </Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.trustBanner}>
            <Icon name="shield-check" size={20} color={_tc.success} />
            <Text style={styles.trustText}>
              {PAYMENT_TEST_MODE
                ? 'Tip payments are verified via official Razorpay Checkout (TEST MODE — no real charge). 100% goes to the companion.'
                : 'Tip payments are verified server-side via official Razorpay Checkout. 100% goes to the companion.'}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[styles.primaryBtn, (isPayDisabled || isSubmitting || awaitingVerification) && { opacity: 0.5 }]}
          disabled={isPayDisabled || isSubmitting || awaitingVerification}
          onPress={() => void handlePayTip()}
          accessibilityRole="button"
          accessibilityLabel={t('a11yPayTip', 'Pay tip amount')}
        >
          <Text style={styles.primaryBtnText}>
            {awaitingVerification ? 'Checking Confirmation…' : isSubmitting ? 'Opening Checkout...' : getButtonLabel()}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: _tc.background },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 16 },
    iconBtn: { padding: 8, backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
    headerTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },
    skipBtn: { fontSize: 15, fontWeight: 'bold', color: _tc.textSecondary, paddingHorizontal: 8 },
    content: { flexGrow: 1, padding: 24, alignItems: 'center', paddingTop: 40, paddingBottom: 40 },
    iconCircle: { width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center', marginBottom: 24 },
    title: { fontSize: 24, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 12 },
    subtitle: { fontSize: 15, color: _tc.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: 40, paddingHorizontal: 20 },
    tipGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16, marginBottom: 28 },
    tipCard: { width: '45%', height: 80, backgroundColor: _tc.surface, borderRadius: 20, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: _tc.border },
    tipCardSelected: { borderColor: _tc.primary, backgroundColor: 'rgba(212, 175, 55, 0.1)' },
    tipAmount: { fontSize: 24, fontWeight: 'bold', color: _tc.textPrimary },
    tipAmountSelected: { color: _tc.primary },
    customInputWrapper: { flexDirection: 'row', alignItems: 'center' },
    customInput: { fontSize: 24, fontWeight: 'bold', color: _tc.primary, minWidth: 40, padding: 0, margin: 0 },
    pendingBanner: { width: '100%', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(212,175,55,0.4)', backgroundColor: 'rgba(212,175,55,0.1)', marginBottom: 16, alignItems: 'center' },
    pendingText: { fontSize: 12, fontWeight: '700', color: _tc.primary },
    trustBanner: { flexDirection: 'row', backgroundColor: 'rgba(16, 185, 129, 0.1)', padding: 16, borderRadius: 12, alignItems: 'center', gap: 12 },
    trustText: { flex: 1, color: _tc.success, fontSize: 13, lineHeight: 20, fontWeight: '500' },
    bottomBar: { padding: 20, paddingBottom: 32, backgroundColor: _tc.surface, borderTopWidth: 1, borderTopColor: _tc.border },
    primaryBtn: { width: '100%', backgroundColor: _tc.primary, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
    primaryBtnText: { color: _tc.onPrimary, fontSize: 15, fontWeight: 'bold' },
  });
