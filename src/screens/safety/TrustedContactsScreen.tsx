import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { theme } from '../../theme';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { AppBottomSheet } from '../../components/ui/AppBottomSheet';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { BottomActionBar } from '../../components/ui/BottomActionBar';
import { useAuthStore } from '../../store/slices/authStore';
import { useSafetyStore } from '../../store/slices/safetyStore';
import { selectCompleteOnboarding } from '../../store/selectors/authSelectors';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { validatePhone, validateName, normalizePhoneToE164 } from '../../utils/validation';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { safetyApi } from '../../services/api';
import { showApiError } from '../../utils/errorHandler';
import { FlowTracker } from '../../services/flowTracker';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const RELATIONSHIPS = ['Family', 'Friend', 'Partner', 'Other'];

export const TrustedContactsScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
    const sheet = useThemedStyles(_create_sheet);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'TrustedContactsScreen'>>();
  const { t } = useTranslation(['onboarding']);
  const completeOnboarding = useAuthStore(selectCompleteOnboarding);
  const isFromSettings = route.params?.fromSettings;
  const { trustedContacts, addTrustedContact, setTrustedContacts, removeTrustedContact } = useSafetyStore();
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRel, setNewRel] = useState('Friend');
  const [errorMsg, setErrorMsg] = useState('');
  const [isCompleting, setIsCompleting] = useState(false);

  React.useEffect(() => {
    FlowTracker.saveActiveScreen('TrustedContactsScreen');
  }, []);

  const handleCompleteOnboarding = async () => {
    if (isCompleting) return;
    setIsCompleting(true);
    try {
      await completeOnboarding();
    } catch (e: any) {
      showApiError(e, {
        title: 'Onboarding Completion Failed',
        onRetry: handleCompleteOnboarding,
      });
    } finally {
      setIsCompleting(false);
    }
  };
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [contactsLoadError, setContactsLoadError] = useState(false);

  const loadContacts = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const contacts = await safetyApi.getTrustedContacts();
      if (!Array.isArray(contacts)) throw new Error('Invalid trusted-contact response.');
      setTrustedContacts(contacts);
      setContactsLoadError(false);
    } catch {
      setTrustedContacts([]);
      setContactsLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [setTrustedContacts]);

  React.useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  const removeContact = async (id: string) => {
    try {
      await safetyApi.deleteTrustedContact(id);
      removeTrustedContact(id);
    } catch {
      Alert.alert('Could not remove contact', 'The server did not confirm the change. Your saved contact is still shown.');
    }
  };

  const handleAddSubmit = async () => {
    setErrorMsg('');
    if (!validateName(newName)) {
      setErrorMsg(t('contacts.error_name'));
      return;
    }
    if (!validatePhone(newPhone)) {
      setErrorMsg(t('contacts.error_phone'));
      return;
    }

    setIsSubmitting(true);
    try {
      const e164Phone = normalizePhoneToE164(newPhone) || newPhone.trim();
      const created = await safetyApi.addTrustedContact({
        name: newName.trim(),
        phone: e164Phone,
        relationship: newRel,
      });
      if (!created?.id) throw new Error('The server did not confirm the saved contact.');

      addTrustedContact({
        id: created.id,
        name: created.name || newName.trim(),
        phone: created.phone || e164Phone,
        relationship: created.relationship || newRel,
      });

      setShowAddSheet(false);
      setContactsLoadError(false);
      setNewName('');
      setNewPhone('');
      setNewRel('Friend');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to save contact.';
      setErrorMsg(Array.isArray(msg) ? msg[0] : msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const visibleContacts = isLoading || contactsLoadError ? [] : trustedContacts;
  const isValid = trustedContacts.length > 0 && !isLoading && !contactsLoadError;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        
        {isFromSettings ? (
          <View style={styles.settingsHeader}>
            <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('contacts.a11yGoBack', 'Go back')}>
              <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
            </TouchableOpacity>
            <Text style={styles.settingsHeaderTitle}>{t('contacts.headerTitle', 'Emergency Contacts')}</Text>
            <View style={styles.backBtn} />
          </View>
        ) : (
          <OnboardingHeader
            showBack={navigation.canGoBack()}
            onBack={() => smartGoBack()}
            centerLabel={t('contacts.header')}
            showProgress
            currentStep={5}
            totalSteps={5}
            rightNode={
              <TouchableOpacity
                onPress={handleCompleteOnboarding}
                disabled={isCompleting}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('contacts.a11ySkip', 'Skip emergency contacts')}>
                <Text style={styles.skipText}>{t('contacts.btn_skip')}</Text>
              </TouchableOpacity>
            }
          />
        )}

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Editorial header */}
          <View style={styles.editorialHeader}>
            <View style={styles.iconHeroWrap}>
              <View style={styles.iconGlowOuter} />
              <View style={styles.iconCircle}>
                <Icon name="shield-account-outline" size={36} color={_tc.primary} />
              </View>
            </View>
            <Text style={styles.title}>{t('contacts.title')}</Text>
            <Text style={styles.subtitle}>
              {t('contacts.subtitle')}
            </Text>
          </View>

          {/* Contacts List */}
          {isLoading ? <Text style={styles.subtitle}>Loading your saved contacts…</Text> : null}
          {contactsLoadError ? (
            <View style={styles.loadErrorCard}>
              <Text style={styles.subtitle}>Saved contacts could not be verified. Retry before managing the server list.</Text>
              <TouchableOpacity onPress={loadContacts} style={styles.retryButton} accessibilityRole="button" disabled={isLoading}>
                <Text style={styles.retryButtonText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {!isLoading && !contactsLoadError && visibleContacts.length === 0 ? (
            <Text style={styles.subtitle}>No saved contacts yet.</Text>
          ) : null}
          {visibleContacts.map((contact) => (
            <View key={contact.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderLeft}>
                  <View style={styles.cardAvatar}>
                    <Text style={styles.cardAvatarText}>{contact.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <View>
                    <Text style={styles.cardTitle}>{contact.name}</Text>
                    <Text style={styles.cardRel}>{contact.relationship}</Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => removeContact(contact.id)} style={styles.removeBtn} accessibilityRole="button" accessibilityLabel={t('contacts.a11yRemoveContact', 'Remove contact')}>
                  <Icon name="close" size={16} color={_tc.textSecondary} />
                </TouchableOpacity>
              </View>
              <View style={styles.cardBody}>
                <Icon name="phone-outline" size={16} color={_tc.textSecondary} />
                <Text style={styles.cardPhone}>{contact.maskedPhone || (contact.phone ? '******' + contact.phone.slice(-4) : '')}</Text>
              </View>
              <View style={styles.toggleRow}>
                <Text style={styles.toggleText}>
                  {t('contacts.locationSharingUnavailable', 'Location sharing with trusted contacts is not configured in this build.')}
                </Text>
              </View>
            </View>
          ))}
          
          {!isLoading && !contactsLoadError && trustedContacts.length < 3 && (
            <TouchableOpacity onPress={() => setShowAddSheet(true)} style={styles.addButton} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('contacts.a11yAddContact', 'Add new trusted contact')}>
              <Icon name="plus-circle-outline" size={20} color={_tc.primary} />
              <Text style={styles.addButtonText}>{t('contacts.btn_add')}</Text>
            </TouchableOpacity>
          )}

          <View style={styles.privacyRow}>
            <Icon name="lock-outline" size={14} color={_tc.textSecondary} />
            <Text style={styles.privacyText}>
              {t('contacts.privacy')}
            </Text>
          </View>
        </ScrollView>

        <BottomActionBar>
          <Button 
            title={isFromSettings ? t('contacts.saveContacts', 'Save Contacts') : t('contacts.btn_complete')} 
            disabled={!isValid || isCompleting}
            loading={isCompleting}
            onPress={() => isFromSettings ? smartGoBack() : handleCompleteOnboarding()} 
          />
        </BottomActionBar>

        {/* Add Contact Bottom Sheet */}
        <AppBottomSheet
          visible={showAddSheet}
          onClose={() => {
            setShowAddSheet(false);
            setNewName('');
            setNewPhone('');
            setNewRel('Friend');
            setErrorMsg('');
          }}
          title={t('contacts.sheet_title')}>
          <View style={sheet.content}>
            <View style={sheet.inputGroup}>
              <Input
                label={t('contacts.label_name')}
                placeholder={t('contacts.placeholder_name')}
                value={newName}
                onChangeText={(val) => { setNewName(val); if (errorMsg) setErrorMsg(''); }}
              />
            </View>
            <View style={sheet.inputGroup}>
              <Input
                label={t('contacts.label_phone')}
                placeholder={t('contacts.placeholder_phone')}
                keyboardType="phone-pad"
                value={newPhone}
                onChangeText={(val) => { setNewPhone(val); if (errorMsg) setErrorMsg(''); }}
              />
            </View>
            <Text style={sheet.inputLabel}>{t('contacts.label_rel')}</Text>
            <View style={sheet.relationshipRow}>
              {RELATIONSHIPS.map((rel) => (
                <TouchableOpacity
                  key={rel}
                  style={[sheet.relChip, newRel === rel && sheet.relChipActive]}
                  onPress={() => setNewRel(rel)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: newRel === rel }}
                  accessibilityLabel={t(`contacts.rel_${rel.toLowerCase()}`, rel)}>
                  <Text style={[sheet.relChipText, newRel === rel && sheet.relChipTextActive]}>{t(`contacts.rel_${rel.toLowerCase()}`, rel)}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ marginTop: 12 }}>
              {errorMsg ? (
                <Text
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  style={{ color: _tc.error, fontSize: 13, marginBottom: 12, textAlign: 'center' }}>
                  {errorMsg}
                </Text>
              ) : null}
              <Button title={t('contacts.btn_save')} onPress={handleAddSubmit} disabled={!newName.trim() || !newPhone.trim() || isSubmitting} loading={isSubmitting} />
            </View>
          </View>
        </AppBottomSheet>

      </SafeAreaView>
    </KeyboardAvoidingView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          flex: { flex: 1, backgroundColor: _tc.background },
          container: { flex: 1, backgroundColor: _tc.background },
          scrollContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
          skipText: { fontSize: 14, color: _tc.textSecondary, fontWeight: '500' },
          
          settingsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          settingsHeaderTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },

          editorialHeader: { alignItems: 'center', marginBottom: 28 },
          iconHeroWrap: { alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
          iconGlowOuter: {
            position: 'absolute',
            width: 100, height: 100, borderRadius: 50,
            backgroundColor: 'rgba(212,175,55,0.06)',
          },
          iconCircle: {
            width: 64, height: 64, borderRadius: 32,
            backgroundColor: 'rgba(212,175,55,0.15)',
            borderWidth: 1.5, borderColor: 'rgba(212,175,55,0.35)',
            alignItems: 'center', justifyContent: 'center',
          },
          title: {
            fontSize: 26, color: _tc.textPrimary,
            textAlign: 'center', letterSpacing: -0.5, marginBottom: 10, fontWeight: 'bold',
          },
          subtitle: {
            fontSize: 14, color: _tc.textSecondary,
            textAlign: 'center', lineHeight: 22,
          },

          card: {
            backgroundColor: _tc.surface,
            padding: 20,
            borderRadius: 20,
            marginBottom: 14,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
          cardHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
          cardAvatar: {
            width: 44, height: 44, borderRadius: 22,
            backgroundColor: 'rgba(212,175,55,0.1)',
            alignItems: 'center', justifyContent: 'center',
          },
          cardAvatarText: { fontSize: 18, color: _tc.primary, fontWeight: 'bold' },
          cardTitle: { fontSize: 16, color: _tc.textPrimary, fontWeight: '600', marginBottom: 2 },
          cardRel: { fontSize: 12, color: _tc.textSecondary, textTransform: 'uppercase', letterSpacing: 1 },
          removeBtn: { padding: 4 },
          cardBody: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 56, marginBottom: 12 },
          cardPhone: { fontSize: 14, color: _tc.textSecondary },
          toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: _tc.border, paddingTop: 12, paddingLeft: 56 },
          toggleText: { fontSize: 12, color: _tc.textSecondary, flex: 1, marginRight: 12 },

          addButton: {
            flexDirection: 'row',
            paddingVertical: 16,
            justifyContent: 'center',
            alignItems: 'center',
            backgroundColor: _tc.subtleTint,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: 'rgba(212,175,55,0.3)',
            borderStyle: 'dashed',
            marginBottom: 24,
          },
          addButtonText: {
            color: _tc.primary,
            fontWeight: 'bold',
            fontSize: 14,
            marginLeft: 8,
          },
          privacyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
          privacyText: { fontSize: 12, color: _tc.textSecondary, textAlign: 'center' },
          loadErrorCard: {
            alignItems: 'center',
            gap: 12,
            padding: 16,
            marginBottom: 16,
            backgroundColor: _tc.surface,
            borderRadius: 16,
          },
          retryButton: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 18, backgroundColor: _tc.primary },
          retryButtonText: { color: _tc.background, fontWeight: '700' },
        });

const _create_sheet = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          content: { paddingBottom: 16 },
          inputGroup: { marginBottom: 20 },
          inputLabel: {
            color: _tc.textSecondary,
            fontSize: 12,
            fontWeight: '600',
            marginBottom: 10,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
          },
          relationshipRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 10,
          },
          relChip: {
            paddingVertical: 10,
            paddingHorizontal: 16,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: _tc.border,
            backgroundColor: _tc.surface,
          },
          relChipActive: {
            backgroundColor: 'rgba(212,175,55,0.1)',
            borderColor: _tc.primary,
          },
          relChipText: {
            color: _tc.textSecondary,
            fontSize: 13,
            fontWeight: '500',
          },
          relChipTextActive: {
            color: _tc.primary,
            fontWeight: 'bold',
          },
        });
