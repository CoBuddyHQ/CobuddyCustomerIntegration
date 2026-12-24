import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, StatusBar, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { supportApi } from '../../services/api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const HelpCenterScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('support.helpCenter');

  const CATEGORIES = [
  { id: '1', title: t('help.bookings', 'Bookings & Meetups'), icon: 'calendar-check-outline' },
  { id: '2', title: t('help.payments', 'Payments & Refunds'), icon: 'credit-card-outline' },
  { id: '3', title: t('help.trustSafety', 'Trust & Safety'), icon: 'shield-check-outline' },
  { id: '4', title: t('help.account', 'Account Settings'), icon: 'account-cog-outline' }
];

  const FAQS = [
  // Bookings & Meetups
  { id: 'f1', categoryId: '1', question: t('faq.f1.q', 'How do I cancel a booking?'), answer: t('faq.f1.a', 'Open Booking Details to cancel. For eligible paid bookings, you can choose a refund to your original payment method (default) or optional booking-only CoBuddy Credits.') },
  { id: 'f2', categoryId: '1', question: t('faq.f2.q', "What if a companion doesn't show up?"), answer: t('faq.f2.a', "Submit an incident report from Safety Hub or raise a dispute on the booking so our team can investigate and process any eligible refund.") },
  { id: 'f3', categoryId: '1', question: t('faq.f3.q', 'Can I reschedule my meetup?'), answer: t('faq.f3.a', 'Yes, pending booking requests can be modified or responded to when a companion proposes a new time.') },
  { id: 'f4', categoryId: '1', question: t('faq.f4.q', 'Are there extra charges for overtime?'), answer: t('faq.f4.a', 'You can extend an active session from the Live Session screen in 30, 60, or 90-minute increments at your booking hourly rate.') },

  // Payments & Refunds
  { id: 'f5', categoryId: '2', question: t('faq.f5.q', 'How is my payment secured?'), answer: t('faq.f5.a', 'Once your companion accepts a request, payment is held in CoBuddy escrow protection and released after session completion.') },
  { id: 'f6', categoryId: '2', question: t('faq.f6.q', 'When will I get my refund?'), answer: t('faq.f6.a', 'Refunds to your original UPI, card, or bank take 5–7 business days via Razorpay. Optional booking-only CoBuddy Credits are instant (demo-only until live approval) and cannot be withdrawn.') },
  { id: 'f7', categoryId: '2', question: t('faq.f7.q', 'What payment methods do you accept?'), answer: t('faq.f7.a', 'You can save UPI IDs and debit/credit cards in Wallet > Payment Methods and top up or pay securely.') },

  // Trust & Safety
  { id: 'f8', categoryId: '3', question: t('faq.f8.q', 'How does the SOS feature work?'), answer: t('faq.f8.a', 'SOS records an event with the Customer Backend. This app build does not notify trusted contacts, share live location, or dispatch emergency services. Contact local authorities if you are in immediate danger.') },
  { id: 'f9', categoryId: '3', question: t('faq.f9.q', 'Are the companions identity-verified?'), answer: t('faq.f9.a', 'A profile may show a verification state reported by the service. Do not treat a badge as a guarantee; meet in public and use your judgment.') },
  { id: 'f10', categoryId: '3', question: t('faq.f10.q', 'Can I hide my profile?'), answer: t('faq.f10.a', 'Yes, go to Safety Settings and enable "Incognito Mode". Your profile will only be visible to people you message.') },

  // Account Settings
  { id: 'f11', categoryId: '4', question: t('faq.f11.q', 'How do I change my phone number?'), answer: t('faq.f11.a', 'Go to Profile > Settings Hub > Account Settings to update your registered phone number.') },
  { id: 'f12', categoryId: '4', question: t('faq.f12.q', 'How do I delete my account?'), answer: t('faq.f12.a', 'You can delete your account from Profile > Settings Hub > Account Settings > Delete Account. Please note this action is permanent.') },
];

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [expandedFaq, setExpandedFaq] = useState<string | null>(null);
  const [apiFaqs, setApiFaqs] = useState<any[]>([]);

  useEffect(() => {
    let isMounted = true;
    supportApi.getFaqs().then(faqs => {
      if (isMounted && faqs && faqs.length > 0) {
        setApiFaqs(faqs);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, []);

  const activeFaqList = apiFaqs.length > 0
    ? apiFaqs.map(f => ({
        id: f.id,
        categoryId: (f as any).categoryId || f.category || '1',
        question: f.question,
        answer: f.answer,
      }))
    : FAQS;

  // Dynamic filtering based on search text and selected category
  const filteredFaqs = activeFaqList.filter(faq => {
    const matchesSearch = faq.question.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          faq.answer.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory ? faq.categoryId === selectedCategory : true;
    return matchesSearch && matchesCategory;
  });

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Help Center')}</Text>
        <View style={styles.backBtn} />
      </View>

      <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            
            {/* Search Banner */}
            <View style={styles.searchSection}>
                <Text style={styles.greeting}>{t('greeting', 'Hi there, how can we help?')}</Text>
                <View style={styles.searchBox}>
                    <Icon name="magnify" size={22} color={_tc.textSecondary} />
                    <TextInput 
                        style={styles.searchInput}
                        placeholder={t('placeholder.SearchForHelpFA', 'Search for help, FAQs...')}
                        placeholderTextColor={_tc.textSecondary}
                        value={searchQuery}
                        onChangeText={(text) => {
                            setSearchQuery(text);
                            if (expandedFaq) setExpandedFaq(null);
                        }}
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery('')} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                            <Icon name="close-circle" size={20} color={_tc.textSecondary} />
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            {/* Categories Grid */}
            <Text style={styles.sectionTitle}>{t('browseTopics', 'BROWSE TOPICS')}</Text>
            <View style={styles.grid}>
                {CATEGORIES.map(cat => {
                    const isSelected = selectedCategory === cat.id;
                    return (
                        <TouchableOpacity 
                            key={cat.id} 
                            style={[styles.gridItem, isSelected && styles.gridItemActive]} 
                            activeOpacity={0.7}
                            onPress={() => {
                                setSelectedCategory(isSelected ? null : cat.id);
                                setExpandedFaq(null);
                            }} accessibilityRole="button" accessibilityLabel={cat.title}
                        >
                            <View style={[styles.iconCircle, isSelected && styles.iconCircleActive]}>
                                <Icon name={cat.icon} size={24} color={isSelected ? _tc.background : _tc.primary} />
                            </View>
                            <Text style={[styles.gridTitle, isSelected && styles.gridTitleActive]}>{cat.title}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* FAQs */}
            <Text style={[styles.sectionTitle, {marginTop: 24}]}>
                {searchQuery ? t('help.searchResults', 'SEARCH RESULTS') : (selectedCategory ? t('help.categoryFaqs', 'CATEGORY FAQS') : t('help.frequentlyAsked', 'FREQUENTLY ASKED QUESTIONS'))}
            </Text>
            
            <View style={styles.faqCard}>
                {filteredFaqs.length === 0 ? (
                    <View style={styles.emptyState}>
                        <Icon name="file-question-outline" size={32} color={_tc.textSecondary} />
                        <Text style={styles.emptyStateText}>{t('noFaqs', 'No FAQs found for this topic.')}</Text>
                    </View>
                ) : (
                    filteredFaqs.map((faq, index) => {
                        const isExpanded = expandedFaq === faq.id;
                        return (
                            <View key={faq.id}>
                                <TouchableOpacity 
                                    style={[styles.faqRow, index !== 0 && styles.borderTop]} 
                                    activeOpacity={0.7}
                                    onPress={() => setExpandedFaq(isExpanded ? null : faq.id)} accessibilityRole="button" accessibilityLabel={faq.question}
                                >
                                    <Text style={[styles.faqQuestion, isExpanded && {color: _tc.primary}]}>{faq.question}</Text>
                                    <Icon name={isExpanded ? 'chevron-up' : 'chevron-down'} size={20} color={isExpanded ? _tc.primary : _tc.textSecondary} />
                                </TouchableOpacity>
                                {isExpanded && (
                                    <View style={styles.faqAnswerBox}>
                                        <Text style={styles.faqAnswer}>{faq.answer}</Text>
                                    </View>
                                )}
                            </View>
                        )
                    })
                )}
            </View>

            {/* Contact Support */}
            <View style={styles.contactCard}>
                <View style={styles.contactMeta}>
                    <Text style={styles.contactTitle}>{t('stillNeedHelp', 'Still need help?')}</Text>
                    <Text style={styles.contactSub}>{t('contactSub', 'Create a support ticket in the app. Response timing is not guaranteed.')}</Text>
                </View>
                <TouchableOpacity 
                    style={styles.chatBtn}
                    activeOpacity={0.8}
                    onPress={() => { const nav = navigation as unknown as { navigate: (route: string, params?: unknown) => void }; nav.navigate('MainTabNavigator', { screen: 'ChatTab', params: { screen: 'ConciergeChatScreen', initial: false } }); }} accessibilityRole="button" accessibilityLabel={t('a11yChatNow', 'Chat Now')}
                >
                    <Icon name="message-text-outline" size={20} color={_tc.background} />
                    <Text style={styles.chatBtnText}>{t('chatNow', 'Chat Now')}</Text>
                </TouchableOpacity>
            </View>

        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          scrollContent: { padding: 16, paddingBottom: 40 },
          
          searchSection: { marginBottom: 32, marginTop: 10 },
          greeting: { fontSize: 24, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 16 },
          searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.surface, borderRadius: 12, paddingHorizontal: 16, height: 50, borderWidth: 1, borderColor: _tc.border },
          searchInput: { flex: 1, marginLeft: 10, color: _tc.textPrimary, fontSize: 15 },
          
          sectionTitle: { fontSize: 11, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1, marginBottom: 12, marginLeft: 4 },
          
          grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
          gridItem: { width: '48%', backgroundColor: _tc.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: _tc.border, alignItems: 'center', justifyContent: 'center' },
          gridItemActive: { backgroundColor: 'rgba(212, 175, 55, 0.1)', borderColor: _tc.primary },
          iconCircle: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
          iconCircleActive: { backgroundColor: _tc.primary },
          gridTitle: { fontSize: 13, fontWeight: '600', color: _tc.textPrimary, textAlign: 'center' },
          gridTitleActive: { color: _tc.primary },

          faqCard: { backgroundColor: _tc.surface, borderRadius: 16, borderWidth: 1, borderColor: _tc.border, overflow: 'hidden', minHeight: 100 },
          faqRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
          borderTop: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: _tc.border },
          faqQuestion: { flex: 1, fontSize: 14, fontWeight: '500', color: _tc.textPrimary, paddingRight: 16 },
          faqAnswerBox: { paddingHorizontal: 16, paddingBottom: 16, backgroundColor: _tc.subtleTint },
          faqAnswer: { fontSize: 13, color: _tc.textSecondary, lineHeight: 20 },
          
          emptyState: { padding: 32, alignItems: 'center', justifyContent: 'center' },
          emptyStateText: { fontSize: 14, color: _tc.textSecondary, marginTop: 12, textAlign: 'center' },

          contactCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(212, 175, 55, 0.08)', borderRadius: 16, padding: 20, marginTop: 32, borderWidth: 1, borderColor: 'rgba(212, 175, 55, 0.2)' },
          contactMeta: { flex: 1, marginRight: 12 },
          contactTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 4 },
          contactSub: { fontSize: 13, color: _tc.textSecondary, lineHeight: 18 },
          chatBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.primary, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 20, gap: 6 },
          chatBtnText: { fontSize: 14, fontWeight: 'bold', color: _tc.background }
        });
