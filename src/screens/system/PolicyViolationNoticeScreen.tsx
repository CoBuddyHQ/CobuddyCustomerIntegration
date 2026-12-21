import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAccountStatusStore } from '../../store/slices/accountStatusStore';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const PolicyViolationNoticeScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('system.policyViolation');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const policyViolation = useAccountStatusStore((s) => s.policyViolation);
  const appealEligible = useAccountStatusStore((s) => s.appealEligible);
  const refreshStatus = useAccountStatusStore((s) => s.refreshStatus);
  const acknowledgeViolation = useAccountStatusStore((s) => s.acknowledgeViolation);
  const [ackSubmitting, setAckSubmitting] = useState(false);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const handleAcknowledge = async () => {
    if (!policyViolation?.id || ackSubmitting) {
      smartGoBack();
      return;
    }
    setAckSubmitting(true);
    try {
      await acknowledgeViolation(policyViolation.id);
    } finally {
      setAckSubmitting(false);
    }
    smartGoBack();
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <Icon name="alert-circle-outline" size={32} color={_tc.warning} />
        <Text style={styles.headerTitle}>{t('title', 'Policy Violation Notice')}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!policyViolation ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No Active Policy Violation Notices</Text>
            <Text style={styles.cardMessage}>
              Your account currently has no assigned policy violation notice to review.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.dateText}>
              {`Issued on: ${new Date(policyViolation.issuedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`}
            </Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>{`Violation Category: ${policyViolation.category}`}</Text>
              <Text style={styles.cardMessage}>{policyViolation.description}</Text>
            </View>

            <Text style={styles.sectionTitle}>{t('nextSteps', 'NEXT STEPS')}</Text>
            <Text style={styles.paragraph}>
              {policyViolation.nextAction ||
                t('thisIsAFormalWarning', 'Please review our Community Guidelines. Repeated violations may result in account suspension.')}
            </Text>
          </>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.primaryButton}
          disabled={ackSubmitting}
          onPress={() => void handleAcknowledge()}
          accessibilityRole="button"
          accessibilityLabel={t('a11yIUnderstand', 'Acknowledge & Continue')}
        >
          {ackSubmitting ? (
            <ActivityIndicator color={_tc.background} />
          ) : (
            <Text style={styles.primaryButtonText}>
              {policyViolation && !policyViolation.acknowledged ? 'Acknowledge & Continue' : t('understandBtn', 'Close')}
            </Text>
          )}
        </TouchableOpacity>

        {policyViolation && appealEligible ? (
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => navigation.navigate('AccountReactivationRequestScreen')}
            accessibilityRole="button"
            accessibilityLabel={t('a11ySubmitAppeal', 'Submit Appeal')}
          >
            <Text style={styles.secondaryButtonText}>{t('appealBtn', 'Submit Appeal')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: {
            flex: 1,
            backgroundColor: _tc.background,
          },
          header: {
            padding: 24,
            paddingTop: 40,
            alignItems: 'center',
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          headerTitle: {
            fontSize: 22,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginTop: 12,
          },
          scrollContent: {
            padding: 24,
          },
          dateText: {
            fontSize: 14,
            color: _tc.textSecondary,
            marginBottom: 16,
          },
          card: {
            backgroundColor: 'rgba(245, 158, 11, 0.1)', // Warning tint
            padding: 16,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: 'rgba(245, 158, 11, 0.3)',
            marginBottom: 24,
          },
          cardTitle: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.warning,
            marginBottom: 8,
          },
          cardMessage: {
            fontSize: 15,
            color: _tc.textPrimary,
            lineHeight: 22,
          },
          sectionTitle: {
            fontSize: 12,
            fontWeight: 'bold',
            color: _tc.textSecondary,
            letterSpacing: 1,
            marginBottom: 16,
            marginTop: 8,
          },
          list: {
            gap: 12,
            marginBottom: 24,
          },
          listItem: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 12,
          },
          listText: {
            flex: 1,
            fontSize: 15,
            color: _tc.textPrimary,
            lineHeight: 22,
          },
          paragraph: {
            fontSize: 15,
            color: _tc.textPrimary,
            lineHeight: 22,
            marginBottom: 24,
          },
          footer: {
            padding: 24,
            gap: 16,
            borderTopWidth: 1,
            borderTopColor: _tc.border,
          },
          primaryButton: {
            backgroundColor: _tc.primary,
            height: 56,
            borderRadius: 28,
            justifyContent: 'center',
            alignItems: 'center',
          },
          primaryButtonText: {
            color: _tc.background,
            fontSize: 16,
            fontWeight: 'bold',
          },
          secondaryButton: {
            height: 56,
            borderRadius: 28,
            justifyContent: 'center',
            alignItems: 'center',
            borderWidth: 1,
            borderColor: _tc.border,
          },
          secondaryButtonText: {
            color: _tc.textPrimary,
            fontSize: 16,
            fontWeight: '600',
          },
        });
