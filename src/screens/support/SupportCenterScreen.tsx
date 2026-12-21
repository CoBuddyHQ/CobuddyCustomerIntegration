import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { supportApi } from '../../services/api';
import type { SupportTicket } from '../../services/api/support.api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const SupportCenterScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('support.supportCenter');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const [activeTab, setActiveTab] = useState<'Active' | 'Closed'>('Active');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadTickets = useCallback(async (showRefresh = false) => {
    if (showRefresh) setIsRefreshing(true);
    try {
      const data = await supportApi.listTickets();
      setTickets(Array.isArray(data) ? data : []);
    } catch {
      // Preserve last known tickets on transient errors
    } finally {
      setIsLoading(false);
      if (showRefresh) setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadTickets(false);
    }, [loadTickets]),
  );

  const filteredTickets = tickets.filter(ticket =>
    activeTab === 'Active'
      ? (ticket.status === 'open' || ticket.status === 'in_progress')
      : (ticket.status === 'resolved' || ticket.status === 'closed')
  );

  const getStatusColor = (status: string) => {
    switch(status) {
      case 'open': return _tc.error;
      case 'in_progress': return _tc.primary;
      case 'resolved': return _tc.success;
      case 'closed': return _tc.textSecondary;
      default: return _tc.textSecondary;
    }
  };

  const getStatusLabel = (status: string) => {
    switch(status) {
      case 'open': return 'Open';
      case 'in_progress': return 'In Progress';
      case 'resolved': return 'Resolved';
      case 'closed': return 'Closed';
      default: return status;
    }
  };

  const getCategoryIcon = (cat: string) => {
    const normalized = String(cat || '').toLowerCase();
    if (normalized.includes('pay') || normalized.includes('bill')) return 'credit-card-outline';
    if (normalized.includes('safe') || normalized.includes('inc')) return 'shield-alert-outline';
    if (normalized.includes('acc')) return 'account-cog-outline';
    if (normalized.includes('book') || normalized.includes('sess')) return 'calendar-alert';
    return 'help-circle-outline';
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Support Tickets')}</Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.navigate('HelpCenterScreen')} accessibilityRole="button" accessibilityLabel={t('a11yHelp', 'Help')}>
          <Icon name="help-circle-outline" size={24} color={_tc.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.tabContainer}>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'Active' && styles.activeTab]}
          onPress={() => setActiveTab('Active')}
          activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11yActive', 'Active')}
        >
          <Text style={[styles.tabText, activeTab === 'Active' && styles.activeTabText]}>{t('activeTab', 'Active')}</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'Closed' && styles.activeTab]}
          onPress={() => setActiveTab('Closed')}
          activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11yClosed', 'Closed')}
        >
          <Text style={[styles.tabText, activeTab === 'Closed' && styles.activeTabText]}>{t('closedTab', 'Closed')}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={() => loadTickets(true)} tintColor={_tc.primary} />
        }
      >
        {isLoading ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 }}>
            <ActivityIndicator size="large" color={_tc.primary} />
          </View>
        ) : filteredTickets.length === 0 ? (
          <View style={styles.emptyState}>
            <Icon name="ticket-confirmation-outline" size={48} color={_tc.textSecondary} style={{opacity: 0.5, marginBottom: 16}} />
            <Text style={styles.emptyTitle}>{t('noTickets', 'No {{tab}} tickets', { tab: activeTab.toLowerCase() })}</Text>
            <Text style={styles.emptySub}>{t('emptySub', 'You don\'t have any support tickets in this category right now.')}</Text>
          </View>
        ) : (
          <View style={styles.ticketList}>
            {filteredTickets.map(ticket => (
              <TouchableOpacity 
                key={ticket.id} 
                style={styles.ticketCard}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('SupportTicketDetailScreen', { ticketId: ticket.id })} accessibilityRole="button" accessibilityLabel={t('a11yGoToSupportticketdetail', 'Go to SupportTicketDetail')}
              >
                <View style={styles.ticketHeader}>
                  <View style={styles.ticketMeta}>
                    <Text style={styles.ticketId}>{ticket.id.slice(0, 8).toUpperCase()}</Text>
                    <View style={styles.dot} />
                    <Text style={styles.ticketDate}>{new Date(ticket.createdAt).toLocaleDateString()}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: `${getStatusColor(ticket.status)}15` }]}>
                    <View style={[styles.statusDot, { backgroundColor: getStatusColor(ticket.status) }]} />
                    <Text style={[styles.statusText, { color: getStatusColor(ticket.status) }]}>{t(`status.${ticket.status}`, getStatusLabel(ticket.status))}</Text>
                  </View>
                </View>

                <View style={styles.ticketBody}>
                  <View style={styles.iconBox}>
                    <Icon name={getCategoryIcon(ticket.category)} size={20} color={_tc.textSecondary} />
                  </View>
                  <Text style={styles.ticketSubject} numberOfLines={2}>{ticket.subject}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Floating Action Button */}
      <TouchableOpacity 
        style={styles.fab}
        activeOpacity={0.8}
        onPress={() => navigation.navigate('CreateSupportTicketScreen')} accessibilityRole="button" accessibilityLabel={t('a11yNewTicket', 'New Ticket')}
      >
        <Icon name="plus" size={24} color={_tc.background} />
        <Text style={styles.fabText}>{t('newTicket', 'New Ticket')}</Text>
      </TouchableOpacity>

    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          tabContainer: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
          tab: { flex: 1, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
          activeTab: { borderBottomColor: _tc.primary },
          tabText: { fontSize: 15, fontWeight: '600', color: _tc.textSecondary },
          activeTabText: { color: _tc.primary },

          scrollContent: { padding: 16, paddingBottom: 100 },
          
          ticketList: { gap: 12 },
          ticketCard: { backgroundColor: _tc.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: _tc.border },
          ticketHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
          ticketMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
          ticketId: { fontSize: 12, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 0.5 },
          dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: _tc.border },
          ticketDate: { fontSize: 12, color: _tc.textSecondary },
          
          statusBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, gap: 4 },
          statusDot: { width: 6, height: 6, borderRadius: 3 },
          statusText: { fontSize: 11, fontWeight: 'bold' },

          ticketBody: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
          iconBox: { width: 36, height: 36, borderRadius: 18, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center', marginTop: 2 },
          ticketSubject: { flex: 1, fontSize: 15, fontWeight: '500', color: _tc.textPrimary, lineHeight: 22 },

          emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
          emptyTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 8 },
          emptySub: { fontSize: 14, color: _tc.textSecondary, textAlign: 'center', paddingHorizontal: 40, lineHeight: 20 },

          fab: { position: 'absolute', bottom: 24, right: 24, backgroundColor: _tc.primary, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderRadius: 28, gap: 8, shadowColor: _tc.primary, shadowOffset: {width: 0, height: 4}, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5 },
          fabText: { fontSize: 15, fontWeight: 'bold', color: _tc.background }
        });
