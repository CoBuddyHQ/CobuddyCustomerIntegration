import React, { useEffect } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { AlertButton, AlertOptions } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { ThemedAlertVariant, useThemedAlertStore } from '../../services/alerts/themedAlertStore';

const VARIANT_META: Record<ThemedAlertVariant, { icon: string; accent: string; bg: string; label: string }> = {
  success: {
    icon: 'check-circle-outline',
    accent: theme.colors.success,
    bg: 'rgba(16, 185, 129, 0.14)',
    label: 'SUCCESS',
  },
  error: {
    icon: 'alert-circle-outline',
    accent: theme.colors.error,
    bg: 'rgba(239, 68, 68, 0.14)',
    label: 'ERROR',
  },
  danger: {
    icon: 'alert-outline',
    accent: theme.colors.error,
    bg: 'rgba(239, 68, 68, 0.14)',
    label: 'CONFIRM',
  },
  warning: {
    icon: 'alert-outline',
    accent: theme.colors.warning,
    bg: 'rgba(245, 158, 11, 0.14)',
    label: 'NOTICE',
  },
  photo: {
    icon: 'camera-outline',
    accent: theme.colors.primary,
    bg: 'rgba(212, 175, 55, 0.14)',
    label: 'PROFILE PHOTO',
  },
  info: {
    icon: 'information-outline',
    accent: theme.colors.primary,
    bg: 'rgba(212, 175, 55, 0.14)',
    label: 'KOBUDDY',
  },
};

function getButtonIcon(label: string, style?: AlertButton['style']): string | null {
  const lower = label.toLowerCase();
  if (style === 'cancel') return null;
  if (/take photo|camera/.test(lower)) return 'camera';
  if (/gallery|choose from|library|upload/.test(lower)) return 'image-multiple';
  if (/log ?out|sign ?out/.test(lower)) return 'logout';
  if (/delete|remove/.test(lower)) return 'trash-can-outline';
  if (/retry|try again/.test(lower)) return 'refresh';
  if (/settings/.test(lower)) return 'cog-outline';
  return null;
}

export const ThemedAlertHost: React.FC = () => {
  const current = useThemedAlertStore((s) => s.current);
  const dismissCurrent = useThemedAlertStore((s) => s.dismissCurrent);

  useEffect(() => {
    const originalAlert = Alert.alert;
    const patchedAlert = (
      title: string,
      message?: string,
      buttons?: AlertButton[],
      options?: AlertOptions,
    ) => {
      useThemedAlertStore.getState().show(title, message, buttons, options);
    };
    (Alert as any).alert = patchedAlert;
    return () => {
      if ((Alert as any).alert === patchedAlert) {
        (Alert as any).alert = originalAlert;
      }
      useThemedAlertStore.getState().clearAll();
    };
  }, []);

  if (!current) return null;

  const meta = VARIANT_META[current.variant];
  const cancelable = current.options?.cancelable ?? true;
  const buttons = current.buttons;

  const isSideBySide =
    buttons.length === 2 &&
    buttons.every((b) => String(b.text || 'OK').length <= 14);

  const orderedButtons = (() => {
    if (isSideBySide) {
      const cancelBtn = buttons.find((b) => b.style === 'cancel');
      if (cancelBtn) {
        return [cancelBtn, ...buttons.filter((b) => b !== cancelBtn)];
      }
      return buttons;
    }
    const cancelBtns = buttons.filter((b) => b.style === 'cancel');
    const actionBtns = buttons.filter((b) => b.style !== 'cancel');
    return [...actionBtns, ...cancelBtns];
  })();

  const handleBackdropClose = () => {
    if (!cancelable) return;
    dismissCurrent(true);
  };

  const handlePressButton = (btn: AlertButton) => {
    dismissCurrent(false);
    if (typeof btn.onPress === 'function') {
      try {
        btn.onPress();
      } catch {
        // Button handler owns its own error feedback
      }
    }
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleBackdropClose}
    >
      <Pressable
        style={styles.backdrop}
        onPress={handleBackdropClose}
        accessibilityViewIsModal
      >
        <Pressable
          style={[styles.card, { borderColor: `${meta.accent}55` }]}
          onPress={() => {}}
          accessibilityRole="alert"
        >
          <View style={[styles.accentBar, { backgroundColor: meta.accent }]} />

          <View style={styles.header}>
            <View style={[styles.iconWrap, { backgroundColor: meta.bg, borderColor: `${meta.accent}55` }]}>
              <Icon name={meta.icon as any} size={26} color={meta.accent} />
            </View>
            <Text style={[styles.badge, { color: meta.accent }]}>{meta.label}</Text>
            <Text style={styles.title}>{current.title}</Text>
          </View>

          {current.message ? (
            <ScrollView
              style={styles.messageScroll}
              contentContainerStyle={styles.messageContent}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.message}>{current.message}</Text>
            </ScrollView>
          ) : null}

          <View style={[styles.actionsWrap, isSideBySide && styles.actionsRow]}>
            {orderedButtons.map((btn, idx) => {
              const label = btn.text || 'OK';
              const isCancel = btn.style === 'cancel';
              const isDestructive = btn.style === 'destructive';
              const isPrimary =
                !isCancel &&
                !isDestructive &&
                (buttons.length === 1 ||
                  (isSideBySide && idx === orderedButtons.length - 1) ||
                  (!isSideBySide && idx === 0 && current.variant !== 'photo'));
              const btnIcon = !isSideBySide ? getButtonIcon(label, btn.style) : null;

              const btnBg = isPrimary
                ? current.variant === 'error'
                  ? theme.colors.error
                  : current.variant === 'success'
                    ? theme.colors.success
                    : theme.colors.primary
                : isDestructive
                  ? 'rgba(239, 68, 68, 0.14)'
                  : isCancel
                    ? 'transparent'
                    : '#1E223A';

              const btnBorder = isPrimary
                ? 'transparent'
                : isDestructive
                  ? 'rgba(239, 68, 68, 0.50)'
                  : isCancel
                    ? theme.colors.border
                    : 'rgba(212, 175, 55, 0.25)';

              const btnTextColor = isPrimary
                ? theme.colors.background
                : isDestructive
                  ? theme.colors.error
                  : isCancel
                    ? theme.colors.textSecondary
                    : theme.colors.textPrimary;

              return (
                <TouchableOpacity
                  key={`${label}-${idx}`}
                  style={[
                    styles.button,
                    isSideBySide && styles.buttonHalf,
                    { backgroundColor: btnBg, borderColor: btnBorder },
                  ]}
                  activeOpacity={0.82}
                  onPress={() => handlePressButton(btn)}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                >
                  {btnIcon ? (
                    <Icon
                      name={btnIcon as any}
                      size={18}
                      color={isPrimary ? theme.colors.background : isDestructive ? theme.colors.error : theme.colors.primary}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.buttonText,
                      { color: btnTextColor },
                      isPrimary && styles.buttonTextPrimary,
                    ]}
                    numberOfLines={2}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 7, 15, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 24,
  },
  accentBar: {
    height: 3,
    width: '100%',
  },
  header: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: 8,
  },
  iconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  badge: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  messageScroll: {
    maxHeight: 220,
    paddingHorizontal: 24,
  },
  messageContent: {
    paddingTop: 4,
    paddingBottom: 12,
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  actionsWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 8,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  buttonHalf: {
    flex: 1,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  buttonTextPrimary: {
    fontWeight: '700',
  },
});
