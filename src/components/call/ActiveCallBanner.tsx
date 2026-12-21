import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
    const timer = setInterval(() => {
      if (customerNavRef.isReady()) {
        setRouteName(customerNavRef.getCurrentRoute()?.name || '');
      }
    }, 500);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, []);

  const active = call.callId && ['ringing_out', 'connecting', 'connected'].includes(call.status);
  if (!active || routeName === 'VoiceCallScreen' || routeName === 'IncomingCallScreen') {
    return null;
  }

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      style={[
        styles.bar,
        { top: Math.max(insets.top, 8), backgroundColor: colors.success },
      ]}
      onPress={() => {
        if (customerNavRef.isReady()) {
          (customerNavRef.navigate as any)('VoiceCallScreen', {
            companionName: call.peerName,
            companionId: call.companionId,
            bookingId: call.bookingId,
            conversationId: call.conversationId,
            callId: call.callId,
            isIncoming: call.direction === 'incoming',
          });
        }
      }}
      accessibilityRole="button"
      accessibilityLabel="Return to active voice call"
    >
      <Icon name="phone-in-talk" size={16} color="#FFFFFF" />
      <Text style={styles.text} numberOfLines={1}>
        {call.status === 'connected' ? `Ongoing call · ${call.peerName}` : `Calling ${call.peerName}...`} — Tap to return
      </Text>
      <TouchableOpacity
        onPress={(e) => {
          e.stopPropagation();
          void customerCallManager.endCall('Call ended');
        }}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel="End call"
      >
        <Icon name="phone-hangup" size={18} color="#FFFFFF" />
      </TouchableOpacity>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    elevation: 6,
  },
  text: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
