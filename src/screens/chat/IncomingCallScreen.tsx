import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { customerCallManager } from '../../services/call/customerCallManager';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const IncomingCallScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('chat.incomingCall');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'IncomingCallScreen'>>();
  const callerName = route.params?.callerName || 'Companion';
  const callId = route.params?.callId;
  const callType = (route.params as any)?.callType === 'video' ? 'video' : 'audio';
  const bookingId = route.params?.bookingId;
  const conversationId = route.params?.conversationId;
  const handledRef = useRef(false);
  const [isAccepting, setIsAccepting] = useState(false);

  // Pulse animation for the caller avatar
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.2, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  useEffect(() => {
    const activeState = customerCallManager.getState();
    const hasValidCall = Boolean(callId || (activeState.callId && activeState.status === 'ringing_in'));
    if (!hasValidCall && !handledRef.current) {
      handledRef.current = true;
      smartGoBack();
      return;
    }
    const unsub = customerCallManager.subscribe((callState) => {
      if (callState.status === 'ended' && !handledRef.current) {
        handledRef.current = true;
        smartGoBack();
      }
    });
    return unsub;
  }, [callId, smartGoBack]);

  const handleAccept = async () => {
    if (handledRef.current || isAccepting) return;
    handledRef.current = true;
    setIsAccepting(true);
    try {
      await customerCallManager.acceptIncomingCall();
      const post = customerCallManager.getState();
      if (post.status === 'connecting' || post.status === 'connected') {
        navigation.replace('VoiceCallScreen', {
          companionName: callerName,
          bookingId,
          conversationId,
          callId: post.callId || callId,
          callType: post.callType || callType,
          isIncoming: true,
        } as any);
      } else {
        smartGoBack();
      }
    } catch {
      smartGoBack();
    } finally {
      setIsAccepting(false);
    }
  };

  const handleDecline = () => {
    if (handledRef.current || isAccepting) return;
    handledRef.current = true;
    void customerCallManager.declineIncomingCall();
    smartGoBack();
  };

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      <View style={styles.topSection}>
        <Text style={styles.incomingText}>{callType === 'video' ? 'KoBuddy Video Call' : t('incomingText', 'KoBuddy Voice Call')}</Text>
        <Text style={styles.callerName}>{callerName}</Text>
        <Text style={styles.statusText}>{t('statusText', 'Ringing...')}</Text>
      </View>

      <View style={styles.middleSection}>
        <Animated.View style={[styles.avatarPulse, { transform: [{ scale: pulseAnim }] }]} />
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarInitials}>{callerName.charAt(0)}</Text>
        </View>
      </View>

      <View style={styles.bottomSection}>
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.declineBtn} disabled={isAccepting} onPress={handleDecline} accessibilityRole="button" accessibilityLabel={t('a11yPhoneHangup', 'Phone Hangup')}>
            <Icon name="phone-hangup" size={32} color={_tc.background} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.acceptBtn} disabled={isAccepting} onPress={handleAccept} accessibilityRole="button" accessibilityLabel={t('a11yCall', 'Call')}>
            <Icon name="phone" size={32} color={_tc.background} />
          </TouchableOpacity>
        </View>
        <Text style={styles.secureNotice}>
          <Icon name="lock" size={12} color={_tc.textSecondary} /> {t('secureCallNotice', 'Calls are secured and masked by CoBuddy.')}
        </Text>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background, justifyContent: 'space-between', paddingVertical: 40 },
          
          topSection: { alignItems: 'center', marginTop: 60 },
          incomingText: { fontSize: 14, color: _tc.textSecondary, letterSpacing: 2, textTransform: 'uppercase', marginBottom: 12 },
          callerName: { fontSize: 32, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 8 },
          statusText: { fontSize: 16, color: _tc.primary },
          
          middleSection: { alignItems: 'center', justifyContent: 'center', flex: 1 },
          avatarPulse: { position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(212,175,55,0.2)' },
          avatarContainer: { width: 120, height: 120, borderRadius: 60, backgroundColor: _tc.surface, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: _tc.primary, zIndex: 10 },
          avatarInitials: { fontSize: 48, fontWeight: 'bold', color: _tc.primary },

          bottomSection: { alignItems: 'center', paddingBottom: 40 },
          actionRow: { flexDirection: 'row', justifyContent: 'space-around', width: '100%', paddingHorizontal: 40, marginBottom: 40 },
          
          declineBtn: { width: 72, height: 72, borderRadius: 36, backgroundColor: _tc.error, justifyContent: 'center', alignItems: 'center', shadowColor: _tc.error, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 10, elevation: 8 },
          acceptBtn: { width: 72, height: 72, borderRadius: 36, backgroundColor: _tc.success, justifyContent: 'center', alignItems: 'center', shadowColor: _tc.success, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 10, elevation: 8 },
          
          secureNotice: { fontSize: 12, color: _tc.textSecondary },
        });
