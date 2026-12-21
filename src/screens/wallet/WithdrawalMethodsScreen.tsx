import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { walletApi, WithdrawalMethod } from '../../services/api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const WithdrawalMethodsScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('wallet.withdrawalMethods');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'WithdrawalMethodsScreen'>>();
  const { smartGoBack } = useSmartNavigation();
  const [methods, setMethods] = useState<WithdrawalMethod[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const currentSelectionId = route.params?.currentId;

  const loadMethods = useCallback(async () => {
    setIsLoading(true);
    setLoadFailed(false);
    try {
      setMethods(await walletApi.getWithdrawalMethods());
    } catch {
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadMethods();
    }, [loadMethods]),
  );

  const removeMethod = (method: WithdrawalMethod) => {
    Alert.alert(
      t('alertTitleRemovePayoutMet', 'Remove Payout Method'),
      t('alertMsgRemoveConfirm', 'Are you sure you want to remove {{title}}?', { title: method.title }),
      [
        { text: t('cancelBtn', 'Cancel'), style: 'cancel' },
        {
          text: t('removeBtn', 'Remove'),
          style: 'destructive',
          onPress: async () => {
            try {
              if (method.type === 'bank') await walletApi.deleteBankAccount(method.id);
              else await walletApi.deletePaymentMethod(method.id);
              setMethods((current) => current.filter((entry) => entry.id !== method.id));
            } catch {
              Alert.alert('Could not remove method', 'The server did not confirm removal.');
            }
          },
        },
      ],
    );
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
        <Text style={styles.headerTitle}>{t('headerTitle', 'Withdrawal Methods')}</Text>
        <View style={styles.backButton} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.infoCard}>
          <Icon name="bank-transfer-out" size={22} color={_tc.primary} />
          <Text style={styles.infoText}>
            Select a verified bank account or UPI handle below for instant wallet withdrawals.
          </Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>VERIFIED WITHDRAWAL METHODS</Text>
          {isLoading ? (
            <ActivityIndicator color={_tc.primary} />
          ) : loadFailed ? (
            <TouchableOpacity onPress={() => void loadMethods()} accessibilityRole="button">
              <Text style={styles.emptyText}>Could not load methods. Tap to retry.</Text>
            </TouchableOpacity>
          ) : methods.length === 0 ? (
            <Text style={styles.emptyText}>No verified withdrawal methods are available.</Text>
          ) : (
            methods.map((method, index) => {
              const selected = currentSelectionId === method.id;
              return (
                <TouchableOpacity
                  key={method.id}
                  style={[styles.methodRow, index < methods.length - 1 && styles.rowBorder, selected && styles.selected]}
                  onPress={() => navigation.navigate('WithdrawMoneyScreen', {
                    selectedMethod: method as unknown as Record<string, unknown>,
                  })}
                  accessibilityRole="button"
                  accessibilityLabel={t('a11ySelectPayoutMethod', 'Select {{method}}', { method: method.title })}
                >
                  <Icon name={method.icon || (method.type === 'bank' ? 'bank' : 'cellphone-wireless')} size={22} color={_tc.primary} />
                  <View style={styles.methodInfo}>
                    <Text style={styles.methodTitle}>{method.title}</Text>
                    <Text style={styles.methodSub}>{method.sub}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => removeMethod(method)}
                    accessibilityRole="button"
                    accessibilityLabel={t('a11yDelete', 'Delete')}
                  >
                    <Icon name="trash-can-outline" size={20} color={_tc.textSecondary} />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            })
          )}
        </View>
        <TouchableOpacity
          style={styles.addRow}
          onPress={() => navigation.navigate('AddBankAccountScreen')}
          accessibilityRole="button"
          accessibilityLabel={t('a11yAddBankAccount', 'Add Bank Account')}
        >
          <Icon name="bank-plus" size={22} color={_tc.primary} />
          <Text style={styles.addText}>{t('addBank', 'Add Bank Account')}</Text>
          <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
        </TouchableOpacity>
      </ScrollView>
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
          content: { padding: 16, gap: 16 },
          infoCard: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 16,
            borderRadius: 16,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          infoText: { flex: 1, color: _tc.textSecondary, lineHeight: 20 },
          card: {
            padding: 18,
            borderRadius: 18,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
            gap: 12,
          },
          sectionTitle: { color: _tc.textSecondary, fontSize: 12, fontWeight: '700' },
          emptyText: { color: _tc.textSecondary, paddingVertical: 12 },
          methodRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
          rowBorder: { borderBottomWidth: 1, borderBottomColor: _tc.border },
          selected: { backgroundColor: _tc.subtleTint },
          methodInfo: { flex: 1 },
          methodTitle: { color: _tc.textPrimary, fontWeight: '600' },
          methodSub: { color: _tc.textSecondary, marginTop: 3 },
          addRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 16,
            borderRadius: 16,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          addText: { flex: 1, color: _tc.textPrimary, fontWeight: '600' },
        });
