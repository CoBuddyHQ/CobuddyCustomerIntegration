/**
 * CoBuddy Customer App — Media Picker Utility
 * Encapsulates react-native-image-picker + Android/iOS permissions.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, PermissionsAndroid, Alert, Linking } from 'react-native';
import {
  launchCamera,
  launchImageLibrary,
  MediaType,
  PhotoQuality,
  ImagePickerResponse,
} from 'react-native-image-picker';

export interface PickedMedia {
  uri: string;
  type?: string;
  name?: string;
  fileSize?: number;
}

export type PickerMode = 'camera' | 'gallery';

const getPermissionsForMode = (mode: PickerMode, mediaType: MediaType = 'photo'): string[] => {
  if (mode === 'camera') return [PermissionsAndroid.PERMISSIONS.CAMERA];
  if (Number(Platform.Version) < 33) {
    return [PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE];
  }
  const P = PermissionsAndroid.PERMISSIONS as Record<string, string>;
  if (mediaType === 'video' && P.READ_MEDIA_VIDEO) {
    return [P.READ_MEDIA_VIDEO];
  }
  if (mediaType === 'mixed' && P.READ_MEDIA_VIDEO) {
    return [P.READ_MEDIA_IMAGES, P.READ_MEDIA_VIDEO];
  }
  return [P.READ_MEDIA_IMAGES];
};

async function isGalleryPermissionGranted(perms: string[], mediaType: MediaType = 'photo'): Promise<boolean> {
  const checks = await Promise.all(perms.map((p) => PermissionsAndroid.check(p as any).catch(() => false)));
  if (checks.every(Boolean)) return true;
  const P = PermissionsAndroid.PERMISSIONS as Record<string, string>;
  if (Number(Platform.Version) >= 34 && mediaType !== 'video' && P.READ_MEDIA_VISUAL_USER_SELECTED) {
    return await PermissionsAndroid.check(P.READ_MEDIA_VISUAL_USER_SELECTED as any).catch(() => false);
  }
  return false;
}

export async function requestPickerPermission(
  mode: PickerMode,
  mediaType: MediaType = 'photo',
): Promise<boolean> {
  if (Platform.OS !== 'android') return true;

  try {
    const perms = getPermissionsForMode(mode, mediaType);
    const alreadyGranted =
      mode === 'camera'
        ? await PermissionsAndroid.check(perms[0] as any)
        : await isGalleryPermissionGranted(perms, mediaType);
    if (alreadyGranted) return true;

    const isCamera = mode === 'camera';
    const P = PermissionsAndroid.PERMISSIONS as Record<string, string>;
    let allGranted = false;
    let permanentlyDenied = false;

    if (perms.length === 1) {
      const result = await PermissionsAndroid.request(perms[0] as any, {
        title: isCamera ? 'Camera Permission' : 'Photos & Media Permission',
        message: isCamera
          ? 'CoBuddy needs camera access to take a clear photo.'
          : 'CoBuddy needs access to your photos so you can select images or videos.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      });
      if (result === PermissionsAndroid.RESULTS.GRANTED) {
        allGranted = true;
      } else if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        permanentlyDenied = true;
      }
    } else {
      const results = await PermissionsAndroid.requestMultiple(perms as any);
      allGranted = perms.every((p) => (results as any)[p] === PermissionsAndroid.RESULTS.GRANTED);
      permanentlyDenied = perms.some(
        (p) => (results as any)[p] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
      );
    }

    if (!allGranted && !isCamera && Number(Platform.Version) >= 34 && P.READ_MEDIA_VISUAL_USER_SELECTED) {
      allGranted = await PermissionsAndroid.check(P.READ_MEDIA_VISUAL_USER_SELECTED as any).catch(() => false);
    }
    if (allGranted) return true;

    if (permanentlyDenied) {
      Alert.alert(
        'Permission Required',
        `CoBuddy needs ${isCamera ? 'Camera' : 'Photos & Media'} permission. Enable it in Settings to continue.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
        ],
      );
    } else {
      Alert.alert(
        `${isCamera ? 'Camera' : 'Photos'} Permission Denied`,
        `Please allow ${isCamera ? 'Camera' : 'Photos & Media'} access when prompted so you can attach a file.`,
        [{ text: 'OK' }],
      );
    }
    return false;
  } catch {
    return false;
  }
}

export const UPLOAD_QUALITY_KEY = '@cobuddy_media_quality';

export async function getPhotoUploadOptions(fallbackQuality: PhotoQuality = 0.8) {
  let quality: PhotoQuality = fallbackQuality;
  let maxDimension = 1600;
  try {
    const savedQuality = await AsyncStorage.getItem(UPLOAD_QUALITY_KEY);
    if (savedQuality === 'Data Saver') {
      quality = 0.6;
      maxDimension = 1024;
    } else if (savedQuality === 'High Quality') {
      quality = 0.9;
      maxDimension = 2048;
    } else if (savedQuality === 'Standard') {
      quality = 0.8;
    }
  } catch {
    // Preserve the caller's fallback if settings storage is unavailable.
  }
  return { quality, maxWidth: maxDimension, maxHeight: maxDimension };
}

export async function pickMedia(
  mode: PickerMode,
  options?: {
    mediaType?: MediaType;
    quality?: PhotoQuality;
    videoQuality?: 'low' | 'medium' | 'high';
    durationLimit?: number;
    cameraType?: 'front' | 'back';
    saveToPhotos?: boolean;
  },
): Promise<PickedMedia | null> {
  const requestedMediaType = options?.mediaType ?? ('photo' as MediaType);
  // Android 13+ (API 33+) uses the system Photo Picker for photo selection without storage permission prompts.
  const useAndroidSystemPhotoPicker =
    mode === 'gallery' &&
    Platform.OS === 'android' &&
    Number(Platform.Version) >= 33 &&
    requestedMediaType === 'photo';
  if (!useAndroidSystemPhotoPicker) {
    const granted = await requestPickerPermission(mode, requestedMediaType);
    if (!granted) return null;
  }

  const pickerOptions = {
    mediaType: requestedMediaType,
    ...(await getPhotoUploadOptions(options?.quality)),
    videoQuality: options?.videoQuality ?? 'medium',
    durationLimit: options?.durationLimit ?? 15,
    cameraType: options?.cameraType ?? 'back',
    saveToPhotos: options?.saveToPhotos ?? false,
    includeBase64: false,
  };

  try {
    const response: ImagePickerResponse =
      mode === 'camera'
        ? await launchCamera(pickerOptions)
        : await launchImageLibrary(pickerOptions);

    if (response.didCancel) return null;
    if (response.errorCode) {
      Alert.alert('Error', response.errorMessage || 'Failed to select media');
      return null;
    }

    const asset = response.assets?.[0];
    if (!asset || !asset.uri) return null;

    const rawMime = String(asset.type || '').trim().toLowerCase();
    const isVideo = requestedMediaType === 'video' || rawMime.startsWith('video/');
    if (!isVideo && (rawMime.includes('heic') || rawMime.includes('heif'))) {
      Alert.alert('Unsupported Format', 'Please choose a JPG, PNG, or WebP photo (HEIC is not supported yet).');
      return null;
    }
    const mime =
      rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime || (isVideo ? 'video/mp4' : 'image/jpeg');
    const ext =
      mime === 'image/png'
        ? '.png'
        : mime === 'image/webp'
          ? '.webp'
          : isVideo
            ? mime.includes('quicktime') ? '.mov' : '.mp4'
            : '.jpg';
    const rawName = (asset.fileName || '').trim();
    const lowerName = rawName.toLowerCase();
    const hasAllowedExt = /\.(jpg|jpeg|jfif|png|webp|mp4|mov)$/.test(lowerName);
    const normalizedName = hasAllowedExt ? rawName : `upload_${Date.now()}${ext}`;

    return {
      uri: asset.uri,
      type: mime,
      name: normalizedName,
      fileSize: asset.fileSize,
    };
  } catch (err: any) {
    Alert.alert('Error', err?.message || 'Failed to open media picker');
    return null;
  }
}


export interface FrontSelfieCaptureResult {
  asset: PickedMedia | null;
  cancelled: boolean;
  permissionDenied: boolean;
  frontCameraUnavailable: boolean;
  error?: string;
}

/**
 * Strictly requests the front-facing selfie camera for KYC verification.
 * - Never falls back to the rear camera if the front camera is unavailable.
 * - Never saves biometric selfies to the device gallery (saveToPhotos: false).
 * - Never returns base64 strings (includeBase64: false).
 */
export async function captureFrontSelfie(options?: {
  quality?: PhotoQuality;
}): Promise<FrontSelfieCaptureResult> {
  const granted = await requestPickerPermission('camera', 'photo');
  if (!granted) {
    return {
      asset: null,
      cancelled: false,
      permissionDenied: true,
      frontCameraUnavailable: false,
      error: 'Camera permission is required to capture a live front-camera selfie.',
    };
  }

  try {
    const response: ImagePickerResponse = await launchCamera({
      mediaType: 'photo',
      cameraType: 'front',
      quality: options?.quality ?? 0.9,
      maxWidth: 1600,
      maxHeight: 1600,
      saveToPhotos: false,
      includeBase64: false,
    });

    if (response.didCancel) {
      return {
        asset: null,
        cancelled: true,
        permissionDenied: false,
        frontCameraUnavailable: false,
      };
    }

    if (response.errorCode) {
      const isUnavailable =
        response.errorCode === 'camera_unavailable' ||
        /front|camera.*unavailable|no camera/i.test(String(response.errorMessage || ''));
      return {
        asset: null,
        cancelled: false,
        permissionDenied: response.errorCode === 'permission',
        frontCameraUnavailable: isUnavailable,
        error: isUnavailable
          ? 'Front-facing camera is unavailable on this device. Rear camera fallback is disabled for identity verification.'
          : response.errorMessage || 'Could not capture front-camera selfie. Please retry.',
      };
    }

    const asset = response.assets?.[0];
    if (!asset?.uri) {
      return {
        asset: null,
        cancelled: false,
        permissionDenied: false,
        frontCameraUnavailable: false,
        error: 'Camera did not return a valid image. Please retry.',
      };
    }

    const rawMime = String(asset.type || '').trim().toLowerCase();
    if (rawMime.includes('heic') || rawMime.includes('heif')) {
      return {
        asset: null,
        cancelled: false,
        permissionDenied: false,
        frontCameraUnavailable: false,
        error: 'Unsupported selfie format (HEIC). Please configure camera output to JPEG.',
      };
    }

    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime || 'image/jpeg';
    const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
    const rawName = (asset.fileName || '').trim();
    const name = /\.(jpg|jpeg|jfif|png|webp)$/i.test(rawName)
      ? rawName
      : `selfie_${Date.now()}${ext}`;

    return {
      asset: {
        uri: asset.uri,
        type: mime,
        name,
        fileSize: asset.fileSize,
      },
      cancelled: false,
      permissionDenied: false,
      frontCameraUnavailable: false,
    };
  } catch (err: any) {
    return {
      asset: null,
      cancelled: false,
      permissionDenied: false,
      frontCameraUnavailable: /unavailable|no camera/i.test(String(err?.message || '')),
      error:
        'Could not open the front-facing camera. Rear camera fallback is disabled for KYC verification.',
    };
  }
}
