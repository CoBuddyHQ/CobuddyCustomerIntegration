import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import React, { useState } from 'react';
import { 
  View, Text, StyleSheet, ScrollView, TouchableOpacity, 
  StatusBar, Alert, Share 
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { walletApi, WalletBalance, Transaction } from '../../services/api';
import { useAuthStore } from '../../store/slices/authStore';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ActivityIndicator } from 'react-native';
import { isTransactionSettled } from '../../utils/walletPresentation';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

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

  const displayTransactions = transactions.map((tx: any) => {
    const isSettled = isTransactionSettled(tx.status);
    const isCredit = ['credit', 'add_money', 'refund', 'cashback'].includes(String(tx.type || '').toLowerCase());
    const isRefund = String(tx.type || '').toLowerCase() === 'refund';
    const positive = tx.positive !== undefined ? tx.positive : isCredit;
    const rawDate = tx.createdAt || tx.date;
    const formattedDate = rawDate
      ? new Date(rawDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : 'Recent';
    return ({
      id: tx.id,
      type: tx.type,
      title: tx.description || (isRefund ? t('txTypes.refundProcessed', 'Refund') : isCredit ? t('txTypes.moneyAdded', 'Money Added') : tx.booking?.companionName ? `Session with ${tx.booking.companionName}` : t('txTypes.sessionPayment', 'Wallet transaction')),
      method: tx.category || tx.paymentSource || tx.referenceId || 'Wallet Transaction',
      isSettled,
      amount: `${isSettled ? (positive ? '+' : '-') : ''} ₹${Math.abs(Number(tx.amount) || 0).toLocaleString()}`,
      date: formattedDate,
      positive: isSettled && positive,
      isRefund,
    });
  });

  const handleShareStatement = async () => {
    const balanceLine = `Wallet Balance: ₹${Number(wallet?.balance || 0).toLocaleString('en-IN')}`;
    const txLines = displayTransactions.length > 0
      ? displayTransactions.map(item => `• ${item.date} | ${item.title} | ${item.amount}`).join('\n')
      : 'No transactions recorded yet.';
    await Share.share({
      title: 'CoBuddy Wallet Statement',
      message: `CoBuddy Wallet Statement\n${balanceLine}\n\nRecent Transactions:\n${txLines}`,
    }).catch(() => {});
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backBtn} 
          onPress={() => smartGoBack()}
          activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'My Wallet')}</Text>
        <View style={styles.backBtn} /> 
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

        {isLoading ? (
          <View style={styles.walletStatus}>
            <ActivityIndicator color={_tc.primary} />
            <Text style={styles.walletStatusText}>Loading your wallet…</Text>
          </View>
        ) : loadFailed ? (
          <Text accessibilityRole="alert" style={styles.walletErrorText}>
            Wallet details are unavailable. No balance or transactions are being shown.
          </Text>
        ) : null}

        
        <View style={styles.heroCard}>
          <View style={styles.heroGlow} />
          <Text style={styles.heroSubtitle}>{t('availableBalance', 'Available Balance')}</Text>
          <View style={styles.balanceRow}>
            <Text style={styles.currencySymbol}>₹</Text>
            <Text style={styles.balanceText}>{wallet ? wallet.balance.toLocaleString() : '—'}</Text>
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
              onPress={() => navigation.navigate('KYCStack')} accessibilityRole="button" accessibilityLabel={t('a11yWalletRestrictedTo10000L', 'Wallet restricted to ₹10,000 l...')}
            >
              <Icon name="alert-circle-outline" size={16} color={_tc.error} />
              <Text style={styles.kycWarningText}>{t('kycWarning', 'Wallet restricted to ₹10,000 limit. Complete KYC to upgrade.')}</Text>
              <Icon name="chevron-right" size={16} color={_tc.error} />
            </TouchableOpacity>
          )}
        </View>

        
        <View style={styles.actionsRow}>
          <TouchableOpacity style={styles.actionBtn} activeOpacity={0.8} onPress={() => navigation.navigate('AddMoneyScreen')} accessibilityRole="button" accessibilityLabel={t('a11yAddMoney', 'Add Money')}>
            <View style={styles.actionIconBox}>
              <Icon name="plus" size={24} color={_tc.primary} />
            </View>
            <Text style={styles.actionLabel}>{t('addMoney', 'Add Money')}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionBtn} activeOpacity={0.8} onPress={() => Alert.alert(t('alertTitleAutoReload', 'Auto-Reload'), t('alertMsgThisfeaturewillbeava', 'This feature will be available in V2.'))} accessibilityRole="button" accessibilityLabel={t('a11yAutoReload', 'Auto-Reload')}>
            <View style={styles.actionIconBoxV2}>
              <Icon name="autorenew" size={24} color={_tc.textSecondary} />
            </View>
            <Text style={styles.actionLabel}>{t('autoReload', 'Auto-Reload')}</Text>
            <View style={styles.v2Badge}><Text style={styles.v2BadgeText}>{t('v2', 'V2')}</Text></View>
          </TouchableOpacity>

            <TouchableOpacity style={styles.actionBtn} activeOpacity={0.8} onPress={() => navigation.navigate('WithdrawMoneyScreen')} accessibilityRole="button" accessibilityLabel={t('a11yWithdraw', 'Withdraw')}>
              <View style={styles.actionIconBoxSecondary}>
                <Icon name="bank-transfer" size={24} color={_tc.textPrimary} />
              </View>
              <Text style={styles.actionLabel}>{t('withdraw', 'Withdraw')}</Text>
            </TouchableOpacity>
        </View>

        
        <TouchableOpacity style={styles.paymentCard} activeOpacity={0.8} onPress={() => navigation.navigate('PaymentMethodsScreen')} accessibilityRole="button" accessibilityLabel={t('a11yViewPaymentMethods', 'View payment methods')}>
          <View style={styles.paymentIconWrap}>
            <Icon name="credit-card-outline" size={22} color={_tc.primary} />
          </View>
          <View style={styles.paymentMeta}>
            <Text style={styles.paymentTitle}>{t('paymentMethodsTitle', 'Payment Methods')}</Text>
            <Text style={styles.paymentSub}>{t('paymentMethodsSub', 'Manage saved Cards & UPI')}</Text>
          </View>
          <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
        </TouchableOpacity>

        
        <View style={styles.txCard}>
          <View style={styles.txHeader}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.sectionTitle}>{t('recentTransactions', 'Recent Transactions')}</Text>
              <TouchableOpacity style={styles.downloadRow} onPress={handleShareStatement} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yDownloadStatement', 'Download Statement')}>
                <Icon name="download" size={14} color={_tc.primary} />
                <Text style={styles.downloadText}>{t('downloadStatement', 'Download Statement')}</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={() => navigation.navigate('TransactionHistoryScreen')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yViewAll', 'View All')}>
              <Text style={styles.viewAllText}>{t('viewAll', 'View All')}</Text>
            </TouchableOpacity>
          </View>

          {displayTransactions.map((tx: any, index: number) => (
            <View key={tx.id} style={[styles.txItem, index !== displayTransactions.length - 1 && styles.txBorder]}>
              <View style={[styles.txIconWrap, tx.positive ? styles.txIconWrapPos : styles.txIconWrapNeg, tx.isRefund && styles.txIconWrapRefund]}>
                <Icon 
                  name={tx.isRefund ? "arrow-u-left-top" : tx.positive ? "arrow-bottom-left" : "arrow-top-right"} 
                  size={18} 
                  color={tx.isRefund ? _tc.warning : tx.positive ? _tc.success : _tc.error} 
                />
              </View>
              <View style={styles.txItemMeta}>
                <Text style={styles.txItemTitle}>{tx.title}</Text>
                <Text style={styles.txItemDate}>
                  {[tx.date, tx.method, tx.isSettled ? 'Server reported settled' : 'Not confirmed settled'].filter(Boolean).join(' • ')}
                </Text>
              </View>
              <Text style={[styles.txItemAmount, tx.positive ? styles.txAmountPos : styles.txAmountNeg, tx.isRefund && styles.txAmountRefund]}>
                {tx.amount}
              </Text>
            </View>
          ))}
        </View>

        
        <View style={styles.trustFooter}>
          <Icon name="shield-lock-outline" size={16} color={_tc.primary} />
          <Text style={styles.trustFooterText}>Secured by CoBuddy Wallet Ledger</Text>
        </View>
        <Text style={styles.trustSubtext}>Instant top-ups, cancellation refunds, and withdrawals are tracked live on your account.</Text>

      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          walletStatus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
          walletStatusText: { color: _tc.textSecondary },
          walletErrorText: { color: _tc.error, textAlign: 'center', padding: 12 },
          
          // Header
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },

          scrollContent: { padding: 16, paddingBottom: 40, gap: 20 },

          // Hero Card
          heroCard: { 
            backgroundColor: _tc.surface, 
            borderRadius: 24, 
            padding: 24, 
            alignItems: 'center', 
            borderWidth: 1, 
            borderColor: 'rgba(212, 175, 55, 0.2)',
            overflow: 'hidden'
          },
          heroGlow: { position: 'absolute', top: -50, left: '20%', width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(212,175,55,0.1)' },
          heroSubtitle: { fontSize: 13, color: _tc.textSecondary, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
          balanceRow: { flexDirection: 'row', alignItems: 'flex-start' },
          currencySymbol: { fontSize: 24, color: _tc.primary, fontWeight: 'bold', marginTop: 4, marginRight: 4 },
          balanceText: { fontSize: 48, fontWeight: 'bold', color: _tc.textPrimary },
          
          statsContainer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 16 },
          statBadgeWarning: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(245, 158, 11, 0.1)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.2)' },
          statBadgeWarningText: { fontSize: 12, color: _tc.warning, fontWeight: '600' },
          statBadgeNeutral: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: _tc.subtleTint, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: _tc.hairline },
          statBadgeNeutralText: { fontSize: 12, color: _tc.textSecondary, fontWeight: '600' },

          kycWarningBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(239, 68, 68, 0.1)', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)', marginTop: 16, width: '100%', gap: 8 },
          kycWarningText: { flex: 1, fontSize: 12, color: _tc.error, fontWeight: '500' },

          // Actions Row
          actionsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
          actionBtn: { flex: 1, alignItems: 'center', backgroundColor: _tc.surface, paddingVertical: 16, borderRadius: 20, borderWidth: 1, borderColor: _tc.border, position: 'relative' },
          actionIconBox: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
          actionIconBoxV2: { width: 48, height: 48, borderRadius: 24, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
          actionIconBoxSecondary: { width: 48, height: 48, borderRadius: 24, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
          actionLabel: { fontSize: 12, fontWeight: '600', color: _tc.textPrimary },
          v2Badge: { position: 'absolute', top: 10, right: 10, backgroundColor: _tc.surface, borderWidth: 1, borderColor: _tc.border, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
          v2BadgeText: { fontSize: 9, fontWeight: 'bold', color: _tc.textSecondary },

          // Payment Bridge
          paymentCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: _tc.surface, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: _tc.border },
          paymentIconWrap: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center' },
          paymentMeta: { flex: 1 },
          paymentTitle: { fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 2 },
          paymentSub: { fontSize: 12, color: _tc.textSecondary },

          // Transactions
          txCard: { backgroundColor: _tc.surface, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: _tc.border },
          txHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
          sectionTitle: { fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary },
          downloadRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
          downloadText: { fontSize: 12, color: _tc.primary, fontWeight: '500' },
          viewAllText: { fontSize: 13, color: _tc.primary, fontWeight: '600', marginTop: 2 },
          
          txItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 14 },
          txBorder: { borderBottomWidth: 1, borderBottomColor: _tc.border },
          txIconWrap: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
          txIconWrapPos: { backgroundColor: 'rgba(16, 185, 129, 0.1)' }, // Success Green bg
          txIconWrapNeg: { backgroundColor: 'rgba(239, 68, 68, 0.1)' }, // Error Red bg
          txIconWrapRefund: { backgroundColor: 'rgba(245, 158, 11, 0.1)' }, // Warning Orange bg
          
          txItemMeta: { flex: 1 },
          txItemTitle: { fontSize: 14, fontWeight: '600', color: _tc.textPrimary, marginBottom: 2 },
          txItemDate: { fontSize: 11, color: _tc.textSecondary },
          
          txItemAmount: { fontSize: 14, fontWeight: 'bold' },
          txAmountPos: { color: _tc.success },
          txAmountNeg: { color: _tc.textPrimary },
          txAmountRefund: { color: _tc.warning },

          // Footer
          trustFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10 },
          trustFooterText: { fontSize: 12, fontWeight: '600', color: _tc.textSecondary },
          trustSubtext: { fontSize: 11, color: _tc.textSecondary, textAlign: 'center', marginTop: 4, paddingHorizontal: 20, opacity: 0.7, lineHeight: 16 }
        });
