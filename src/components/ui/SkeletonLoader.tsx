import React, { useEffect, useRef } from 'react';
import { StyleSheet, Animated, DimensionValue, ViewStyle } from 'react-native';
import { theme } from '../../theme';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

interface SkeletonLoaderProps {
  width?: DimensionValue;
  height?: DimensionValue;
  style?: ViewStyle;
  borderRadius?: number;
}

export const SkeletonLoader = ({
  width = '100%',
  height = 20,
  style,
  borderRadius = 8,
}: SkeletonLoaderProps) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const animatedValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(animatedValue, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: false,
        }),
        Animated.timing(animatedValue, {
          toValue: 0,
          duration: 1000,
          useNativeDriver: false,
        }),
      ])
    );
    animation.start();

    return () => animation.stop();
  }, [animatedValue]);

  const backgroundColor = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [_tc.surface, 'rgba(212, 175, 55, 0.1)'], // Pulses slightly with a golden hint over surface
  });

  return (
    <Animated.View
      style={[
        styles.skeleton,
        { width, height, borderRadius, backgroundColor },
        style,
      ]}
    />
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          skeleton: {
            overflow: 'hidden',
          },
        });
