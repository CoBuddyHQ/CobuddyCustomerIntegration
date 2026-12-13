import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { customerCallManager, type CustomerActiveCallState } from '../../services/call/customerCallManager';
import { RootStackParamList } from '../../types/navigation';

export const VoiceCallScreen = () => { 
  const { t } = useTranslation('chat.voiceCall');
  const navigation = useNavigation<any>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'VoiceCallScreen'>>();
  const companionName = route.params?.companionName || 'Companion';
  const companionId = route.params?.companionId;
  const bookingId = route.params?.bookingId;
  const conversationId = route.params?.conversationId;
  const isIncoming = Boolean(route.params?.isIncoming);

  const [callState, setCallState] = useState<CustomerActiveCallState>(() => customerCallManager.getState());
  const [callDuration, setCallDuration] = useState(0);
  const closedRef = useRef(false);

  useEffect(() => {
    const unsub = customerCallManager.subscribe((next) => {
      setCallState(next);
      if (next.status === 'ended' && !closedRef.current) {
        closedRef.current = true;
        setTimeout(() => smartGoBack(), 650);
      }
    });
    if (!isIncoming) {
      void customerCallManager.startOutgoingCall({
        companionName,
        companionId,
        bookingId,
        conversationId,
      });
    }
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (callState.status !== 'connected' || !callState.startedAtMs) {
      return;
    }
    const tick = () => {
      setCallDuration(Math.max(0, Math.floor((Date.now() - (callState.startedAtMs || Date.now())) / 1000)));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [callState.status, callState.startedAtMs]);

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleEndCall = () => {
    closedRef.current = true;
    void customerCallManager.endCall('Call ended');
    smartGoBack();
  };

  const isMuted = callState.isMuted;
  const isSpeaker = callState.isSpeaker;
  const statusLabel =
    callState.status === 'connected'
      ? callState.iceState === 'disconnected'
        ? 'Reconnecting audio...'
        : formatDuration(callDuration)
      : callState.status === 'ringing_out'
      ? callState.isPeerRinging
        ? 'Ringing...'
        : 'Calling companion...'
      : callState.status === 'connecting'
      ? 'Connecting audio...'
      : callState.status === 'ended'
      ? callState.endReason || 'Call ended'
      : 'Connecting...';

  const handleOpenChat = () => {
    navigation.navigate('MainTabNavigator', {
      screen: 'ChatTab',
      params: {
        screen: 'CompanionChatScreen',
        initial: false,
        params: {
          companionName,
          companionId: companionId || callState.companionId,
          bookingId: bookingId || callState.bookingId,
          conversationId: conversationId || callState.conversationId,
        },
      },
    });
  };

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#000" />
      
      <View style={styles.topSection}>
        <View style={styles.secureBadge}>
          <Icon name="shield-lock" size={12} color={theme.colors.success} />
          <Text style={styles.secureText}>
            {callState.hasAudioStream ? 'WebRTC Secured Voice' : t('secureText', 'End-to-End Encrypted')}
          </Text>
        </View>
        <Text style={styles.callerName}>{companionName}</Text>
        <Text style={styles.durationText}>{statusLabel}</Text>
      </View>

      <View style={styles.middleSection}>
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarInitials}>{companionName.charAt(0)}</Text>
        </View>
      </View>

      <View style={styles.bottomSection}>
        <View style={styles.controlsGrid}>
          
          <TouchableOpacity 
            style={[styles.controlBtn, isMuted && styles.controlBtnActive]} 
            onPress={() => customerCallManager.toggleMute()} accessibilityRole="button" accessibilityLabel={t('a11yMute', 'Mute')}
          >
            <Icon name={isMuted ? "microphone-off" : "microphone"} size={28} color={isMuted ? theme.colors.background : theme.colors.textPrimary} />
            <Text style={[styles.controlLabel, isMuted && { color: theme.colors.background }]}>{t('controlMute', 'Mute')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.controlBtn}
            onPress={handleOpenChat}
            accessibilityRole="button"
            accessibilityLabel={t('a11yChatInstead', 'Switch to chat')}
          >
            <Icon name="chat-outline" size={28} color={theme.colors.textPrimary} />
            <Text style={styles.controlLabel}>{t('controlChat', 'Chat')}</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.controlBtn, isSpeaker && styles.controlBtnActive]} 
            onPress={() => customerCallManager.toggleSpeaker()} accessibilityRole="button" accessibilityLabel={t('a11ySpeaker', 'Speaker')}
          >
            <Icon name={isSpeaker ? "volume-high" : "volume-medium"} size={28} color={isSpeaker ? theme.colors.background : theme.colors.textPrimary} />
            <Text style={[styles.controlLabel, isSpeaker && { color: theme.colors.background }]}>{t('controlSpeaker', 'Speaker')}</Text>
          </TouchableOpacity>

        </View>

        <TouchableOpacity style={styles.endCallBtn} onPress={handleEndCall} accessibilityRole="button" accessibilityLabel={t('a11yPhoneHangup', 'Phone Hangup')}>
          <Icon name="phone-hangup" size={32} color={theme.colors.background} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', justifyContent: 'space-between', paddingVertical: 40 },
  
  topSection: { alignItems: 'center', marginTop: 40 },
  secureBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.1)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, gap: 6, marginBottom: 24 },
  secureText: { fontSize: 11, color: theme.colors.success, fontWeight: 'bold' },
  callerName: { fontSize: 28, fontWeight: 'bold', color: theme.colors.textPrimary, marginBottom: 8 },
  durationText: { fontSize: 16, color: theme.colors.textSecondary, fontVariant: ['tabular-nums'] },
  
  middleSection: { alignItems: 'center', justifyContent: 'center', flex: 1 },
  avatarContainer: { width: 140, height: 140, borderRadius: 70, backgroundColor: theme.colors.surface, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border },
  avatarInitials: { fontSize: 56, fontWeight: 'bold', color: theme.colors.primary },

  bottomSection: { alignItems: 'center', paddingBottom: 40, width: '100%' },
  
  controlsGrid: { flexDirection: 'row', justifyContent: 'center', gap: 32, marginBottom: 60 },
  controlBtn: { width: 72, height: 72, borderRadius: 36, backgroundColor: theme.colors.surface, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border },
  controlBtnActive: { backgroundColor: theme.colors.textPrimary, borderColor: theme.colors.textPrimary },
  controlLabel: { fontSize: 10, color: theme.colors.textSecondary, marginTop: 4, fontWeight: '600' },
  
  endCallBtn: { width: 72, height: 72, borderRadius: 36, backgroundColor: theme.colors.error, justifyContent: 'center', alignItems: 'center', shadowColor: theme.colors.error, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 10, elevation: 8 },
});
