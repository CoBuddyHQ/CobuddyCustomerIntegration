import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { theme } from '../../theme';
import { useTranslation } from 'react-i18next';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

interface SmartHeaderProps {
  title?: string;
  fallbackTab?: string;
  rightAction?: React.ReactNode;
  transparent?: boolean;
}

export const SmartHeader: React.FC<SmartHeaderProps> = ({ 
  title, 
  fallbackTab = 'HomeTab',
  rightAction,
  transparent = false
}) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { smartGoBack } = useSmartNavigation();

  const { t } = useTranslation();

  return (
    <View style={[styles.header, transparent && styles.transparent]}>
      <TouchableOpacity 
        style={styles.backBtn} 
        onPress={() => smartGoBack(fallbackTab)} 
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={t('a11yGoBack', 'Go back')}
      >
        <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
      </TouchableOpacity>
      
      {title && (
        <View style={styles.titleContainer}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
        </View>
      )}

      <View style={styles.rightContainer}>
        {rightAction || <View style={{ width: 40 }} />}
      </View>
    </View>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            height: 56,
            backgroundColor: _tc.background,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          transparent: {
            backgroundColor: 'transparent',
            borderBottomWidth: 0,
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 10,
          },
          backBtn: {
            width: 40,
            height: 40,
            justifyContent: 'center',
            alignItems: 'flex-start',
            zIndex: 2,
          },
          titleContainer: {
            position: 'absolute',
            left: 56,
            right: 56,
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1,
          },
          title: {
            fontSize: 18,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          rightContainer: {
            minWidth: 40,
            alignItems: 'flex-end',
            justifyContent: 'center',
            zIndex: 2,
          },
        });
