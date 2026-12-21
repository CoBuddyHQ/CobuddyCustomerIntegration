import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { customerCallManager, type CustomerActiveCallState } from '../../services/call/customerCallManager';
import { customerNavRef } from '../../../App';
import { useThemeColors } from '../../theme/colors';

export const ActiveCallBanner: React.FC = () => {
  const [call, setCall] = useState<CustomerActiveCallState>(() => customerCallManager.getState());
  const [routeName, setRouteName] = useState<string>('');
  const insets = useSafeAreaInsets();
  const { colors } = useThemeColors();

  useEffect(() => {
    const unsub = customerCallManager.subscribe(setCall);
    const updateRoute = () => {
      if (customerNavRef.isReady()) {
        setRouteName(customerNavRef.getCurrentRoute()?.name || '');
      }
    };
    updateRoute();
    const navUnsub = customerNavRef.addListener?.('state', updateRoute);
    return () => {
      unsub();
      if (typeof navUnsub === 'function') navUnsub();
    };
  }, []);

  const active =
    call.callId && ['ringing_in', 'ringing_out', 'connecting', 'connected'].includes(call.status);
  if (!active || routeName === 'VoiceCallScreen' || routeName === 'IncomingCallScreen') {
    return null;
  }

  const label =
    call.status === 'ringing_in'
      ? `Incoming ${call.callType === 'video' ? 'video' : 'voice'} call · ${call.peerName}`
      : call.status === 'connected'
        ? `Ongoing ${call.callType === 'video' ? 'video' : 'voice'} call · ${call.peerName}`
        : call.direction === 'incoming'
          ? `Connecting to ${call.peerName}...`
          : `Calling ${call.peerName}...`;

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      style={[
        styles.bar,
        { top: Math.max(insets.top, 8), backgroundColor: colors.success },
      ]}
      onPress={() => {
        if (customerNavRef.isReady()) {
          const targetScreen =
            call.status === 'ringing_in' ? 'IncomingCallScreen' : 'VoiceCallScreen';
          (customerNavRef.navigate as any)(targetScreen, {
            companionName: call.peerName,
            callerName: call.peerName,
            companionId: call.companionId,
            bookingId: call.bookingId,
            conversationId: call.conversationId,
            callId: call.callId,
            callType: call.callType,
            isIncoming: call.direction === 'incoming',
          });
        }
      }}
      accessibilityRole="button"
      accessibilityLabel="Return to active call"
    >
      <Icon name={call.callType === 'video' ? 'video' : 'phone-in-talk'} size={18} color="#FFFFFF" />
      <Text style={styles.text} numberOfLines={1}>
        {label} — Tap to return
      </Text>
      <TouchableOpacity
        onPress={(e) => {
          e.stopPropagation();
          void customerCallManager.endCall('Call ended');
        }}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityLabel="End call"
      >
        <Icon name="phone-hangup" size={20} color="#FFFFFF" />
      </TouchableOpacity>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 10000,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    elevation: 16,
  },
  text: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
