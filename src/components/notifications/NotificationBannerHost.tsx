import React, { useEffect, useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useNotificationBannerStore } from '../../services/notifications/notificationBannerStore';
import { routeCustomerNotificationTap } from '../../services/notifications/notificationRouter';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

function getVisuals(category: string | undefined, tc: ThemeColors): { icon: string; accent: string; label: string } {
  const key = String(category || '').toLowerCase();
  if (key.includes('request') || key.includes('booking')) {
    return { icon: 'calendar-check', accent: tc.primary, label: 'BOOKING' };
  }
  if (key.includes('chat') || key.includes('message')) {
    return { icon: 'chat-processing', accent: '#60A5FA', label: 'MESSAGE' };
  }
  if (key.includes('session')) {
    return { icon: 'account-clock', accent: '#34D399', label: 'SESSION' };
  }
  if (key.includes('safety') || key.includes('sos') || key.includes('alert')) {
    return { icon: 'shield-alert', accent: '#EF4444', label: 'SAFETY' };
  }
  if (key.includes('payment') || key.includes('refund') || key.includes('wallet')) {
    return { icon: 'wallet', accent: '#22C55E', label: 'PAYMENT' };
  }
  if (key.includes('kyc') || key.includes('verif')) {
    return { icon: 'shield-check', accent: tc.primary, label: 'VERIFICATION' };
  }
  return { icon: 'bell-ring', accent: tc.primary, label: 'COBUDDY' };
}

export const NotificationBannerHost: React.FC = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const insets = useSafeAreaInsets();
  const current = useNotificationBannerStore((s) => s.current);
  const dismissBanner = useNotificationBannerStore((s) => s.dismissBanner);
  const translateY = useRef(new Animated.Value(-140)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const animateDismiss = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Animated.parallel([
      Animated.timing(translateY, { toValue: -140, duration: 200, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start(() => dismissBanner());
  }, [dismissBanner, opacity, translateY]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) => gs.dy < -6,
      onPanResponderMove: (_, gs) => {
        if (gs.dy < 0) translateY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy < -28 || gs.vy < -0.4) {
          animateDismiss();
        } else {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    }),
  ).current;

  useEffect(() => {
    if (!current) return;
    translateY.setValue(-140);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, damping: 18, stiffness: 180, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();

    timerRef.current = setTimeout(() => {
      animateDismiss();
    }, 4500);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [current?.id, current?.createdAt, animateDismiss, opacity, translateY]);

  if (!current) return null;
  const visual = getVisuals(current.category, _tc);

  const handlePress = () => {
    const payload = current.data || { category: current.category };
    animateDismiss();
    routeCustomerNotificationTap(payload);
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { top: Math.max(insets.top, 10) + 6, opacity, transform: [{ translateY }] },
      ]}
      {...panResponder.panHandlers}
    >
      <TouchableOpacity
        style={[styles.card, { borderLeftColor: visual.accent }]}
        activeOpacity={0.92}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`${current.title}. ${current.body}`}
      >
        <View style={[styles.iconBox, { backgroundColor: `${visual.accent}22`, borderColor: `${visual.accent}55` }]}>
          <Icon name={visual.icon as any} size={20} color={visual.accent} />
        </View>
        <View style={styles.content}>
          <View style={styles.metaRow}>
            <Text style={[styles.badge, { color: visual.accent }]}>{visual.label}</Text>
            <Text style={styles.time}>now</Text>
          </View>
          <Text style={styles.title} numberOfLines={1}>{current.title}</Text>
          {current.body ? <Text style={styles.body} numberOfLines={2}>{current.body}</Text> : null}
        </View>
        <View style={styles.actions}>
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              animateDismiss();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
          >
            <Icon name="close" size={18} color={_tc.textSecondary} />
          </TouchableOpacity>
          <View style={[styles.viewPill, { borderColor: `${visual.accent}66` }]}>
            <Text style={[styles.viewText, { color: visual.accent }]}>View</Text>
          </View>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          wrap: {
            position: 'absolute',
            left: 12,
            right: 12,
            zIndex: 9999,
            elevation: 20,
          },
          card: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 12,
            backgroundColor: '#121826',
            borderRadius: 16,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.30)',
            borderLeftWidth: 4,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.45,
            shadowRadius: 16,
            elevation: 16,
          },
          iconBox: {
            width: 40,
            height: 40,
            borderRadius: 20,
            borderWidth: 1,
            alignItems: 'center',
            justifyContent: 'center',
          },
          content: { flex: 1 },
          metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
          badge: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
          time: { fontSize: 10, color: _tc.textSecondary },
          title: { fontSize: 14, fontWeight: '700', color: _tc.textPrimary },
          body: { fontSize: 12, color: _tc.textSecondary, marginTop: 2, lineHeight: 16 },
          actions: { alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 },
          viewPill: {
            paddingHorizontal: 10,
            paddingVertical: 3,
            borderRadius: 999,
            borderWidth: 1,
            backgroundColor: 'rgba(212,175,55,0.08)',
          },
          viewText: { fontSize: 11, fontWeight: '700' },
        });
