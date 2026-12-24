/**
 * Non-blocking update prompt for GitHub-distributed Android beta APKs.
 * Android requires the user to confirm installation of downloaded APKs.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CURRENT_RELEASE_VERSION } from '../../config/releaseBuild';
import { checkForGithubUpdate, compareVersions, type ReleaseUpdate } from '../../services/releaseUpdates';
import { useThemedStyles, type ThemeColors } from '../../theme/colors';

const RECHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const RETRY_ON_ERROR_MS = 5 * 60 * 1000;
export const DISMISSED_UPDATE_TAG_KEY = 'cobuddy_dismissed_release_tag';

export function shouldAutoCheckReleaseUpdates(
  isDev: boolean = typeof __DEV__ !== 'undefined' && __DEV__,
  installedVersion: string = CURRENT_RELEASE_VERSION,
): boolean {
  if (isDev) return false;
  if (!installedVersion || installedVersion.trim() === '1.0.0') return false;
  return true;
}

export function GitHubUpdatePrompt() {
  const styles = useThemedStyles(createStyles);
  const [update, setUpdate] = useState<ReleaseUpdate | null>(null);
  const lastChecked = useRef(0);
  const inFlight = useRef(false);
  const dismissedTag = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    if (!shouldAutoCheckReleaseUpdates()) return;
    let mounted = true;
    const check = async () => {
      const now = Date.now();
      if (inFlight.current || now - lastChecked.current < RECHECK_INTERVAL_MS) return;
      inFlight.current = true;
      lastChecked.current = now;
      try {
        const persisted =
          dismissedTag.current ??
          (await AsyncStorage.getItem(DISMISSED_UPDATE_TAG_KEY).catch(() => null));
        if (persisted) {
          dismissedTag.current = persisted;
          if (compareVersions(CURRENT_RELEASE_VERSION, persisted) >= 0) {
            await AsyncStorage.removeItem(DISMISSED_UPDATE_TAG_KEY).catch(() => {});
            dismissedTag.current = null;
          }
        }

        const found = await checkForGithubUpdate();
        if (!mounted || !found) return;
        const alreadyDismissed =
          dismissedTag.current && compareVersions(found.tag, dismissedTag.current) <= 0;
        if (!alreadyDismissed) {
          setUpdate(found);
        }
      } catch {
        lastChecked.current = Date.now() - RECHECK_INTERVAL_MS + RETRY_ON_ERROR_MS;
      } finally {
        inFlight.current = false;
      }
    };
    void check();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void check();
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  const dismiss = () => {
    const tag = update?.tag ?? null;
    dismissedTag.current = tag;
    if (tag) {
      AsyncStorage.setItem(DISMISSED_UPDATE_TAG_KEY, tag).catch(() => {});
    }
    setUpdate(null);
  };

  const download = async () => {
    if (!update) return;
    try {
      await Linking.openURL(update.downloadUrl);
      dismiss();
    } catch {
      Alert.alert('Download unavailable', 'Open the GitHub Releases page and download the APK manually.');
    }
  };

  return (
    <Modal
      transparent
      animationType="fade"
      visible={update !== null}
      onRequestClose={dismiss}
    >
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text style={styles.heading}>KoBuddy update available</Text>
          <Text style={styles.message}>
            Version {update?.version} is ready. Download the new Android APK to update.
          </Text>
          <Text style={styles.note}>
            Android will ask you to confirm the installation. Keep the same signing key to retain app data.
          </Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={dismiss}
              style={[styles.button, styles.secondary]}
            >
              <Text style={styles.secondaryText}>Later</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => { void download(); }}
              style={[styles.button, styles.primary]}
            >
              <Text style={styles.primaryText}>Download update</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: 24 },
    dialog: { backgroundColor: colors.surface, borderRadius: 16, padding: 20, borderColor: colors.border, borderWidth: 1 },
    heading: { color: colors.textPrimary, fontSize: 20, fontWeight: '700', marginBottom: 12 },
    message: { color: colors.textPrimary, fontSize: 15, lineHeight: 22, marginBottom: 12 },
    note: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, marginBottom: 20 },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
    button: { borderRadius: 9, paddingVertical: 12, paddingHorizontal: 14 },
    primary: { backgroundColor: colors.primary },
    secondary: { backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
    primaryText: { color: colors.onPrimary, fontWeight: '700' },
    secondaryText: { color: colors.textPrimary, fontWeight: '600' },
  });
