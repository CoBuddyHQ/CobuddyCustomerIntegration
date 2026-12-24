import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  StatusBar, Share, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { walletApi, WalletBalance, Transaction } from '../../services/api';
import { useAuthStore } from '../../store/slices/authStore';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { isTransactionSettled } from '../../utils/walletPresentation';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

const formatBucketLabel = (bucket?: string | null, isTestMode?: boolean) => {
  if (bucket === 'test' || isTestMode) return 'TEST';
  if (bucket === 'promo') return 'PROMO';
  if (bucket === 'paid') return 'PAID';
  return null;
};

export const WalletScreen = () => {
  const { colors: _tc, isDark: _isDark } = useThemeColors();
  const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('wallet.wallet');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const { kycStatus } = useAuthStore();

  const [wallet, setWallet] = useState<WalletBalance | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const fetchWalletData = React.useCallback(async (isMountedRef?: { current: boolean }) => {
    setIsLoading(true);
    setLoadFailed(false);
    try {
      const [wb, txs] = await Promise.allSettled([
        walletApi.getWalletBalance(),
        walletApi.getTransactions(),
      ]);
      if (isMountedRef && !isMountedRef.current) return;
      if (wb.status === 'fulfilled' && wb.value) {
        setWallet(wb.value);
      }
      if (txs.status === 'fulfilled' && txs.value?.data) {
        setTransactions(txs.value.data);
      }
      if (wb.status === 'rejected' || txs.status === 'rejected') {
        setLoadFailed(true);
      }
    } catch {
      if (!isMountedRef || isMountedRef.current) setLoadFailed(true);
    } finally {
      if (!isMountedRef || isMountedRef.current) setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      const ref = { current: true };
      void fetchWalletData(ref);
      return () => {
        ref.current = false;
      };
    }, [fetchWalletData]),
  );

  const paidCredits = Number(wallet?.paidCredits ?? 0);
  const promoCredits = Number(wallet?.promoCredits ?? 0);
  const testCredits = Number(wallet?.testCredits ?? 0);
  const addMoneyMode = wallet?.addMoneyMode ?? 'test';
  const canAddMoney = addMoneyMode !== 'disabled';

  const displayTransactions = transactions.map((tx: any) => {
    const rawType = String(tx.type || '').toLowerCase();
    const isSettled = isTransactionSettled(tx.status);
    const isCredit = ['credit', 'add_money', 'refund', 'cashback'].includes(rawType);
    const isRefund = rawType === 'refund';
    const isLegacyWithdrawal = rawType === 'withdrawal';
    const positive = tx.positive !== undefined ? tx.positive : isCredit;
    const rawDate = tx.createdAt || tx.date;
    const formattedDate = rawDate
      ? new Date(rawDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : 'Recent';
    const bucketTag = formatBucketLabel(tx.creditBucket, tx.isTestMode);

    return {
      id: tx.id,
      type: tx.type,
      title: isLegacyWithdrawal
        ? `Legacy Withdrawal (Historical)`
        : tx.description ||
          (isRefund
            ? t('txTypes.refundProcessed', 'Refund')
            : isCredit
              ? t('txTypes.moneyAdded', 'Credits Added')
              : tx.booking?.companionName
                ? `Session with ${tx.booking.companionName}`
                : t('txTypes.sessionPayment', 'Booking Payment')),
      method: tx.category || tx.paymentSource || tx.referenceId || 'CoBuddy Credits',
      bucketTag,
      isSettled,
      statusRaw: String(tx.status || '').toLowerCase(),
      amount: `${isSettled ? (positive ? '+' : '-') : ''} ₹${Math.abs(Number(tx.amount) || 0).toLocaleString('en-IN')}`,
      date: formattedDate,
      positive: isSettled && positive,
      isRefund,
    };
  });

  const handleShareStatement = async () => {
    const balanceLine = `CoBuddy Credits Balance: ₹${Number(wallet?.balance || 0).toLocaleString('en-IN')} (Paid: ₹${paidCredits}, Promo: ₹${promoCredits}, Test: ₹${testCredits})`;
    const txLines = displayTransactions.length > 0
      ? displayTransactions
          .map((item) => `• ${item.date} | ${item.title}${item.bucketTag ? ` [${item.bucketTag}]` : ''} | ${item.amount}`)
          .join('\n')
      : 'No transactions recorded yet.';
    await Share.share({
      title: 'CoBuddy Credits Statement',
      message: `CoBuddy Credits Statement (Booking-Only)\n${balanceLine}\n\nRecent Transactions:\n${txLines}`,
    }).catch(() => {});
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => smartGoBack()}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>CoBuddy Credits</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {isLoading ? (
          <View style={styles.walletStatus}>
            <ActivityIndicator color={_tc.primary} />
            <Text style={styles.walletStatusText}>Loading your CoBuddy Credits…</Text>
          </View>
        ) : loadFailed ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => void fetchWalletData()}
            style={styles.errorBanner}
          >
            <Icon name="alert-circle-outline" size={18} color={_tc.error} />
            <Text style={styles.walletErrorText}>
              Credits details are unavailable. Tap to retry.
            </Text>
          </TouchableOpacity>
        ) : null}

        {/* Credits Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroGlow} />
          <View style={styles.bookingOnlyBadge}>
            <Icon name="ticket-confirmation-outline" size={13} color={_tc.primary} />
            <Text style={styles.bookingOnlyText}>BOOKING-ONLY CREDITS</Text>
          </View>

          <Text style={styles.heroSubtitle}>Available Credits</Text>
          <View style={styles.balanceRow}>
            <Text style={styles.currencySymbol}>₹</Text>
            <Text style={styles.balanceText}>
              {wallet ? Number(wallet.balance ?? 0).toLocaleString('en-IN') : '—'}
            </Text>
          </View>

          {/* Separated Credit Buckets */}
          <View style={styles.bucketsRow}>
            <View style={styles.bucketCard}>
              <Text style={styles.bucketLabel}>Paid</Text>
              <Text style={styles.bucketValue}>₹{paidCredits.toLocaleString('en-IN')}</Text>
            </View>
            <View style={styles.bucketCard}>
              <Text style={styles.bucketLabel}>Promo</Text>
              <Text style={styles.bucketValue}>₹{promoCredits.toLocaleString('en-IN')}</Text>
            </View>
            <View style={[styles.bucketCard, styles.bucketCardTest]}>
              <Text style={[styles.bucketLabel, { color: _tc.warning }]}>Test / Demo</Text>
              <Text style={[styles.bucketValue, { color: _tc.warning }]}>₹{testCredits.toLocaleString('en-IN')}</Text>
            </View>
          </View>

          <View style={styles.statsContainer}>
            <View style={styles.statBadgeNeutral}>
              <Icon name="shield-check-outline" size={14} color={_tc.primary} />
              <Text style={styles.statBadgeNeutralText}>
                Escrow Held: ₹{Number(wallet?.escrowHeld ?? 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={styles.statBadgeNeutral}>
              <Icon name="cash-refund" size={14} color={_tc.success} />
              <Text style={styles.statBadgeNeutralText}>
                Pending Refunds: ₹{Number(wallet?.pendingRefund ?? wallet?.pendingRefunds ?? 0).toLocaleString('en-IN')}
              </Text>
            </View>
          </View>

          {kycStatus !== 'verified' && (
            <TouchableOpacity
              style={styles.kycWarningBox}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('KYCStack')}
              accessibilityRole="button"
              accessibilityLabel={t('a11yWalletRestrictedTo10000L', 'Complete KYC to verify account')}
            >
              <Icon name="alert-circle-outline" size={16} color={_tc.error} />
              <Text style={styles.kycWarningText}>
                Credits limit applies until KYC is verified. Complete KYC to unlock full booking access.
              </Text>
              <Icon name="chevron-right" size={16} color={_tc.error} />
            </TouchableOpacity>
          )}
        </View>

        {/* Booking-Only Rule Notice */}
        <View style={styles.policyNotice}>
          <Icon name="lock-outline" size={18} color={_tc.primary} />
          <Text style={styles.policyNoticeText}>
            CoBuddy Credits can only be used for eligible CoBuddy bookings. Cash withdrawal, UPI transfer, bank transfer, and peer-to-peer transfers are disabled.
          </Text>
        </View>

        {/* Actions Row (Withdraw removed permanently) */}
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={[styles.actionBtn, !canAddMoney && { opacity: 0.55 }]}
            activeOpacity={0.8}
            disabled={!canAddMoney}
            onPress={() => navigation.navigate('AddMoneyScreen')}
            accessibilityRole="button"
            accessibilityLabel={canAddMoney ? 'Add Credits' : 'Add Credits Unavailable'}
          >
            <View style={styles.actionIconBox}>
              <Icon name="plus" size={24} color={_tc.primary} />
            </View>
            <Text style={styles.actionLabel}>
              {addMoneyMode === 'test' ? 'Add Credits (Test)' : addMoneyMode === 'live' ? 'Add Credits' : 'Top-up Paused'}
            </Text>
            {addMoneyMode === 'test' ? (
              <View style={styles.testBadge}>
                <Text style={styles.testBadgeText}>TEST</Text>
              </View>
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionBtn}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('TransactionHistoryScreen')}
            accessibilityRole="button"
            accessibilityLabel="Credit & Refund History"
          >
            <View style={styles.actionIconBoxSecondary}>
              <Icon name="history" size={24} color={_tc.textPrimary} />
            </View>
            <Text style={styles.actionLabel}>History & Refunds</Text>
          </TouchableOpacity>
        </View>

        {/* Payment Methods (booking payments only) */}
        <TouchableOpacity
          style={styles.paymentCard}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('PaymentMethodsScreen')}
          accessibilityRole="button"
          accessibilityLabel={t('a11yViewPaymentMethods', 'View payment methods')}
        >
          <View style={styles.paymentIconWrap}>
            <Icon name="credit-card-outline" size={22} color={_tc.primary} />
          </View>
          <View style={styles.paymentMeta}>
            <Text style={styles.paymentTitle}>{t('paymentMethodsTitle', 'Payment Methods')}</Text>
            <Text style={styles.paymentSub}>Saved Cards & UPI for paying bookings</Text>
          </View>
          <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
        </TouchableOpacity>

        {/* Recent Transactions */}
        <View style={styles.txCard}>
          <View style={styles.txHeader}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.sectionTitle}>Recent Activity & Refunds</Text>
              <TouchableOpacity
                style={styles.downloadRow}
                onPress={handleShareStatement}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t('a11yDownloadStatement', 'Download Statement')}
              >
                <Icon name="download" size={14} color={_tc.primary} />
                <Text style={styles.downloadText}>{t('downloadStatement', 'Download Statement')}</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate('TransactionHistoryScreen')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('a11yViewAll', 'View All')}
            >
              <Text style={styles.viewAllText}>{t('viewAll', 'View All')}</Text>
            </TouchableOpacity>
          </View>

          {displayTransactions.length === 0 ? (
            <Text style={styles.emptyTxText}>No credit or refund transactions yet.</Text>
          ) : (
            displayTransactions.map((tx: any, index: number) => (
              <TouchableOpacity
                key={tx.id}
                onPress={() => navigation.navigate('TransactionDetailScreen', { transactionId: tx.id })}
                style={[styles.txItem, index !== displayTransactions.length - 1 && styles.txBorder]}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                <View style={[styles.txIconWrap, tx.positive ? styles.txIconWrapPos : styles.txIconWrapNeg, tx.isRefund && styles.txIconWrapRefund]}>
                  <Icon
                    name={tx.isRefund ? 'arrow-u-left-top' : tx.positive ? 'arrow-bottom-left' : 'arrow-top-right'}
                    size={18}
                    color={tx.isRefund ? _tc.warning : tx.positive ? _tc.success : _tc.error}
                  />
                </View>
                <View style={styles.txItemMeta}>
                  <View style={styles.txTitleRow}>
                    <Text style={styles.txItemTitle} numberOfLines={1}>{tx.title}</Text>
                    {tx.bucketTag ? (
                      <View style={[styles.bucketPill, tx.bucketTag === 'TEST' && styles.bucketPillTest]}>
                        <Text style={[styles.bucketPillText, tx.bucketTag === 'TEST' && { color: _tc.warning }]}>
                          {tx.bucketTag}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.txItemDate} numberOfLines={2}>
                    {[tx.date, tx.method, tx.statusRaw === 'pending' ? 'Processing' : tx.statusRaw === 'failed' ? 'Failed' : tx.isSettled ? 'Completed' : 'Pending'].filter(Boolean).join(' • ')}
                  </Text>
                </View>
                <Text style={[styles.txItemAmount, tx.positive ? styles.txAmountPos : styles.txAmountNeg, tx.isRefund && styles.txAmountRefund]}>
                  {tx.amount}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </View>

        <View style={styles.trustFooter}>
          <Icon name="shield-lock-outline" size={16} color={_tc.primary} />
          <Text style={styles.trustFooterText}>Secured by CoBuddy Credits Ledger</Text>
        </View>
        <Text style={styles.trustSubtext}>
          Paid, promotional, and test credits are tracked in separate buckets. Test credits never mix with real money.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: _tc.background },
    walletStatus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
    walletStatusText: { color: _tc.textSecondary },
    errorBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: 'rgba(239, 68, 68, 0.1)' },
    walletErrorText: { color: _tc.error, fontSize: 13, fontWeight: '600' },

    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
    backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
    headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },

    scrollContent: { padding: 16, paddingBottom: 40, gap: 16 },

    heroCard: {
      backgroundColor: _tc.surface,
      borderRadius: 24,
      padding: 24,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: 'rgba(212, 175, 55, 0.25)',
      overflow: 'hidden',
    },
    heroGlow: { position: 'absolute', top: -50, left: '20%', width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(212,175,55,0.1)' },
    bookingOnlyBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(212,175,55,0.12)', borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100, marginBottom: 12 },
    bookingOnlyText: { fontSize: 10, fontWeight: '700', color: _tc.primary, letterSpacing: 0.8 },
    heroSubtitle: { fontSize: 13, color: _tc.textSecondary, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
    balanceRow: { flexDirection: 'row', alignItems: 'flex-start' },
    currencySymbol: { fontSize: 24, color: _tc.primary, fontWeight: 'bold', marginTop: 4, marginRight: 4 },
    balanceText: { fontSize: 44, fontWeight: 'bold', color: _tc.textPrimary },

    bucketsRow: { flexDirection: 'row', gap: 8, width: '100%', marginTop: 18 },
    bucketCard: { flex: 1, backgroundColor: _tc.subtleTint, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', borderWidth: 1, borderColor: _tc.border },
    bucketCardTest: { borderColor: 'rgba(245, 158, 11, 0.35)', backgroundColor: 'rgba(245, 158, 11, 0.08)' },
    bucketLabel: { fontSize: 10, fontWeight: '700', color: _tc.textSecondary, textTransform: 'uppercase', marginBottom: 4 },
    bucketValue: { fontSize: 13, fontWeight: 'bold', color: _tc.textPrimary },

    statsContainer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 14 },
    statBadgeNeutral: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: _tc.subtleTint, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: _tc.hairline },
    statBadgeNeutralText: { fontSize: 11, color: _tc.textSecondary, fontWeight: '600' },

    kycWarningBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(239, 68, 68, 0.1)', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)', marginTop: 14, width: '100%', gap: 8 },
    kycWarningText: { flex: 1, fontSize: 12, color: _tc.error, fontWeight: '500' },

    policyNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: 'rgba(212,175,55,0.08)', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: 'rgba(212,175,55,0.22)' },
    policyNoticeText: { flex: 1, fontSize: 12, color: _tc.textSecondary, lineHeight: 18 },

    actionsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    actionBtn: { flex: 1, alignItems: 'center', backgroundColor: _tc.surface, paddingVertical: 16, borderRadius: 20, borderWidth: 1, borderColor: _tc.border, position: 'relative' },
    actionIconBox: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
    actionIconBoxSecondary: { width: 48, height: 48, borderRadius: 24, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
    actionLabel: { fontSize: 12, fontWeight: '600', color: _tc.textPrimary },
    testBadge: { position: 'absolute', top: 10, right: 10, backgroundColor: 'rgba(245,158,11,0.16)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.4)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
    testBadgeText: { fontSize: 9, fontWeight: 'bold', color: _tc.warning },

    paymentCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: _tc.surface, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: _tc.border },
    paymentIconWrap: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center' },
    paymentMeta: { flex: 1 },
    paymentTitle: { fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 2 },
    paymentSub: { fontSize: 12, color: _tc.textSecondary },

    txCard: { backgroundColor: _tc.surface, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: _tc.border },
    txHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
    sectionTitle: { fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary },
    downloadRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
    downloadText: { fontSize: 12, color: _tc.primary, fontWeight: '500' },
    viewAllText: { fontSize: 13, color: _tc.primary, fontWeight: '600', marginTop: 2 },
    emptyTxText: { fontSize: 13, color: _tc.textSecondary, textAlign: 'center', paddingVertical: 18 },

    txItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12 },
    txBorder: { borderBottomWidth: 1, borderBottomColor: _tc.border },
    txIconWrap: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
    txIconWrapPos: { backgroundColor: 'rgba(16, 185, 129, 0.1)' },
    txIconWrapNeg: { backgroundColor: 'rgba(239, 68, 68, 0.1)' },
    txIconWrapRefund: { backgroundColor: 'rgba(245, 158, 11, 0.1)' },

    txItemMeta: { flex: 1 },
    txTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
    txItemTitle: { fontSize: 13, fontWeight: '600', color: _tc.textPrimary, flexShrink: 1 },
    bucketPill: { backgroundColor: 'rgba(212,175,55,0.14)', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
    bucketPillTest: { backgroundColor: 'rgba(245,158,11,0.18)' },
    bucketPillText: { fontSize: 9, fontWeight: '700', color: _tc.primary },
    txItemDate: { fontSize: 11, color: _tc.textSecondary },

    txItemAmount: { fontSize: 14, fontWeight: 'bold' },
    txAmountPos: { color: _tc.success },
    txAmountNeg: { color: _tc.textPrimary },
    txAmountRefund: { color: _tc.warning },

    trustFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 6 },
    trustFooterText: { fontSize: 12, fontWeight: '600', color: _tc.textSecondary },
    trustSubtext: { fontSize: 11, color: _tc.textSecondary, textAlign: 'center', marginTop: 4, paddingHorizontal: 20, opacity: 0.8, lineHeight: 16 },
  });
