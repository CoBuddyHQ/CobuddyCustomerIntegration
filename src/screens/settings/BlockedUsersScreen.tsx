import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { accountApi } from '../../services/api';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const BlockedUsersScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('settings.blockedUsers');
  const { smartGoBack } = useSmartNavigation();
  const [blockedUsers, setBlockedUsers] = useState<{ id: string; name: string; date: string }[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  React.useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setLoadFailed(false);
    accountApi.getBlockedUsers().then(list => {
      if (isMounted) {
        setBlockedUsers((list || []).map(u => ({
          id: u.id,
          name: u.name || 'CoBuddy User',
          date: u.blockedAt ? new Date(u.blockedAt).toLocaleDateString() : 'Recently',
        })));
      }
    }).catch(() => {
      if (isMounted) setLoadFailed(true);
    }).finally(() => { if (isMounted) setIsLoading(false); });
    return () => { isMounted = false; };
  }, [retryCount]);

  const handleUnblock = (user: { id: string; name: string; date: string }) => {
    Alert.alert(
      t('unblockTitle', 'Unblock User'),
      t('unblockMessage', 'Are you sure you want to unblock {{name}}? They will be able to message you and view your profile again.', { name: user.name }),
      [
        { text: t('cancelBtn', 'Cancel'), style: "cancel" },
        { 
          text: t('unblockBtn', 'Unblock'), 
          style: "destructive",
          onPress: async () => {
            setUnblockingId(user.id);
            try {
              await accountApi.unblockUser(user.id);
              setBlockedUsers(prev => prev.filter(u => u.id !== user.id));
            } catch {
              Alert.alert(
                t('unblockFailedTitle', 'Could not unblock user'),
                t('unblockFailedMessage', 'Check your connection and try again. The blocked status has not been changed.'),
              );
            } finally {
              setUnblockingId(null);
            }
          }
        }
      ]
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('blockedUsersHeader', 'Blocked Users')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        <View style={styles.infoBox}>
            <Icon name="information-outline" size={20} color={_tc.textSecondary} style={{marginTop: 2}} />
            <Text style={styles.infoText}>{t('blockedUsersCannotSendYou', 'Blocked users cannot send you messages, request bookings, or view your profile. They won\'t be notified that you blocked them.')}</Text>
        </View>

        {isLoading ? (
          <View style={styles.emptyState}><ActivityIndicator color={_tc.primary} /></View>
        ) : loadFailed ? (
          <View style={styles.emptyState}>
            <Text accessibilityRole="alert" style={styles.emptyTitle}>{t('loadFailedTitle', 'Could not load blocked users')}</Text>
            <Text style={styles.emptySub}>{t('loadFailedMessage', 'Check your connection and retry. We will not treat a loading failure as an empty list.')}</Text>
            <TouchableOpacity style={styles.unblockBtn} onPress={() => setRetryCount(count => count + 1)} accessibilityRole="button">
              <Text style={styles.unblockText}>{t('retry', 'Retry')}</Text>
            </TouchableOpacity>
          </View>
        ) : blockedUsers.length > 0 ? (
            <View style={styles.listContainer}>
                {blockedUsers.map((user, index) => (
                    <View key={user.id} style={[styles.userCard, index > 0 && styles.userCardBorder]}>
                        <View style={styles.userInfo}>
                            <View style={styles.avatar}>
                                <Text style={styles.avatarText}>{user.name.charAt(0)}</Text>
                            </View>
                            <View>
                                <Text style={styles.userName}>{user.name}</Text>
                                <Text style={styles.blockDate}>{user.date}</Text>
                            </View>
                        </View>
                        <TouchableOpacity 
                            style={[styles.unblockBtn, unblockingId === user.id && { opacity: 0.6 }]}
                            activeOpacity={0.7}
                            onPress={() => handleUnblock(user)} disabled={unblockingId !== null} accessibilityRole="button" accessibilityLabel={t('a11yUnblock', 'Unblock')}
                        >
                            <Text style={styles.unblockText}>{unblockingId === user.id ? t('unblocking', 'Unblocking…') : t('unblock', 'Unblock')}</Text>
                        </TouchableOpacity>
                    </View>
                ))}
            </View>
        ) : (
            <View style={styles.emptyState}>
                <View style={styles.emptyIconWrap}>
                    <Icon name="shield-check" size={48} color={_tc.success} />
                </View>
                <Text style={styles.emptyTitle}>{t('emptyTitle', 'No Blocked Users')}</Text>
                <Text style={styles.emptySub}>{t('youHaventBlockedAnyoneYet', 'You haven\'t blocked anyone yet. When you block a user, they will appear here.')}</Text>
            </View>
        )}

      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          scrollContent: { padding: 16, paddingBottom: 40 },
          
          infoBox: { flexDirection: 'row', backgroundColor: _tc.subtleTint, padding: 16, borderRadius: 12, marginBottom: 24, gap: 12 },
          infoText: { flex: 1, fontSize: 13, color: _tc.textSecondary, lineHeight: 20 },

          listContainer: { backgroundColor: _tc.surface, borderRadius: 16, borderWidth: 1, borderColor: _tc.border, overflow: 'hidden' },
          userCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
          userCardBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: _tc.border },
          userInfo: { flexDirection: 'row', alignItems: 'center', flex: 1, paddingRight: 16 },
          avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(212,175,55,0.1)', justifyContent: 'center', alignItems: 'center', marginRight: 14 },
          avatarText: { fontSize: 18, fontWeight: 'bold', color: _tc.primary },
          userName: { fontSize: 16, fontWeight: '600', color: _tc.textPrimary, marginBottom: 4 },
          blockDate: { fontSize: 12, color: _tc.textSecondary },

          unblockBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: _tc.subtleTint },
          unblockText: { fontSize: 13, fontWeight: 'bold', color: _tc.textPrimary },

          emptyState: { alignItems: 'center', justifyContent: 'center', marginTop: 60, paddingHorizontal: 20 },
          emptyIconWrap: { width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(16, 185, 129, 0.08)', justifyContent: 'center', alignItems: 'center', marginBottom: 24, borderWidth: 1, borderColor: 'rgba(16, 185, 129, 0.2)' },
          emptyTitle: { fontSize: 20, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 12 },
          emptySub: { fontSize: 14, color: _tc.textSecondary, textAlign: 'center', lineHeight: 22 }
        });
