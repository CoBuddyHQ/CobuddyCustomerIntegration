import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { customerCallManager, type CustomerActiveCallState } from '../../services/call/customerCallManager';
import { RootStackParamList } from '../../types/navigation';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

function getRTCView(): any | null {
  try {
    return require('react-native-webrtc')?.RTCView || null;
  } catch {
    return null;
  }
}

export const VoiceCallScreen = () => {
  const { colors: _tc, isDark: _isDark } = useThemeColors();
  const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('chat.voiceCall');
  const navigation = useNavigation<any>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'VoiceCallScreen'>>();
  const params: any = route.params || {};
  const companionName = params.companionName || 'Companion';
  const companionId = params.companionId;
  const bookingId = params.bookingId;
  const conversationId = params.conversationId;
  const isIncoming = Boolean(params.isIncoming);
  const initialCallType: 'audio' | 'video' = params.callType === 'video' ? 'video' : 'audio';

  const [callState, setCallState] = useState<CustomerActiveCallState>(() => customerCallManager.getState());
  const [callDuration, setCallDuration] = useState(0);
  const closedRef = useRef(false);
  const endingRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sawActiveInMountRef = useRef(isIncoming && customerCallManager.getState().status !== 'ended');
  const RTCViewComp = getRTCView();

  useEffect(() => {
    const unsub = customerCallManager.subscribe((next) => {
      setCallState(next);
      if (next.status !== 'ended' && next.status !== 'idle') {
        sawActiveInMountRef.current = true;
      }
      if (next.status === 'ended' && sawActiveInMountRef.current && !closedRef.current) {
        closedRef.current = true;
        closeTimerRef.current = setTimeout(() => {
          if (navigation.canGoBack()) navigation.goBack();
          else smartGoBack();
        }, 650);
      }
    });
    const current = customerCallManager.getState();
    const alreadyInThisCall = Boolean(
      current.callId && ['ringing_out', 'connecting', 'connected'].includes(current.status),
    );
    if (!isIncoming && !alreadyInThisCall) {
      void customerCallManager.startOutgoingCall({
        companionName,
        companionId,
        bookingId,
        conversationId,
        callType: initialCallType,
      });
    }
    return () => {
      unsub();
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (callState.status !== 'connected' || !callState.startedAtMs) return;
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
    if (endingRef.current) return;
    endingRef.current = true;
    closedRef.current = true;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    void customerCallManager.endCall('Call ended');
    if (navigation.canGoBack()) navigation.goBack();
    else smartGoBack();
  };

  const isVideoActive = Boolean(
    RTCViewComp && callState.remoteStreamURL && callState.isRemoteCameraEnabled,
  );
  const showLocalPip = Boolean(
    RTCViewComp && callState.localStreamURL && callState.isCameraEnabled,
  );
  const isMuted = callState.isMuted;
  const isSpeaker = callState.isSpeaker;
  const statusLabel =
    callState.status === 'connected'
      ? callState.iceState === 'disconnected'
        ? 'Reconnecting...'
        : formatDuration(callDuration)
      : callState.status === 'ringing_out'
        ? callState.isPeerRinging
          ? 'Ringing...'
          : 'Calling companion...'
        : callState.status === 'connecting'
          ? 'Connecting...'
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
    <SafeAreaView style={[styles.root, isVideoActive && { backgroundColor: '#000' }]}>
      <StatusBar
        barStyle={isVideoActive || _isDark ? 'light-content' : 'dark-content'}
        backgroundColor={isVideoActive ? '#000' : _tc.background}
      />

      {isVideoActive ? (
        <RTCViewComp
          streamURL={callState.remoteStreamURL}
          objectFit="cover"
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      {showLocalPip ? (
        <View style={styles.localPipWrap}>
          <RTCViewComp
            streamURL={callState.localStreamURL}
            objectFit="cover"
            mirror={callState.isFrontCamera}
            zOrder={1}
            style={styles.localPipVideo}
          />
          <TouchableOpacity
            style={styles.flipBtn}
            onPress={() => customerCallManager.switchCamera()}
            accessibilityLabel="Switch camera"
          >
            <Icon name="camera-flip" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.topSection}>
        <View style={[styles.secureBadge, isVideoActive && { backgroundColor: 'rgba(0,0,0,0.45)' }]}>
          <Icon name="shield-lock" size={12} color={_tc.success} />
          <Text style={[styles.secureText, isVideoActive && { color: '#FFFFFF' }]}>
            {callState.callType === 'video' ? 'Secured Video Call' : callState.hasAudioStream ? 'Secured Voice Call' : t('secureText', 'Encrypted Call')}
          </Text>
        </View>
        <Text style={[styles.callerName, isVideoActive && { color: '#FFFFFF' }]}>{companionName}</Text>
        <Text style={[styles.durationText, isVideoActive && { color: 'rgba(255,255,255,0.85)' }]}>{statusLabel}</Text>
      </View>

      {!isVideoActive ? (
        <View style={styles.middleSection}>
          <View style={styles.avatarContainer}>
            <Text style={styles.avatarInitials}>{companionName.charAt(0).toUpperCase()}</Text>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1 }} />
      )}

      <View style={styles.bottomSection}>
        <View style={styles.controlsGrid}>
          <TouchableOpacity
            style={[styles.controlBtn, isMuted && styles.controlBtnActive]}
            onPress={() => customerCallManager.toggleMute()}
            accessibilityRole="button"
            accessibilityLabel={t('a11yMute', 'Mute')}
          >
            <Icon name={isMuted ? 'microphone-off' : 'microphone'} size={24} color={isMuted ? _tc.background : _tc.textPrimary} />
            <Text style={[styles.controlLabel, isMuted && { color: _tc.background }]}>{t('controlMute', 'Mute')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.controlBtn, callState.isCameraEnabled && styles.controlBtnActive]}
            onPress={() => void customerCallManager.toggleCamera()}
            accessibilityRole="button"
            accessibilityLabel="Toggle camera"
          >
            <Icon
              name={callState.isCameraEnabled ? 'video' : 'video-off'}
              size={24}
              color={callState.isCameraEnabled ? _tc.background : _tc.textPrimary}
            />
            <Text style={[styles.controlLabel, callState.isCameraEnabled && { color: _tc.background }]}>
              {callState.isCameraEnabled ? 'Video On' : 'Video'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.controlBtn}
            onPress={handleOpenChat}
            accessibilityRole="button"
            accessibilityLabel={t('a11yChatInstead', 'Switch to chat')}
          >
            <Icon name="chat-outline" size={24} color={_tc.textPrimary} />
            <Text style={styles.controlLabel}>{t('controlChat', 'Chat')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.controlBtn, isSpeaker && styles.controlBtnActive]}
            onPress={() => customerCallManager.toggleSpeaker()}
            accessibilityRole="button"
            accessibilityLabel={t('a11ySpeaker', 'Speaker')}
          >
            <Icon name={isSpeaker ? 'volume-high' : 'phone-in-talk'} size={24} color={isSpeaker ? _tc.background : _tc.textPrimary} />
            <Text style={[styles.controlLabel, isSpeaker && { color: _tc.background }]}>
              {isSpeaker ? 'Speaker' : 'Earpiece'}
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.endCallBtn} onPress={handleEndCall} accessibilityRole="button" accessibilityLabel={t('a11yPhoneHangup', 'Phone Hangup')}>
          <Icon name="phone-hangup" size={32} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <Modal visible={callState.pendingVideoUpgradeFromPeer} transparent animationType="fade">
        <View style={styles.upgradeOverlay}>
          <View style={styles.upgradeCard}>
            <Icon name="video" size={32} color={_tc.primary} />
            <Text style={styles.upgradeTitle}>Switch to Video Call?</Text>
            <Text style={styles.upgradeSub}>{companionName} invited you to turn on video.</Text>
            <View style={styles.upgradeActions}>
              <TouchableOpacity
                style={[styles.upgradeBtn, { backgroundColor: _tc.surface, borderWidth: 1, borderColor: _tc.border }]}
                onPress={() => void customerCallManager.respondVideoUpgrade(false)}
              >
                <Text style={{ color: _tc.textPrimary, fontWeight: '700' }}>Keep Audio</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.upgradeBtn, { backgroundColor: _tc.primary }]}
                onPress={() => void customerCallManager.respondVideoUpgrade(true)}
              >
                <Text style={{ color: _tc.onPrimary || '#111827', fontWeight: '700' }}>Turn On Video</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: _tc.background, justifyContent: 'space-between', paddingVertical: 24 },
    topSection: { alignItems: 'center', marginTop: 20, zIndex: 2 },
    secureBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.12)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, gap: 6, marginBottom: 16 },
    secureText: { fontSize: 11, color: _tc.success, fontWeight: 'bold' },
    callerName: { fontSize: 28, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 6 },
    durationText: { fontSize: 16, color: _tc.textSecondary, fontVariant: ['tabular-nums'] },
    middleSection: { alignItems: 'center', justifyContent: 'center', flex: 1 },
    avatarContainer: { width: 140, height: 140, borderRadius: 70, backgroundColor: _tc.surface, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: _tc.primary },
    avatarInitials: { fontSize: 56, fontWeight: 'bold', color: _tc.primary },
    localPipWrap: { position: 'absolute', top: 64, right: 16, width: 110, height: 152, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: _tc.primary, zIndex: 10, backgroundColor: '#111' },
    localPipVideo: { width: '100%', height: '100%' },
    flipBtn: { position: 'absolute', bottom: 6, right: 6, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
    bottomSection: { alignItems: 'center', paddingBottom: 24, width: '100%', zIndex: 2 },
    controlsGrid: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginBottom: 32, paddingHorizontal: 16 },
    controlBtn: { width: 68, height: 68, borderRadius: 34, backgroundColor: _tc.surface, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: _tc.border },
    controlBtnActive: { backgroundColor: _tc.textPrimary, borderColor: _tc.textPrimary },
    controlLabel: { fontSize: 10, color: _tc.textSecondary, marginTop: 3, fontWeight: '600' },
    endCallBtn: { width: 72, height: 72, borderRadius: 36, backgroundColor: _tc.error, justifyContent: 'center', alignItems: 'center', shadowColor: _tc.error, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 10, elevation: 8 },
    upgradeOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 },
    upgradeCard: { width: '100%', maxWidth: 340, backgroundColor: _tc.surface, borderRadius: 20, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: _tc.border },
    upgradeTitle: { fontSize: 18, fontWeight: '700', color: _tc.textPrimary, marginTop: 12 },
    upgradeSub: { fontSize: 13, color: _tc.textSecondary, textAlign: 'center', marginTop: 6, marginBottom: 20 },
    upgradeActions: { flexDirection: 'row', gap: 12, width: '100%' },
    upgradeBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  });
