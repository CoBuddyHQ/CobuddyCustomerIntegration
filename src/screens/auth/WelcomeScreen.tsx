import React, { useRef, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  Animated,
  Dimensions,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { theme } from '../../theme';
import { Button } from '../../components/ui/Button';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const { height: SCREEN_H, width: SCREEN_W } = Dimensions.get('window');



export const WelcomeScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { t } = useTranslation(['onboarding']);

  const TRUST_PILLARS = [
  { icon: 'shield-check-outline', label: t('welcome.features.verified', 'Verified') },
  { icon: 'lock-outline', label: t('welcome.features.secure', 'Secure') },
  { icon: 'account-heart-outline', label: t('welcome.features.respectful', 'Respectful') },
];

  
  const heroOpacity = useRef(new Animated.Value(0)).current;
  const heroY = useRef(new Animated.Value(24)).current;
  const actionsOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.stagger(100, [
      Animated.parallel([
        Animated.timing(heroOpacity, { toValue: 1, duration: 550, useNativeDriver: true }),
        Animated.timing(heroY, { toValue: 0, duration: 550, useNativeDriver: true }),
      ]),
      Animated.timing(actionsOpacity, { toValue: 1, duration: 450, useNativeDriver: true }),
    ]).start();
  }, [heroOpacity, heroY, actionsOpacity]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      <View style={styles.bgGlow} />

      <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
        {/* Hero */}
        <Animated.View style={[styles.hero, { opacity: heroOpacity, transform: [{ translateY: heroY }] }]}>
          <View style={styles.heroImageBox}>
            <Image source={require('../../assets/images/welcome-hero.jpg')} style={styles.heroImage} resizeMode="cover" accessibilityLabel="KoBuddy verified social meetup illustration" />
            <View style={styles.heroOverlay} />
          </View>

          <Text style={styles.overline}>{t('welcome.overline')}</Text>
          <Text style={styles.heroTitle}>{t('welcome.title')}</Text>
          <Text style={styles.heroSubtitle}>
            {t('welcome.subtitle')}
          </Text>
        </Animated.View>

        {/* Trust pillars */}
        <Animated.View style={[styles.pillars, { opacity: actionsOpacity }]}>
          {TRUST_PILLARS.map(p => (
            <View key={p.label} style={styles.pillar}>
              <Icon name={p.icon} size={20} color={_tc.textSecondary} />
              <Text style={styles.pillarLabel}>{p.label}</Text>
            </View>
          ))}
        </Animated.View>

        {/* Actions */}
        <Animated.View style={[styles.actions, { opacity: actionsOpacity }]}>
          <Button
            title={t('welcome.get_started')}
            onPress={() => navigation.navigate('PhoneLoginScreen')}
            accessibilityLabel={t('welcome.get_started') as string}
          />
        </Animated.View>

        {/* Footer links */}
        <View style={styles.footer}>
          <Text style={styles.footerItem}>
            {t('welcome.disclaimer_part1')}
            <Text style={{ textDecorationLine: 'underline' }}>{t('welcome.terms')}</Text>
            {t('welcome.and')}
            <Text style={{ textDecorationLine: 'underline' }}>{t('welcome.privacy')}</Text>
          </Text>
        </View>
      </SafeAreaView>
    </View>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: { flex: 1, backgroundColor: _tc.background },
          bgGlow: {
            position: 'absolute',
            top: -60,
            right: -60,
            width: SCREEN_W * 0.8,
            height: SCREEN_W * 0.8,
            borderRadius: SCREEN_W * 0.4,
            backgroundColor: 'rgba(212,175,55,0.04)', // Gold glow
          },
          safe: { flex: 1, paddingHorizontal: 20 },

          hero: { flex: 1, justifyContent: 'flex-end', paddingBottom: 20 },
          heroImageBox: {
            height: SCREEN_H * 0.36,
            backgroundColor: '#0B0E17',
            borderRadius: 24,
            borderWidth: 1,
            borderColor: 'rgba(212,175,55,0.32)',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 24,
            overflow: 'hidden',
          },
          heroImage: { width: '100%', height: '100%' },
          heroGlyph: { opacity: 0.18 },
          heroOverlay: {
            position: 'absolute',
            bottom: 0, left: 0, right: 0,
            height: '18%',
            backgroundColor: 'rgba(11,14,23,0.28)',
          },
          overline: {
            fontSize: 10,
            letterSpacing: 3,
            color: _tc.primary,
            fontWeight: '600',
            marginBottom: 8,
          },
          heroTitle: {
            fontSize: 32,
            color: _tc.textPrimary,
            lineHeight: 40,
            letterSpacing: -0.5,
            marginBottom: 10,
            fontWeight: 'bold',
          },
          heroSubtitle: {
            fontSize: 14,
            color: _tc.textSecondary,
            lineHeight: 21,
          },

          pillars: {
            flexDirection: 'row',
            justifyContent: 'space-around',
            paddingVertical: 16,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: _tc.border,
            marginBottom: 20,
          },
          pillar: { alignItems: 'center', gap: 5 },
          pillarLabel: {
            fontSize: 10,
            letterSpacing: 1.5,
            color: _tc.textSecondary,
            fontWeight: '600',
            textTransform: 'uppercase',
          },

          actions: { gap: 10, marginBottom: 12 },

          footer: { flexDirection: 'row', justifyContent: 'center', paddingBottom: 16 },
          footerItem: { fontSize: 11, color: _tc.textSecondary },
          footerDot: { color: _tc.textSecondary },
        });
