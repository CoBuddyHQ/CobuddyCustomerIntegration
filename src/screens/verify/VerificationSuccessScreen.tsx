import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const VerificationSuccessScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('verify.success');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const scaleAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 50,
        friction: 7,
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      })
    ]).start();
  }, [scaleAnim, opacityAnim]);

  const handleContinue = () => {
    // If KYC was opened from another flow (like Booking), return to it.
    const parent = navigation.getParent();
    if (parent && parent.canGoBack()) {
      parent.goBack();
    } else {
      navigation.reset({ index: 0, routes: [{ name: 'MainTabNavigator' }] });
    }
  };

  const isFromFlow = navigation.getParent()?.canGoBack();

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      <View style={styles.content}>
        <Animated.View style={[
          styles.iconContainer,
          { 
            transform: [{ scale: scaleAnim }],
            opacity: opacityAnim 
          }
        ]}>
          <View style={styles.glow} />
          <Icon name="check-decagram" size={90} color={_tc.success} />
        </Animated.View>

        <Animated.View style={{ opacity: opacityAnim, alignItems: 'center' }}>
          <Text style={styles.title}>{t('verified', 'You are Verified!')}</Text>
          <Text style={styles.subtitle}>{t('yourIdentityHasBeenSuccessfully', 'Your identity has been successfully verified. You now have full access to CoBuddy and can start booking companions immediately.')}</Text>

          <View style={styles.badgeRow}>
            <View style={styles.perkBadge}>
              <Icon name="star-circle" size={16} color={_tc.primary} />
              <Text style={styles.perkText}>{t('trustedProfile', 'Trusted Profile')}</Text>
            </View>
            <View style={styles.perkBadge}>
              <Icon name="shield-check" size={16} color={_tc.primary} />
              <Text style={styles.perkText}>{t('bookingAccess', 'Booking Access')}</Text>
            </View>
          </View>
        </Animated.View>
      </View>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={styles.btn}
          onPress={handleContinue}
          activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={isFromFlow ? t('actions.continue', 'Continue') : t('actions.startExploring', 'Start Exploring')}
        >
          <Text style={styles.btnText}>{isFromFlow ? t('actions.continue', 'Continue') : t('actions.startExploring', 'Start Exploring')}</Text>
          <Icon name={isFromFlow ? "check" : "arrow-right"} size={20} color={_tc.background} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: {
            flex: 1,
            backgroundColor: _tc.background,
          },
          content: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          },
          iconContainer: {
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 40,
            position: 'relative',
          },
          glow: {
            position: 'absolute',
            width: 140,
            height: 140,
            borderRadius: 70,
            backgroundColor: _tc.success,
            opacity: 0.15,
          },
          title: {
            fontSize: 32,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 16,
            textAlign: 'center',
          },
          subtitle: {
            fontSize: 15,
            color: _tc.textSecondary,
            textAlign: 'center',
            lineHeight: 24,
            marginBottom: 32,
            paddingHorizontal: 10,
          },
          badgeRow: {
            flexDirection: 'row',
            gap: 12,
            justifyContent: 'center',
          },
          perkBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: _tc.surface,
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderRadius: 100,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          perkText: {
            color: _tc.textPrimary,
            fontSize: 13,
            fontWeight: '600',
          },
          bottomBar: {
            padding: 24,
            paddingBottom: 40,
          },
          btn: {
            backgroundColor: _tc.primary,
            height: 56,
            borderRadius: 28,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
          },
          btnText: {
            color: _tc.background,
            fontSize: 17,
            fontWeight: 'bold',
            letterSpacing: 0.5,
          },
        });
