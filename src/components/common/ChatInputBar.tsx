import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  View, Text, StyleSheet, TouchableOpacity, 
  TextInput, Modal, Platform, Alert, ActivityIndicator
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import apiClient from '../../services/api/apiClient';
import { profileApi, bookingApi } from '../../services/api';
import { extractErrorMessage } from '../../utils/errorHandler';

interface ChatInputBarProps {
  onSend: (text: string, attachmentUrl?: string, attachmentType?: string) => void;
}

export const ChatInputBar: React.FC<ChatInputBarProps> = ({ onSend }) => {
  const { t } = useTranslation('common');
  const insets = useSafeAreaInsets();
  const [inputText, setInputText] = useState('');
  const [isAttachmentMenuVisible, setAttachmentMenuVisible] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const handleSend = (text: string) => {
    if (!text.trim() || isUploading) return;
    onSend(text.trim());
    setInputText('');
  };

  const handleUploadAsset = async (
    mode: 'camera' | 'photo' | 'media',
    fallbackLabel: string,
  ) => {
    setAttachmentMenuVisible(false);
    if (isUploading) return;
    try {
      const pickerRes =
        mode === 'camera'
          ? await launchCamera({ mediaType: 'photo', quality: 0.8 })
          : await launchImageLibrary({
              mediaType: mode === 'media' ? 'mixed' : 'photo',
              quality: 0.8,
            });
      if (pickerRes.didCancel || !pickerRes.assets?.[0]?.uri) return;
      const asset = pickerRes.assets[0];
      setIsUploading(true);
      const formData = new FormData();
      const mimeType = asset.type || 'image/jpeg';
      const defaultExt = mimeType.includes('video') ? 'mp4' : 'jpg';
      formData.append('file', {
        uri: asset.uri,
        name: asset.fileName || `chat_${Date.now()}.${defaultExt}`,
        type: mimeType,
      } as unknown as Blob);
      const res = await apiClient.post<{ url?: string; filename?: string }>(
        '/uploads',
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      const fileUrl =
        res?.data?.url ||
        (res?.data?.filename ? `/uploads/public/${res.data.filename}` : undefined);
      if (!fileUrl) {
        Alert.alert('Upload Failed', 'Could not upload file. Please try again.');
        return;
      }
      const attachmentType = mimeType.startsWith('video/')
        ? 'video'
        : mimeType.startsWith('image/')
          ? 'image'
          : 'file';
      onSend(fallbackLabel, fileUrl, attachmentType);
    } catch (err) {
      Alert.alert('Upload Failed', extractErrorMessage(err));
    } finally {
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
        <View style={styles.inputContainer}>
          <TouchableOpacity 
            style={styles.attachBtn}
            onPress={() => setAttachmentMenuVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={t('a11yOpenAttachmentMenu', 'Open attachment menu')}
          >
            <Icon name="plus" size={24} color={theme.colors.textSecondary} />
          </TouchableOpacity>
          <TextInput 
            style={styles.textInput}
            placeholder={t('chatInput.placeholder', 'Message...')}
            placeholderTextColor={theme.colors.textSecondary}
            value={inputText}
            onChangeText={setInputText}
            multiline
            onSubmitEditing={() => handleSend(inputText)}
          />
          {isUploading ? (
            <View style={styles.attachBtn}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
            </View>
          ) : inputText.trim().length > 0 ? (
            <TouchableOpacity style={styles.sendBtn} onPress={() => handleSend(inputText)} accessibilityRole="button" accessibilityLabel={t('a11ySendMessage', 'Send message')}>
              <Icon name="send" size={20} color={theme.colors.background} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity 
              style={styles.attachBtn}
              onPress={() => handleUploadAsset('camera', t('chatInput.sentCamera', '📷 Sent a photo'))}
              accessibilityRole="button"
              accessibilityLabel={t('a11yOpenCamera', 'Open camera')}
            >
              <Icon name="camera-outline" size={24} color={theme.colors.textSecondary} />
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
                  <Icon name="camera" size={28} color={theme.colors.primary} />
                </View>
                <Text style={styles.attachLabel}>{t('chatInput.camera', 'Camera')}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.attachItem} onPress={() => handleUploadAsset('photo', t('chatInput.sentPhoto', '🖼️ Sent an image'))} accessibilityRole="button" accessibilityLabel={t('a11yChoosePhoto', 'Choose photo')}>
                <View style={[styles.attachIconWrap, { backgroundColor: 'rgba(212,175,55,0.1)' }]}>
                  <Icon name="image" size={28} color={theme.colors.primary} />
                </View>
                <Text style={styles.attachLabel}>{t('chatInput.photo', 'Photo')}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.attachItem} onPress={() => handleUploadAsset('media', t('chatInput.sentMedia', '🎞️ Sent media'))} accessibilityRole="button" accessibilityLabel={t('a11yAttachMedia', 'Attach photo or video')}>
                <View style={[styles.attachIconWrap, { backgroundColor: 'rgba(212,175,55,0.1)' }]}>
                  <Icon name="video-image" size={28} color={theme.colors.primary} />
                </View>
                <Text style={styles.attachLabel}>{t('chatInput.media', 'Media')}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.attachItem} onPress={handleShareLocation} accessibilityRole="button" accessibilityLabel={t('a11yShareLocation', 'Share location')}>
                <View style={[styles.attachIconWrap, { backgroundColor: 'rgba(212,175,55,0.1)' }]}>
                  <Icon name="map-marker" size={28} color={theme.colors.primary} />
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

const styles = StyleSheet.create({
  inputSafeArea: { backgroundColor: theme.colors.surface },
  inputContainer: { 
    flexDirection: 'row', alignItems: 'center', 
    paddingHorizontal: 8, paddingVertical: 10, 
    backgroundColor: theme.colors.surface,
  },
  attachBtn: { padding: 8, justifyContent: 'center', alignItems: 'center' },
  textInput: { 
    flex: 1, minHeight: 40, maxHeight: 100, 
    backgroundColor: theme.colors.background, 
    borderRadius: 20, 
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, 
    color: theme.colors.textPrimary, fontSize: 15, 
    marginHorizontal: 8,
    borderWidth: 1,
    borderColor: theme.colors.border
  },
  sendBtn: { 
    width: 40, height: 40, borderRadius: 20, 
    backgroundColor: theme.colors.primary, 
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
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
  },
  sheetHandle: {
    width: 40, height: 4, borderRadius: 2, 
    backgroundColor: theme.colors.border, 
    alignSelf: 'center', marginBottom: 16
  },
  sheetTitle: {
    fontSize: 16, fontWeight: 'bold', 
    color: theme.colors.textPrimary, 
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
    color: theme.colors.textPrimary, 
    textAlign: 'center',
    fontWeight: '500'
  },
});
