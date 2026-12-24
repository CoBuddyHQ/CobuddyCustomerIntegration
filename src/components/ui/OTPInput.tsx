import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Keyboard,
  View,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  Text,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

interface OTPInputProps {
  length?: number;
  value: string;
  onChange: (val: string) => void;
  autoFocus?: boolean;
  error?: boolean;
}

export const OTPInput = ({
  length = 6,
  value,
  onChange,
  autoFocus = true,
  error = false,
}: OTPInputProps) => {
  const { colors: _tc } = useThemeColors();
  const styles = useThemedStyles(_create_styles);
  const inputRef = useRef<TextInput>(null);
  const keyboardVisibleRef = useRef(false);
  const refocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const { t } = useTranslation();

  // Clear focus state when Android user dismisses the soft keyboard so tapping
  // the OTP boxes again reliably re-opens the keyboard instead of becoming a no-op.
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      keyboardVisibleRef.current = true;
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      keyboardVisibleRef.current = false;
      setIsFocused(false);
      inputRef.current?.blur();
    });
    return () => {
      showSub.remove();
      hideSub.remove();
      if (refocusTimerRef.current) {
        clearTimeout(refocusTimerRef.current);
      }
    };
  }, []);

  const focusInput = useCallback(() => {
    if (refocusTimerRef.current) {
      clearTimeout(refocusTimerRef.current);
      refocusTimerRef.current = null;
    }
    const input = inputRef.current;
    if (!input) return;
    if (!keyboardVisibleRef.current && input.isFocused?.()) {
      input.blur();
      refocusTimerRef.current = setTimeout(() => {
        inputRef.current?.focus();
      }, 45);
      return;
    }
    input.focus();
  }, []);

  useEffect(() => {
    if (autoFocus) {
      const timer = setTimeout(() => focusInput(), 300);
      return () => clearTimeout(timer);
    }
  }, [autoFocus, focusInput]);

  const digits = value.split('');

  return (
    <TouchableOpacity
      activeOpacity={1}
      onPress={focusInput}
      style={styles.container}
      accessibilityRole="button"
      accessibilityLabel={t('a11yEnterOtp', 'Enter OTP')}
    >
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(text) => {
          const cleaned = text.replace(/\D/g, '').slice(0, length);
          onChange(cleaned);
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length * 2 + 2}
        caretHidden
        style={styles.hiddenInput}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        accessibilityLabel={t('a11yOtpCodeInput', 'OTP Code Input')}
      />
      <View style={styles.boxes} pointerEvents="none">
        {Array.from({ length }).map((_, i) => {
          const isActive = isFocused && digits.length === i;
          const isFilled = digits[i] !== undefined;
          return (
            <View
              key={i}
              style={[
                styles.box,
                isFilled && styles.boxFilled,
                isActive && styles.boxActive,
                error && styles.boxError,
              ]}
            >
              {isFilled ? (
                <Text style={styles.digit}>{digits[i]}</Text>
              ) : isActive ? (
                <View style={styles.cursor} />
              ) : null}
            </View>
          );
        })}
      </View>
    </TouchableOpacity>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { alignSelf: 'stretch' },
    hiddenInput: {
      position: 'absolute',
      width: 1,
      height: 1,
      opacity: 0,
    },
    boxes: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 8,
    },
    box: {
      flex: 1,
      aspectRatio: 0.85,
      maxWidth: 54,
      height: 60,
      backgroundColor: _tc.surface,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: _tc.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    boxFilled: {
      borderColor: _tc.primary,
      backgroundColor: _tc.background,
    },
    boxActive: {
      borderColor: _tc.primary,
      shadowColor: _tc.primary,
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.3,
      shadowRadius: 8,
      elevation: 4,
    },
    boxError: {
      borderColor: _tc.error,
    },
    digit: {
      fontSize: 24,
      color: _tc.textPrimary,
      fontWeight: '600',
    },
    cursor: {
      width: 2,
      height: 24,
      backgroundColor: _tc.primary,
      borderRadius: 1,
    },
  });
