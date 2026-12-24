import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {
  LIVENESS_CHALLENGE_META,
  type LivenessChallengeId,
} from '../../utils/livenessGuide';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

export interface LivenessOverlayProps {
  challenges: LivenessChallengeId[];
  currentIndex: number;
  previewUri?: string | null;
  status: 'idle' | 'guiding' | 'submitting' | 'manual_review' | 'verified' | 'retake';
  mirrorPreview?: boolean;
  helperText?: string;
}

export const LivenessOverlay: React.FC<LivenessOverlayProps> = ({
  challenges,
  currentIndex,
  previewUri,
  status,
  mirrorPreview = true,
  helperText,
}) => {
  const { colors: _tc } = useThemeColors();
  const styles = useThemedStyles(_create_styles);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  const activeChallengeId: LivenessChallengeId =
    challenges[Math.min(Math.max(currentIndex, 0), Math.max(challenges.length - 1, 0))] || 'look_straight';
  const meta = LIVENESS_CHALLENGE_META[activeChallengeId];
  const totalSteps = Math.max(challenges.length, 1);
  const progressPct = Math.round(((Math.min(currentIndex + 1, totalSteps)) / totalSteps) * 100);

  const ringColor =
    status === 'verified'
      ? _tc.success
      : status === 'retake'
        ? _tc.error
        : status === 'manual_review'
          ? _tc.warning
          : _tc.primary;

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });

  return (
    <View style={styles.container}>
      {/* Animated Face Outline Oval */}
      <View style={styles.ovalStage}>
        <Animated.View
          style={[
            styles.pulseRing,
            { borderColor: ringColor, transform: [{ scale }] },
          ]}
        />
        <View style={[styles.ovalFrame, { borderColor: ringColor }]}>
          {previewUri ? (
            <Image
              source={{ uri: previewUri }}
              style={[
                styles.previewImg,
                mirrorPreview ? { transform: [{ scaleX: -1 }] } : undefined,
              ]}
              resizeMode="cover"
              accessibilityLabel="Captured front-camera selfie preview"
            />
          ) : (
            <View style={styles.placeholderWrap}>
              <Icon name={meta.icon} size={52} color={ringColor} />
              <Text style={styles.placeholderHint}>Front camera only</Text>
            </View>
          )}
        </View>
      </View>

      {/* Accessible Live Challenge Instruction */}
      <View style={styles.instructionCard} accessibilityLiveRegion="polite">
        <Text style={styles.stepLabel}>
          {status === 'verified'
            ? 'SERVER CONFIRMED'
            : status === 'manual_review'
              ? 'UNDER REVIEW'
              : status === 'retake'
                ? 'ACTION REQUIRED'
                : `GUIDE ${Math.min(currentIndex + 1, totalSteps)} OF ${totalSteps}`}
        </Text>
        <Text style={[styles.instructionText, { color: ringColor }]}>
          {helperText || meta.instruction}
        </Text>
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${status === 'verified' ? 100 : progressPct}%`, backgroundColor: ringColor },
            ]}
          />
        </View>
      </View>

      {/* Real-Time Quality Guidance Chips */}
      <View style={styles.checksRow}>
        {[
          { icon: 'account-outline', label: '1 Face' },
          { icon: 'arrow-expand', label: 'Distance' },
          { icon: 'white-balance-sunny', label: 'Lighting' },
          { icon: 'focus-auto', label: 'Sharpness' },
        ].map((item) => (
          <View key={item.label} style={styles.checkChip}>
            <Icon name={item.icon} size={13} color={_tc.textSecondary} />
            <Text style={styles.checkChipText}>{item.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

const _create_styles = (_tc: ThemeColors) =>
  StyleSheet.create({
    container: { width: '100%', alignItems: 'center', gap: 14 },
    ovalStage: { width: 228, height: 288, alignItems: 'center', justifyContent: 'center' },
    pulseRing: {
      position: 'absolute',
      width: 224,
      height: 284,
      borderRadius: 112,
      borderWidth: 2,
      opacity: 0.45,
    },
    ovalFrame: {
      width: 208,
      height: 268,
      borderRadius: 104,
      borderWidth: 3,
      overflow: 'hidden',
      backgroundColor: _tc.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    previewImg: { width: '100%', height: '100%' },
    placeholderWrap: { alignItems: 'center', gap: 8, paddingHorizontal: 16 },
    placeholderHint: { fontSize: 12, fontWeight: '600', color: _tc.textSecondary },
    instructionCard: {
      width: '100%',
      backgroundColor: _tc.surface,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: _tc.border,
      alignItems: 'center',
      gap: 6,
    },
    stepLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: _tc.textSecondary },
    instructionText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
    progressTrack: {
      width: '100%',
      height: 5,
      borderRadius: 3,
      backgroundColor: _tc.subtleTint,
      overflow: 'hidden',
      marginTop: 4,
    },
    progressFill: { height: '100%', borderRadius: 3 },
    checksRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
    checkChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: _tc.surface,
      borderWidth: 1,
      borderColor: _tc.border,
    },
    checkChipText: { fontSize: 11, fontWeight: '600', color: _tc.textSecondary },
  });
