import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAuthStore } from '../../store/slices/authStore';
import { useAppLockStore } from '../../store/slices/appLockStore';
import { useThemeColors } from '../../theme/colors';

export const AppLockGate: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => Boolean(s.isAuthenticated));
  const logout = useAuthStore((s) => s.logout);
  const { enabled, isLocked, lastError, unlockWithBiometric, noteBackgrounded, noteForegrounded, forceUnlockOnLogout } =
    useAppLockStore();
  const { colors } = useThemeColors();
  const [busy, setBusy] = useState(false);
  const appStateRef = useRef(AppState.currentState);
  const promptedRef = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      if (prev === 'active' && (nextState === 'background' || nextState === 'inactive')) {
        noteBackgrounded();
      } else if (nextState === 'active' && (prev === 'background' || prev === 'inactive')) {
        noteForegrounded();
      }
    });
    return () => sub.remove();
  }, [noteBackgrounded, noteForegrounded]);

  useEffect(() => {
    if (!isAuthenticated) {
      forceUnlockOnLogout();
      promptedRef.current = false;
    }
  }, [isAuthenticated, forceUnlockOnLogout]);

  useEffect(() => {
    if (isAuthenticated && enabled && isLocked && !promptedRef.current) {
      promptedRef.current = true;
      void handleUnlock();
    } else if (!isLocked) {
      promptedRef.current = false;
    }
  }, [isAuthenticated, enabled, isLocked]);

  const handleUnlock = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await unlockWithBiometric();
    } finally {
      setBusy(false);
    }
  };

  if (!isAuthenticated || !enabled || !isLocked) {
    return null;
  }

  return (
    <View style={[styles.overlay, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: 'rgba(212, 175, 55, 0.14)', borderColor: colors.primary },
        ]}
      >
        <Icon name="fingerprint" size={48} color={colors.primary} />
      </View>
      <Text style={[styles.title, { color: colors.textPrimary }]}>KoBuddy is Locked</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        Verify with your fingerprint, face, or phone screen lock to continue.
      </Text>
      {lastError ? <Text style={[styles.error, { color: colors.error }]}>{lastError}</Text> : null}

      <TouchableOpacity
        style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
        onPress={() => void handleUnlock()}
        disabled={busy}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Unlock with fingerprint or screen lock"
      >
        <Icon name="fingerprint" size={20} color="#0B0D1A" />
        <Text style={styles.primaryBtnText}>{busy ? 'Checking...' : 'Unlock App'}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.logoutBtn}
        onPress={() => void logout()}
        accessibilityRole="button"
        accessibilityLabel="Log out"
      >
        <Text style={[styles.logoutText, { color: colors.textSecondary }]}>Log Out Instead</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 20,
  },
  error: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 52,
    minWidth: 220,
    paddingHorizontal: 28,
    borderRadius: 26,
  },
  primaryBtnText: {
    color: '#0B0D1A',
    fontSize: 16,
    fontWeight: '700',
  },
  logoutBtn: {
    marginTop: 20,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
