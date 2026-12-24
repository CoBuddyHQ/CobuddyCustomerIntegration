import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAuthStore } from '../../store/slices/authStore';
import { useAppLockStore } from '../../store/slices/appLockStore';
import { useThemeColors } from '../../theme/colors';

export const AppLockGate: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => Boolean(s.isAuthenticated));
  const logout = useAuthStore((s) => s.logout);
  const { hydrated, enabled, isLocked, lastError, unlockWithBiometric, noteBackgrounded, noteForegrounded, forceUnlockOnLogout } =
    useAppLockStore();
  const { colors } = useThemeColors();
  const [busy, setBusy] = useState(false);
  const appStateRef = useRef(AppState.currentState);
  const promptedRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retriedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, []);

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
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      forceUnlockOnLogout();
      promptedRef.current = false;
      retriedRef.current = false;
    }
  }, [isAuthenticated, forceUnlockOnLogout]);

  useEffect(() => {
    if (hydrated && isAuthenticated && enabled && isLocked && AppState.currentState === 'active' && !promptedRef.current) {
      promptedRef.current = true;
      void handleUnlock();
    } else if (!isLocked) {
      promptedRef.current = false;
      retriedRef.current = false;
    }
  }, [hydrated, isAuthenticated, enabled, isLocked]);

  const handleUnlock = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await unlockWithBiometric();
      if (
        !res.success &&
        !retriedRef.current &&
        (res.code === 'ACTIVITY_NOT_READY' || res.code === 'NO_ACTIVITY' || res.code === 'PROMPT_FAILED')
      ) {
        retriedRef.current = true;
        retryTimerRef.current = setTimeout(() => {
          if (AppState.currentState === 'active' && useAppLockStore.getState().isLocked) {
            void unlockWithBiometric();
          }
        }, 450);
      }
    } finally {
      setBusy(false);
    }
  };

  if (!hydrated || !isAuthenticated || !enabled || !isLocked) {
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
        <Icon name="fingerprint" size={20} color={colors.onPrimary} />
        <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>{busy ? 'Checking...' : 'Unlock App'}</Text>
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
