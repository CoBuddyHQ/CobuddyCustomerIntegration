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
import { checkForGithubUpdate, type ReleaseUpdate } from '../../services/releaseUpdates';

const RECHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const RETRY_ON_ERROR_MS = 5 * 60 * 1000;

export function GitHubUpdatePrompt() {
  const [update, setUpdate] = useState<ReleaseUpdate | null>(null);
  const lastChecked = useRef(0);
  const inFlight = useRef(false);
  const dismissedTag = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let mounted = true;
    const check = async () => {
      const now = Date.now();
      if (inFlight.current || now - lastChecked.current < RECHECK_INTERVAL_MS) return;
      inFlight.current = true;
      lastChecked.current = now;
      try {
        const found = await checkForGithubUpdate();
        if (mounted && found && found.tag !== dismissedTag.current) {
          setUpdate(found);
        }
      } catch {
        // Retry sooner after transient offline or timeout failures instead of waiting 6 hours.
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
    dismissedTag.current = update?.tag ?? null;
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
          <Text style={styles.heading}>CoBuddy update available</Text>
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

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: '#111D30', borderRadius: 16, padding: 20, borderColor: '#334155', borderWidth: 1 },
  heading: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', marginBottom: 12 },
  message: { color: '#E2E8F0', fontSize: 15, lineHeight: 22, marginBottom: 12 },
  note: { color: '#94A3B8', fontSize: 12, lineHeight: 18, marginBottom: 20 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { borderRadius: 9, paddingVertical: 12, paddingHorizontal: 14 },
  primary: { backgroundColor: '#0D9488' },
  secondary: { backgroundColor: '#334155' },
  primaryText: { color: '#FFFFFF', fontWeight: '700' },
  secondaryText: { color: '#FFFFFF', fontWeight: '600' },
});
