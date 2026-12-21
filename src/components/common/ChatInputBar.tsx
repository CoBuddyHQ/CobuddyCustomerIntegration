import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  View, Text, StyleSheet, TouchableOpacity, 
  TextInput, Modal, Platform, Alert, ActivityIndicator, Image
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import apiClient from '../../services/api/apiClient';
import { profileApi, bookingApi } from '../../services/api';
import { extractErrorMessage } from '../../utils/errorHandler';
import { getPhotoUploadOptions, requestPickerPermission } from '../../utils/mediaPicker';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

interface PendingMediaPreview {
  uri: string;
  name: string;
  mimeType: string;
  fallbackLabel: string;
  status: 'uploading' | 'sending' | 'sent' | 'failed';
  errorMessage?: string;
}

interface ChatInputBarProps {
  onSend: (text: string, attachmentUrl?: string, attachmentType?: string) => Promise<void> | void;
}

export const ChatInputBar: React.FC<ChatInputBarProps> = ({ onSend }) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('common');
  const insets = useSafeAreaInsets();
  const [inputText, setInputText] = useState('');
  const [isAttachmentMenuVisible, setAttachmentMenuVisible] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<PendingMediaPreview | null>(null);
  const lastSendRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  const handleSend = (text: string) => {
    const clean = text.trim();
    if (!clean || isUploading) return;
    const now = Date.now();
    // Synchronous double-tap guard so rapid taps or enter-key bounce never fire duplicate sends
    if (lastSendRef.current.text === clean && now - lastSendRef.current.at < 500) {
      return;
    }
    lastSendRef.current = { text: clean, at: now };
    setInputText('');
    onSend(clean);
  };

  const performUpload = async (media: PendingMediaPreview) => {
    setIsUploading(true);
    setPendingMedia({ ...media, status: 'uploading', errorMessage: undefined });
    try {
      const formData = new FormData();
      formData.append('file', {
        uri: media.uri,
        name: media.name,
        type: media.mimeType,
      } as unknown as Blob);
      // Do NOT set bare Content-Type header — customerApiClient removes it so RN XHR injects boundary
      const res = await apiClient.post<{ url?: string; filename?: string }>('/uploads', formData, {
        timeout: 60_000,
      });
      const fileUrl =
        res?.data?.url ||
        (res?.data?.filename ? `/uploads/public/${res.data.filename}` : undefined);
      if (!fileUrl) {
        throw new Error('Server did not return uploaded file URL');
      }
      const attachmentType = media.mimeType.startsWith('video/')
        ? 'video'
        : media.mimeType.startsWith('image/')
          ? 'image'
          : 'file';
      const caption = inputText.trim();
      setPendingMedia({ ...media, status: 'sending', errorMessage: undefined });
      await Promise.resolve(onSend(caption || media.fallbackLabel, fileUrl, attachmentType));
      if (caption) {
        setInputText('');
      }
      setPendingMedia({ ...media, status: 'sent', errorMessage: undefined });
      setTimeout(() => {
        setPendingMedia((cur) => (cur?.status === 'sent' && cur?.uri === media.uri ? null : cur));
      }, 1600);
    } catch (err) {
      const errMsg = extractErrorMessage(err);
      setPendingMedia({ ...media, status: 'failed', errorMessage: errMsg });
      Alert.alert('Upload Failed', errMsg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleUploadAsset = async (
    mode: 'camera' | 'photo' | 'media',
    fallbackLabel: string,
  ) => {
    setAttachmentMenuVisible(false);
    if (isUploading) return;
    try {
      const useAndroidSystemPhotoPicker =
        mode === 'photo' && Platform.OS === 'android' && Number(Platform.Version) >= 33;
      if (!useAndroidSystemPhotoPicker) {
        const permissionMode = mode === 'camera' ? 'camera' : 'gallery';
        const hasPermission = await requestPickerPermission(
          permissionMode,
          mode === 'media' ? 'mixed' : 'photo',
        );
        if (!hasPermission) return;
      }

      const photoOptions = await getPhotoUploadOptions();
      const pickerRes =
        mode === 'camera'
          ? await launchCamera({ mediaType: 'photo', ...photoOptions })
          : await launchImageLibrary({
              mediaType: mode === 'media' ? 'mixed' : 'photo',
              ...photoOptions,
            });
      if (pickerRes.didCancel || !pickerRes.assets?.[0]?.uri) return;
      if (pickerRes.errorCode) {
        Alert.alert('Media Error', pickerRes.errorMessage || 'Unable to access selected file.');
        return;
      }
      const asset = pickerRes.assets[0];
      const rawMime = String(asset.type || 'image/jpeg').trim().toLowerCase();
      if (rawMime.includes('heic') || rawMime.includes('heif')) {
        Alert.alert('Unsupported Format', 'Please choose a JPG, PNG, or WebP photo.');
        return;
      }
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const defaultExt = mimeType.includes('video')
        ? mimeType.includes('quicktime') ? 'mov' : 'mp4'
        : mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
      const rawName = (asset.fileName || '').trim();
      const safeName = /\.(jpg|jpeg|jfif|png|webp|mp4|mov)$/i.test(rawName)
        ? rawName
        : `chat_${Date.now()}.${defaultExt}`;
      const media: PendingMediaPreview = {
        uri: asset.uri!,
        name: safeName,
        mimeType,
        fallbackLabel,
        status: 'uploading',
      };
      await performUpload(media);
    } catch (err) {
      Alert.alert('Upload Failed', extractErrorMessage(err));
      setIsUploading(false);
    }
  };

  const handleShareLocation = async () => {
    setAttachmentMenuVisible(false);
    if (isUploading) return;
    setIsUploading(true);
    try {
      const [bookings, prof] = await Promise.all([
        bookingApi.listBookings().catch(() => [] as any[]),
        profileApi.getProfile().catch(() => null),
      ]);
      const activeBooking = Array.isArray(bookings)
        ? bookings.find((b: any) =>
            ['accepted', 'in_progress', 'active', 'pending'].includes(
              String(b.status || '').toLowerCase(),
            ),
          )
        : null;
      const venueLabel =
        activeBooking?.venueName ||
        (typeof activeBooking?.venue === 'object'
          ? activeBooking?.venue?.name
          : activeBooking?.venue);
      const locationLabel = venueLabel
        ? `📍 Meetup Venue: ${venueLabel}`
        : prof?.city
          ? `📍 City: ${prof.city}`
          : '';
      if (!locationLabel) {
        Alert.alert(
          t('chatInput.locationUnavailableTitle', 'Location Unavailable'),
          t(
            'chatInput.locationUnavailableMsg',
            'Please set your city in Location Settings or select a booking venue first.',
          ),
        );
        return;
      }
      onSend(locationLabel);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      <SafeAreaView edges={['bottom']} style={styles.inputSafeArea}>
        {pendingMedia && (
          <View style={styles.pendingBanner}>
            <Image source={{ uri: pendingMedia.uri }} style={styles.pendingThumb} resizeMode="cover" />
            <View style={{ flex: 1 }}>
              <Text style={styles.pendingTitle} numberOfLines={1}>
                {pendingMedia.status === 'uploading'
                  ? 'Uploading photo...'
                  : pendingMedia.status === 'sending'
                    ? 'Sending message...'
                    : pendingMedia.status === 'sent'
                      ? 'Photo sent'
                      : 'Upload failed'}
              </Text>
              <Text style={styles.pendingSub} numberOfLines={1}>
                {pendingMedia.status === 'uploading'
                  ? 'Uploading image to server'
                  : pendingMedia.status === 'sending'
                    ? 'Uploaded — delivering message to chat'
                    : pendingMedia.status === 'sent'
                      ? 'Message delivered to chat'
                      : pendingMedia.errorMessage || 'Tap retry to upload again'}
              </Text>
            </View>
            {pendingMedia.status === 'uploading' || pendingMedia.status === 'sending' ? (
              <ActivityIndicator size="small" color={_tc.primary} />
            ) : pendingMedia.status === 'sent' ? (
              <Icon name="check-circle" size={20} color="#22C55E" />
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TouchableOpacity
                  style={styles.retryPill}
                  onPress={() => void performUpload(pendingMedia)}
                  accessibilityRole="button"
                  accessibilityLabel="Retry upload"
                >
                  <Text style={styles.retryPillText}>Retry</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setPendingMedia(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel failed upload"
                >
                  <Icon name="close" size={18} color={_tc.textSecondary} />
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
        <View style={styles.inputContainer}>
          <TouchableOpacity 
            style={styles.attachBtn}
            onPress={() => setAttachmentMenuVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={t('a11yOpenAttachmentMenu', 'Open attachment menu')}
          >
            <Icon name="plus" size={24} color={_tc.textSecondary} />
          </TouchableOpacity>
          <TextInput 
            style={styles.textInput}
            placeholder={t('chatInput.placeholder', 'Message...')}
            placeholderTextColor={_tc.textSecondary}
            value={inputText}
            onChangeText={setInputText}
            multiline
          />
          {isUploading ? (
            <View style={styles.attachBtn}>
              <ActivityIndicator size="small" color={_tc.primary} />
            </View>
          ) : inputText.trim().length > 0 ? (
            <TouchableOpacity style={styles.sendBtn} onPress={() => handleSend(inputText)} accessibilityRole="button" accessibilityLabel={t('a11ySendMessage', 'Send message')}>
              <Icon name="send" size={20} color={_tc.background} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity 
              style={styles.attachBtn}
              onPress={() => handleUploadAsset('camera', t('chatInput.sentCamera', '📷 Sent a photo'))}
              accessibilityRole="button"
              accessibilityLabel={t('a11yOpenCamera', 'Open camera')}
            >
              <Icon name="camera-outline" size={24} color={_tc.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </SafeAreaView>

      {/* ── Polished Attachment Menu (Bottom Sheet) ── */}
      <Modal
        visible={isAttachmentMenuVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setAttachmentMenuVisible(false)}
      >
        <TouchableOpacity 
          style={styles.modalOverlay} 
          activeOpacity={1} 
          onPress={() => setAttachmentMenuVisible(false)}
          accessibilityRole="button"
          accessibilityLabel={t('a11yCloseAttachmentMenu', 'Close attachment menu')}
        >
          <View style={[styles.attachmentSheet, { paddingBottom: Math.max(insets.bottom, 24) }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{t('chatInput.shareContent', 'Share Content')}</Text>
            
            <View style={styles.attachmentGrid}>
              
              <TouchableOpacity style={styles.attachItem} onPress={() => handleUploadAsset('camera', t('chatInput.sentCamera', '📷 Sent a photo'))} accessibilityRole="button" accessibilityLabel={t('a11yTakePhoto', 'Take photo')}>
                <View style={[styles.attachIconWrap, { backgroundColor: 'rgba(212,175,55,0.1)' }]}>
                  <Icon name="camera" size={28} color={_tc.primary} />
                </View>
                <Text style={styles.attachLabel}>{t('chatInput.camera', 'Camera')}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.attachItem} onPress={() => handleUploadAsset('photo', t('chatInput.sentPhoto', '🖼️ Sent an image'))} accessibilityRole="button" accessibilityLabel={t('a11yChoosePhoto', 'Choose photo')}>
                <View style={[styles.attachIconWrap, { backgroundColor: 'rgba(212,175,55,0.1)' }]}>
                  <Icon name="image" size={28} color={_tc.primary} />
                </View>
                <Text style={styles.attachLabel}>{t('chatInput.photo', 'Photo')}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.attachItem} onPress={() => handleUploadAsset('media', t('chatInput.sentMedia', '🎞️ Sent media'))} accessibilityRole="button" accessibilityLabel={t('a11yAttachMedia', 'Attach photo or video')}>
                <View style={[styles.attachIconWrap, { backgroundColor: 'rgba(212,175,55,0.1)' }]}>
                  <Icon name="video-image" size={28} color={_tc.primary} />
                </View>
                <Text style={styles.attachLabel}>{t('chatInput.media', 'Media')}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.attachItem} onPress={handleShareLocation} accessibilityRole="button" accessibilityLabel={t('a11yShareLocation', 'Share location')}>
                <View style={[styles.attachIconWrap, { backgroundColor: 'rgba(212,175,55,0.1)' }]}>
                  <Icon name="map-marker" size={28} color={_tc.primary} />
                </View>
                <Text style={styles.attachLabel}>{t('chatInput.location', 'Location')}</Text>
              </TouchableOpacity>

            </View>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          inputSafeArea: { backgroundColor: _tc.surface },
          pendingBanner: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingHorizontal: 14,
            paddingVertical: 8,
            backgroundColor: 'rgba(212,175,55,0.08)',
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: _tc.border,
          },
          pendingThumb: {
            width: 40,
            height: 40,
            borderRadius: 8,
            backgroundColor: _tc.background,
          },
          pendingTitle: { fontSize: 12, fontWeight: '700', color: _tc.textPrimary },
          pendingSub: { fontSize: 11, color: _tc.textSecondary },
          retryPill: {
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 12,
            backgroundColor: _tc.primary,
          },
          retryPillText: { fontSize: 11, fontWeight: '700', color: _tc.background },
          inputContainer: { 
            flexDirection: 'row', alignItems: 'center', 
            paddingHorizontal: 8, paddingVertical: 10, 
            backgroundColor: _tc.surface,
          },
          attachBtn: { padding: 8, justifyContent: 'center', alignItems: 'center' },
          textInput: { 
            flex: 1, minHeight: 40, maxHeight: 100, 
            backgroundColor: _tc.background, 
            borderRadius: 20, 
            paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, 
            color: _tc.textPrimary, fontSize: 15, 
            marginHorizontal: 8,
            borderWidth: 1,
            borderColor: _tc.border
          },
          sendBtn: { 
            width: 40, height: 40, borderRadius: 20, 
            backgroundColor: _tc.primary, 
            justifyContent: 'center', alignItems: 'center',
            marginRight: 4
          },

          // Attachment Menu
          modalOverlay: {
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.5)',
            justifyContent: 'flex-end',
          },
          attachmentSheet: {
            backgroundColor: _tc.surface,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: 24,
            paddingBottom: Platform.OS === 'ios' ? 40 : 24,
          },
          sheetHandle: {
            width: 40, height: 4, borderRadius: 2, 
            backgroundColor: _tc.border, 
            alignSelf: 'center', marginBottom: 16
          },
          sheetTitle: {
            fontSize: 16, fontWeight: 'bold', 
            color: _tc.textPrimary, 
            marginBottom: 24, textAlign: 'center'
          },
          attachmentGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 16,
          },
          attachItem: {
            width: '22%',
            alignItems: 'center',
            marginBottom: 8,
          },
          attachIconWrap: {
            width: 60, height: 60, 
            borderRadius: 30, 
            justifyContent: 'center', alignItems: 'center',
            marginBottom: 8
          },
          attachLabel: {
            fontSize: 12, 
            color: _tc.textPrimary, 
            textAlign: 'center',
            fontWeight: '500'
          },
        });
