import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Dimensions,
  Alert,
  Image,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../types/navigation';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { FlowTracker } from '../../services/flowTracker';
import * as kycApi from '../../services/api/kyc.api';
import { pickMedia } from '../../utils/mediaPicker';
import { extractErrorDetails } from '../../utils/errorHandler';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const { width } = Dimensions.get('window');

export const SelfieCaptureScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('verify.selfie');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();

  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [photoCaptured, setPhotoCaptured] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    FlowTracker.saveActiveScreen('SelfieCaptureScreen');
  }, []);

  const handleCapture = async () => {
    if (isCapturing || isSubmitting) return;
    setIsCapturing(true);
    setSubmitError(null);
    try {
      // Live camera only — gallery uploads are disabled for KYC selfies.
      const res = await pickMedia('camera', { mediaType: 'photo', quality: 0.8 });
      if (res?.uri) {
        setSelfieUri(res.uri);
        setPhotoCaptured(true);
      }
    } catch (err) {
      setSubmitError(extractErrorDetails(err).displayText);
    } finally {
      setIsCapturing(false);
    }
  };

  const handleRetake = () => {
    setSubmitError(null);
    setPhotoCaptured(false);
    setSelfieUri(null);
  };

  const handleNext = async () => {
    if (!selfieUri || submitLockRef.current) return;
    submitLockRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await kycApi.submitKycSelfie(selfieUri);
      navigation.navigate('VerificationProcessingScreen');
    } catch (err: any) {
      const details = extractErrorDetails(err);
      setSubmitError(details.displayText);
      Alert.alert('Selfie Upload Error', details.displayText);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('step2of3', 'Step 2 of 3')}</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t('selfieVerify', 'Selfie Verification')}</Text>
        <Text style={styles.subtitle}>
          {photoCaptured
            ? t('selfie.faceVisible', 'Ensure your face is clearly visible and not blurry.')
            : 'Face the camera directly and capture a clear selfie to complete identity verification.'}
        </Text>

        <View style={styles.cameraContainer}>
          <View style={[styles.cameraFrame, photoCaptured && styles.cameraFrameSuccess]}>
            <View style={[styles.cornerMarker, styles.cornerTL]} />
            <View style={[styles.cornerMarker, styles.cornerTR]} />
            <View style={[styles.cornerMarker, styles.cornerBL]} />
            <View style={[styles.cornerMarker, styles.cornerBR]} />

            {photoCaptured && selfieUri ? (
              <Image source={{ uri: selfieUri }} style={styles.selfieImage} resizeMode="cover" />
            ) : (
              <Icon name="camera-front-variant" size={80} color={_tc.textSecondary} />
            )}
          </View>
        </View>

        {!photoCaptured && (
          <View style={styles.tipsBox}>
            <Icon name="camera-outline" size={20} color={_tc.primary} />
            <Text style={styles.tipsText}>
              {t('tipsText', 'Live camera only (gallery disabled). Face the camera directly in good lighting and center your face in the frame.')}
            </Text>
          </View>
        )}

        <View style={styles.bottomBar}>
          {submitError ? (
            <View
              accessibilityRole="alert"
              style={{
                marginBottom: 12,
                padding: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: _tc.error,
                backgroundColor: 'rgba(239, 68, 68, 0.12)',
                width: '100%',
              }}>
              <Text style={{ color: _tc.error, fontSize: 13 }}>{submitError}</Text>
              <TouchableOpacity
                onPress={() => Linking.openSettings().catch(() => {})}
                style={{ marginTop: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Open device settings for camera permission">
                <Text style={{ color: _tc.primary, fontSize: 13, fontWeight: '600' }}>
                  Open Camera Settings
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {photoCaptured ? (
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.retakeBtn}
                onPress={handleRetake}
                disabled={isSubmitting}
                accessibilityRole="button"
                accessibilityLabel={t('a11yRetake', 'Retake')}>
                <Text style={styles.retakeBtnText}>{t('retakeBtn', 'Retake')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmBtn}
                onPress={handleNext}
                disabled={isSubmitting}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={t('a11yConfirm', 'Confirm')}>
                {isSubmitting ? (
                  <ActivityIndicator size="small" color={_tc.background} />
                ) : (
                  <>
                    <Text style={styles.confirmBtnText}>{t('confirmBtn', 'Confirm')}</Text>
                    <Icon name="check" size={20} color={_tc.background} />
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.captureBtn, isCapturing && { opacity: 0.6 }]}
              onPress={handleCapture}
              disabled={isCapturing}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={t('a11yCaptureSelfie', 'Capture live selfie photo')}>
              {isCapturing ? (
                <ActivityIndicator size="small" color={_tc.primary} />
              ) : (
                <View style={styles.captureInnerBtn} />
              )}
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: {
            flex: 1,
            backgroundColor: _tc.background,
          },
          header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 12,
          },
          backBtn: {
            padding: 8,
          },
          headerTitle: {
            color: _tc.textSecondary,
            fontSize: 14,
            fontWeight: '600',
            letterSpacing: 1,
            textTransform: 'uppercase',
          },
          scroll: {
            flex: 1,
          },
          scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 8,
            alignItems: 'center',
            paddingBottom: 28,
          },
          title: {
            fontSize: 22,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 6,
            textAlign: 'center',
          },
          subtitle: {
            fontSize: 13,
            color: _tc.textSecondary,
            lineHeight: 19,
            textAlign: 'center',
            marginBottom: 16,
            paddingHorizontal: 10,
          },
          cameraContainer: {
            justifyContent: 'center',
            alignItems: 'center',
            width: '100%',
            marginBottom: 16,
          },
          cameraFrame: {
            width: Math.min(width * 0.64, 240),
            height: Math.min(width * 0.82, 300),
            borderRadius: 120,
            borderWidth: 2,
            borderColor: _tc.border,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: _tc.surface,
            position: 'relative',
            overflow: 'hidden',
          },
          selfieImage: {
            width: '100%',
            height: '100%',
          },
          cameraFrameSuccess: {
            borderColor: _tc.success,
          },
          cornerMarker: {
            position: 'absolute',
            width: 20,
            height: 20,
            borderColor: _tc.primary,
          },
          cornerTL: {
            top: -2,
            left: 40,
            borderTopWidth: 3,
            borderLeftWidth: 3,
          },
          cornerTR: {
            top: -2,
            right: 40,
            borderTopWidth: 3,
            borderRightWidth: 3,
          },
          cornerBL: {
            bottom: -2,
            left: 40,
            borderBottomWidth: 3,
            borderLeftWidth: 3,
          },
          cornerBR: {
            bottom: -2,
            right: 40,
            borderBottomWidth: 3,
            borderRightWidth: 3,
          },
          tipsBox: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: _tc.surface,
            padding: 16,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.border,
            width: '100%',
            marginBottom: 18,
          },
          tipsText: {
            fontSize: 13,
            color: _tc.textSecondary,
            flex: 1,
            lineHeight: 18,
          },
          bottomBar: {
            width: '100%',
            alignItems: 'center',
          },
          captureBtn: {
            width: 72,
            height: 72,
            borderRadius: 36,
            borderWidth: 4,
            borderColor: _tc.primary,
            alignItems: 'center',
            justifyContent: 'center',
          },
          captureInnerBtn: {
            width: 54,
            height: 54,
            borderRadius: 27,
            backgroundColor: _tc.primary,
          },
          actionRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 16,
            width: '100%',
          },
          retakeBtn: {
            flex: 1,
            paddingVertical: 16,
            borderRadius: 100,
            borderWidth: 1,
            borderColor: _tc.border,
            alignItems: 'center',
            justifyContent: 'center',
          },
          retakeBtnText: {
            color: _tc.textPrimary,
            fontSize: 16,
            fontWeight: '600',
          },
          confirmBtn: {
            flex: 2,
            flexDirection: 'row',
            paddingVertical: 16,
            borderRadius: 100,
            backgroundColor: _tc.primary,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          },
          confirmBtnText: {
            color: _tc.background,
            fontSize: 16,
            fontWeight: '600',
          },
        });
