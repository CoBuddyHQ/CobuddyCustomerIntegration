import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useTranslation } from 'react-i18next';
import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Alert, ActivityIndicator, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { walletApi } from '../../services/api';
import type { Transaction } from '../../services/api/wallet.api';
import { RootStackParamList } from '../../types/navigation';
import { isTransactionSettled, normalizeTransactionState } from '../../utils/walletPresentation';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const TransactionDetailScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('wallet.transactionDetail');
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'TransactionDetailScreen'>>();
  const [tx, setTx] = useState<Transaction | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const id = route.params?.transactionId;
    if (!id) { setNotFound(true); setIsLoading(false); return; }
    walletApi.getTransaction(id)
      .then(data => { setTx(data); })
      .catch(() => { setNotFound(true); })
      .finally(() => setIsLoading(false));
  }, [route.params?.transactionId]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
            <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('headerTitle', 'Transaction Details')}</Text>
          <View style={styles.backBtn} />
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={_tc.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (notFound || !tx) {

    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
            <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('headerTitle', 'Transaction Details')}</Text>
          <View style={styles.backBtn} />
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <Icon name="receipt" size={48} color={_tc.textSecondary} />
          <Text style={{ fontSize: 15, color: _tc.textSecondary }}>{t('emptyTextNotFound', 'Transaction not found.')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const transactionState = normalizeTransactionState(tx.status);
  const isSettled = isTransactionSettled(tx.status);
  const statusColor = transactionState === 'failed'
    ? _tc.error
    : isSettled
      ? _tc.success
      : _tc.warning;

  const anyTx = tx as any;
  const createdDate = anyTx.createdAt ? new Date(anyTx.createdAt) : null;
  const displayRef = tx.refId || anyTx.referenceId || tx.id;
  const displayDate = tx.date || (createdDate ? createdDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Recent');
  const displayTime = tx.time || (createdDate ? createdDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—');
  const displayCategory = tx.category || tx.type || 'Wallet';
  const displaySource = tx.paymentSource || anyTx.gateway || 'CoBuddy Credits';
  const displayBucket = anyTx.creditBucket ? String(anyTx.creditBucket).toUpperCase() : null;
  const displayModeLabel = anyTx.isTestMode ? 'TEST / DEMO (No Real Money)' : null;
  const displayCompanion = tx.companion || anyTx.booking?.companionName;
  const displayDuration = tx.duration || (anyTx.booking?.durationHours ? `${anyTx.booking.durationHours} hrs` : '—');
  const isPositive = tx.positive !== undefined ? tx.positive : ['credit', 'add_money', 'refund', 'cashback'].includes(String(tx.type || '').toLowerCase());
  const displayAmount = typeof tx.amount === 'number' ? `${isPositive ? '+' : '-'} ₹${Math.abs(tx.amount).toLocaleString('en-IN')}` : tx.amount;

  const handleDownload = async () => {
    await Share.share({
      title: `CoBuddy Receipt ${displayRef}`,
      message: `CoBuddy Transaction Receipt\nRef: ${displayRef}\nStatus: ${tx.status}\nAmount: ${displayAmount}\nDate: ${displayDate} ${displayTime}\nCategory: ${displayCategory}${displayCompanion ? `\nCompanion: ${displayCompanion}` : ''}`,
    }).catch(() => {});
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Transaction Details')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        
        <View style={styles.heroCard}>
            <View style={styles.heroGlow} />
            <View style={styles.heroTop}>
                <View style={styles.iconWrap}>
                    <Icon name="receipt" size={28} color={_tc.primary} />
                </View>
                <View style={styles.refBlock}>
                    <Text style={styles.refLabel}>{t('refLabel', 'TRANSACTION ID')}</Text>
                    <Text style={styles.refValue}>{displayRef}</Text>
                    <View style={styles.statusBadge}>
                        <Icon name={isSettled ? 'check-circle' : transactionState === 'failed' ? 'close-circle' : 'clock-outline'} size={12} color={statusColor} />
                        <Text style={[styles.statusBadgeText, { color: statusColor }]}>{t(`status.${tx.status}`, String(tx.status))}</Text>
                    </View>
                </View>
            </View>

            <Text style={[styles.heroAmount, isSettled && isPositive && styles.heroAmountPos]}>{displayAmount}</Text>

            <View style={styles.verifiedBanner}>
                <Icon name="information-outline" size={16} color={_tc.textSecondary} />
                <View style={styles.verifiedMeta}>
                    <Text style={styles.verifiedTitle}>{t('verifiedTitle', 'Verified Transaction')}</Text>
                    <Text style={styles.verifiedSub}>Recorded and verified in your booking-only CoBuddy Credits ledger.</Text>
                </View>
            </View>
        </View>

        
        <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('infoTitle', 'TRANSACTION INFO')}</Text>
            {[
                { icon: 'calendar', label: t('txDetail.date', 'Date'), value: displayDate },
                { icon: 'clock-outline', label: t('txDetail.time', 'Time'), value: displayTime },
                { icon: 'tag-outline', label: t('txDetail.category', 'Category'), value: t(`categoryValues.${displayCategory}`, String(displayCategory)) },
                { icon: 'credit-card-outline', label: t('txDetail.paymentSource', 'Payment Source'), value: displaySource },
                ...(displayBucket ? [{ icon: 'layers-outline', label: 'Credit Bucket', value: displayBucket }] : []),
                ...(displayModeLabel ? [{ icon: 'flask-outline', label: 'Mode', value: displayModeLabel }] : []),
            ].map((row, i, arr) => (
                <View key={row.label} style={[styles.infoRow, i !== arr.length - 1 && styles.infoBorder]}>
                    <Icon name={row.icon} size={18} color={_tc.textSecondary} />
                    <Text style={styles.infoLabel}>{row.label}</Text>
                    <Text style={styles.infoValue}>{row.value}</Text>
                </View>
            ))}
        </View>

        
        {displayCompanion ? (
            <View style={styles.card}>
                <Text style={styles.sectionTitle}>{t('sessionTitle', 'SESSION DETAILS')}</Text>
                <View style={[styles.infoRow, styles.infoBorder]}>
                    <Icon name="account-outline" size={18} color={_tc.primary} />
                    <Text style={styles.infoLabel}>{t('infoCompanion', 'Companion')}</Text>
                    <Text style={styles.infoValue}>{displayCompanion}</Text>
                </View>
                <View style={styles.infoRow}>
                    <Icon name="timer-sand" size={18} color={_tc.primary} />
                    <Text style={styles.infoLabel}>{t('infoDuration', 'Duration')}</Text>
                    <Text style={styles.infoValue}>{displayDuration}</Text>
                </View>
            </View>
        ) : null}

        
        {tx.breakdown && tx.breakdown.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('breakdownTitle', 'PAYMENT BREAKDOWN')}</Text>
            {tx.breakdown.map((item: { label: string; value: string }, i: number) => (
              <View key={item.label} style={[styles.summaryRow, i !== (tx.breakdown?.length ?? 0) - 1 && styles.summaryBorder]}>
                <Text style={styles.summaryLabel}>{t(`breakdownLabels.${item.label}`, String(item.label))}</Text>
                <Text style={styles.summaryValue}>{item.value}</Text>
              </View>
            ))}
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>{t('totalLabel', 'TOTAL')}</Text>
              <Text style={styles.totalValue}>{String(tx.amount).replace('-', '').replace('+', '')}</Text>
            </View>
          </View>
        ) : null}

        
        <TouchableOpacity style={styles.downloadBtn} activeOpacity={0.8} onPress={handleDownload} accessibilityRole="button" accessibilityLabel={t('a11yDownloadReceipt', 'Download Receipt')}>
            <Icon name="download" size={20} color={_tc.surface} />
            <Text style={styles.downloadBtnText}>{t('downloadBtn', 'Download Receipt')}</Text>
        </TouchableOpacity>
        
      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },

          scrollContent: { padding: 16, paddingBottom: 40, gap: 16 },

          heroCard: { backgroundColor: _tc.surface, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: _tc.border, overflow: 'hidden' },
          heroGlow: { position: 'absolute', top: -50, right: -20, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(212, 175, 55, 0.05)' },
          heroTop: { flexDirection: 'row', gap: 16, marginBottom: 16 },
          iconWrap: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center' },
          refBlock: { flex: 1, justifyContent: 'center', gap: 4 },
          refLabel: { fontSize: 10, fontWeight: '600', color: _tc.textSecondary, letterSpacing: 1 },
          refValue: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },
          statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: _tc.subtleTint, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
          statusBadgeText: { fontSize: 11, fontWeight: 'bold', color: _tc.success },
          heroAmount: { fontSize: 36, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 20 },
          heroAmountPos: { color: _tc.success },
          
          verifiedBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: _tc.subtleTint, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          verifiedMeta: { flex: 1 },
          verifiedTitle: { fontSize: 13, fontWeight: 'bold', color: _tc.textPrimary },
          verifiedSub: { fontSize: 11, color: _tc.textSecondary, marginTop: 2 },

          card: { backgroundColor: _tc.surface, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: _tc.border },
          sectionTitle: { fontSize: 11, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1, marginBottom: 16 },
          infoRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12 },
          infoBorder: { borderBottomWidth: 1, borderBottomColor: _tc.border },
          infoLabel: { flex: 1, fontSize: 14, color: _tc.textSecondary },
          infoValue: { fontSize: 14, fontWeight: '600', color: _tc.textPrimary },

          summaryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 },
          summaryBorder: { borderBottomWidth: 1, borderBottomColor: _tc.border },
          summaryLabel: { fontSize: 14, color: _tc.textSecondary },
          summaryValue: { fontSize: 14, fontWeight: '500', color: _tc.textPrimary },
          totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 16, marginTop: 4, borderTopWidth: 1, borderTopColor: 'rgba(212, 175, 55, 0.2)' },
          totalLabel: { fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary },
          totalValue: { fontSize: 18, fontWeight: 'bold', color: _tc.primary },

          downloadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: _tc.primary, paddingVertical: 16, borderRadius: 16, marginTop: 8 },
          downloadBtnText: { fontSize: 15, fontWeight: 'bold', color: _tc.surface },
        });
