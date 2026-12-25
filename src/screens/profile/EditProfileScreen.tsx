import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useAdminValues } from '../../config/adminValues';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { AppBottomSheet } from '../../components/ui/AppBottomSheet';
import { accountApi, CUSTOMER_BASE_URL, profileApi, TokenStorage } from '../../services/api';
import { extractErrorDetails } from '../../utils/errorHandler';
import { resolveMediaUrl } from '../../utils/chatMedia';
import { pickMedia, PickerMode } from '../../utils/mediaPicker';
import { queryClient } from '../../services/serverState/queryClient';
import {
  clearPendingProfileEdit,
  getPendingProfileEdit,
  PendingProfileEdit,
  savePendingProfileEdit,
} from '../../services/pendingProfileEdits';
import { consumeEditProfilePickerResult } from '../../services/editProfilePickerBridge';
import { useAuthStore } from '../../store/slices/authStore';
import { useUserPreferencesStore } from '../../store/slices/userPreferencesStore';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

interface StagedPhotoPreview {
  uri: string;
  type: string;
  name?: string;
  uploadedUrl?: string;
}

export const EditProfileScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('profile.edit');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'EditProfileScreen'>>();
  const admin = useAdminValues();
  const interestsData = admin.activityCategories;

  const { user, kycStatus, updateUser } = useAuthStore();
  const userId = user?.id;
  const isKycVerified =
    String(kycStatus || user?.kycStatus || '').trim().toLowerCase() === 'verified' ||
    String(kycStatus || user?.kycStatus || '').trim().toLowerCase() === 'approved';

  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [photoUploadError, setPhotoUploadError] = useState<string | null>(null);
  const [stagedPhoto, setStagedPhoto] = useState<StagedPhotoPreview | null>(null);
  const [showPhotoSourceSheet, setShowPhotoSourceSheet] = useState(false);

  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [pendingSync, setPendingSync] = useState<PendingProfileEdit | null>(null);
  const [changeRequests, setChangeRequests] = useState<
    Array<{
      id: string;
      status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
      requestedFields: Record<string, string | number>;
      reason?: string | null;
      reviewNotes?: string | null;
      faceMatchStatus?: string | null;
      createdAt: string;
    }>
  >([]);
  const [showIdentitySheet, setShowIdentitySheet] = useState(false);
  const [reqName, setReqName] = useState('');
  const [reqDob, setReqDob] = useState('');
  const [reqGender, setReqGender] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [isSubmittingChange, setIsSubmittingChange] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [form, setForm] = useState({
    name: '',
    bio: '',
    city: '',
    avatarUrl: resolveMediaUrl(user?.avatar, CUSTOMER_BASE_URL) || '',
    languages: [] as string[],
    langIds: [] as string[],
    interests: [] as { id: string; label: string; icon: string }[],
  });

  const isMountedRef = useRef(true);
  const dirtyFieldsRef = useRef({
    name: false,
    bio: false,
    city: false,
    languages: false,
    interests: false,
    photo: false,
  });
  const serverBaselineRef = useRef<{
    name: string;
    bio: string;
    city: string;
    langIds: string[];
    interests: string[];
    avatarUrl: string;
  } | null>(null);
  const loadedForUserRef = useRef<string | null>(null);
  const fetchInFlightRef = useRef(false);
  const saveLockRef = useRef(false);
  const uploadLockRef = useRef(false);
  const interestsDataRef = useRef(interestsData);
  interestsDataRef.current = interestsData;

  const sameStringArray = (a: string[], b: string[]) => {
    if (a.length !== b.length) return false;
    const sa = [...a].sort();
    const sb = [...b].sort();
    return sa.every((v, idx) => v === sb[idx]);
  };

  const mapInterestItems = useCallback((ids: string[]) => {
    const catalog = interestsDataRef.current || [];
    return ids.map(
      (id: string) =>
        catalog.find((d) => d.id === id || d.label === id) || {
          id,
          label: id,
          icon: 'star',
        },
    );
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const displayedAvatarUri = stagedPhoto?.uri || resolveMediaUrl(form.avatarUrl, CUSTOMER_BASE_URL) || '';
  useEffect(() => {
    setAvatarFailed(false);
  }, [displayedAvatarUri]);

  const loadProfileFromServer = useCallback(
    async (forceReload = false) => {
      const targetKey = userId || '__anon__';
      if (fetchInFlightRef.current) return;
      if (!forceReload && loadedForUserRef.current === targetKey) return;

      fetchInFlightRef.current = true;
      if (loadedForUserRef.current !== targetKey || forceReload) {
        setIsLoadingProfile(true);
      }
      setProfileLoadError(null);

      try {
        const [p, savedPending, reqRes] = await Promise.all([
          profileApi.getProfile(),
          getPendingProfileEdit(userId),
          profileApi.listProfileChangeRequests?.().catch(() => ({ items: [] })) ??
            Promise.resolve({ items: [] }),
        ]);
        if (!isMountedRef.current) return;
        loadedForUserRef.current = targetKey;
        if (Array.isArray(reqRes?.items)) {
          setChangeRequests(reqRes.items);
        }
        if (p) {
          setPendingSync(savedPending);
          const serverName = p.name ?? '';
          const serverBio = p.bio ?? '';
          const serverCity = p.city ?? '';
          const serverLangs = Array.isArray(p.spokenLanguages) ? p.spokenLanguages : [];
          const serverInterests = Array.isArray(p.interests) ? p.interests : [];
          const resolvedServerAvatar =
            resolveMediaUrl(
              p.avatar || (p as any).photoUrl || (p as any).avatarUrl,
              CUSTOMER_BASE_URL,
            ) || '';

          serverBaselineRef.current = {
            name: serverName,
            bio: serverBio,
            city: serverCity,
            langIds: serverLangs,
            interests: serverInterests,
            avatarUrl: resolvedServerAvatar,
          };

          const dirty = dirtyFieldsRef.current;
          const nextName = savedPending?.name ?? serverName;
          const nextBio = savedPending?.bio ?? serverBio;
          const nextCity = savedPending?.city ?? serverCity;
          const nextLangs = savedPending?.langIds || serverLangs;
          const nextInterests = savedPending?.interests || serverInterests;

          // Per-field merge: picking a single field (e.g. city) BEFORE GET finishes
          // must NEVER prevent hydrating name, bio, languages, interests, or avatar.
          setForm((prev) => ({
            ...prev,
            name: !forceReload && dirty.name ? prev.name : nextName,
            bio: !forceReload && dirty.bio ? prev.bio : nextBio,
            city: !forceReload && dirty.city ? prev.city : nextCity,
            avatarUrl: !forceReload && dirty.photo ? prev.avatarUrl : (resolvedServerAvatar || prev.avatarUrl || ''),
            languages: !forceReload && dirty.languages ? prev.languages : nextLangs,
            langIds: !forceReload && dirty.languages ? prev.langIds : nextLangs,
            interests: !forceReload && dirty.interests ? prev.interests : mapInterestItems(nextInterests),
          }));
        }
      } catch (err) {
        if (isMountedRef.current) {
          setProfileLoadError(extractErrorDetails(err).displayText);
        }
      } finally {
        fetchInFlightRef.current = false;
        if (isMountedRef.current) {
          setIsLoadingProfile(false);
        }
      }
    },
    [userId, mapInterestItems],
  );

  useEffect(() => {
    void loadProfileFromServer(false);
  }, [loadProfileFromServer]);

  const applyPickerPatch = useCallback(
    (patch: {
      city?: string;
      languages?: string[];
      langIds?: string[];
      interests?: string[];
    }) => {
      if (!patch.city && !patch.interests && !patch.languages) return;
      if (patch.city) dirtyFieldsRef.current.city = true;
      if (patch.interests) dirtyFieldsRef.current.interests = true;
      if (patch.languages) dirtyFieldsRef.current.languages = true;

      setForm((prev) => ({
        ...prev,
        ...(patch.city ? { city: patch.city } : {}),
        ...(patch.interests ? { interests: mapInterestItems(patch.interests) } : {}),
        ...(patch.languages
          ? {
              languages: patch.languages,
              langIds: patch.langIds || prev.langIds,
            }
          : {}),
      }));
    },
    [mapInterestItems],
  );

  // Consume typed picker results returned via popTo/goBack to THIS exact editor instance.
  useFocusEffect(
    useCallback(() => {
      const bridgePatch = consumeEditProfilePickerResult(userId);
      if (bridgePatch) {
        applyPickerPatch(bridgePatch);
      }
    }, [userId, applyPickerPatch]),
  );

  // Legacy route-param fallback (merges per-field only and clears immediately).
  useEffect(() => {
    const params = route.params;
    if (!params) return;
    const { updatedCity, updatedInterests, updatedLanguages, updatedLangIds } = params;
    if (!updatedCity && !updatedInterests && !updatedLanguages) return;

    applyPickerPatch({
      city: updatedCity,
      interests: updatedInterests,
      languages: updatedLanguages,
      langIds: updatedLangIds,
    });

    navigation.setParams({
      updatedCity: undefined,
      updatedInterests: undefined,
      updatedLanguages: undefined,
      updatedLangIds: undefined,
    } as any);
  }, [
    route.params?.updatedCity,
    route.params?.updatedInterests,
    route.params?.updatedLanguages,
    route.params?.updatedLangIds,
    navigation,
    applyPickerPatch,
  ]);

  const updateForm = (key: 'name' | 'bio' | 'city', value: string) => {
    dirtyFieldsRef.current[key] = true;
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSelectPhotoMode = async (mode: PickerMode) => {
    setShowPhotoSourceSheet(false);
    if (isUploadingPhoto || uploadLockRef.current) return;
    const asset = await pickMedia(mode, { mediaType: 'photo', quality: 0.8 });
    if (!asset?.uri) return;
    dirtyFieldsRef.current.photo = true;
    setPhotoUploadError(null);
    setUploadProgress(0);
    setStagedPhoto({
      uri: asset.uri,
      type: asset.type || 'image/jpeg',
      name: asset.name || 'profile.jpg',
    });
  };

  const handleCancelStagedPhoto = () => {
    if (isUploadingPhoto) return;
    setStagedPhoto(null);
    setPhotoUploadError(null);
    setUploadProgress(0);
  };

  const uploadStagedPhotoNow = async (
    photo: StagedPhotoPreview,
    stageOnly = false,
  ): Promise<string> => {
    if (photo.uploadedUrl) return photo.uploadedUrl;
    if (uploadLockRef.current) {
      throw new Error('Photo upload is already in progress.');
    }
    uploadLockRef.current = true;
    setIsUploadingPhoto(true);
    setUploadProgress(1);
    setPhotoUploadError(null);
    try {
      const res = await profileApi.uploadProfilePhoto(
        photo.uri,
        photo.type || 'image/jpeg',
        (pct) => {
          if (isMountedRef.current) setUploadProgress(pct);
        },
        photo.name,
        stageOnly ? { stageOnly: true } : undefined,
      );
      if (!res?.photoUrl) {
        throw new Error('The Customer Backend did not return a saved photo URL.');
      }
      if (isMountedRef.current) {
        setStagedPhoto((cur) => (cur ? { ...cur, uploadedUrl: res.photoUrl } : cur));
        setUploadProgress(100);
      }
      return res.photoUrl;
    } catch (error) {
      const msg = extractErrorDetails(error).displayText;
      if (isMountedRef.current) {
        setPhotoUploadError(msg);
      }
      throw error;
    } finally {
      uploadLockRef.current = false;
      if (isMountedRef.current) {
        setIsUploadingPhoto(false);
      }
    }
  };

  const handleSave = async () => {
    if (saveLockRef.current || isSaving) return;
    if (profileLoadError || !serverBaselineRef.current) {
      Alert.alert(
        t('errorTitle', 'Profile Not Loaded'),
        'Reload your profile from the server before saving changes.',
      );
      return;
    }

    const baseline = serverBaselineRef.current;
    const dirty = dirtyFieldsRef.current;
    const cleanName = form.name.trim();
    const cleanBio = form.bio.trim();
    const cleanCity = form.city.trim();
    const interestIds = (form.interests || []).map((i) => i.id);
    const interestLabels = (form.interests || []).map((i) => i.label || i.id);

    const nameChanged = !isKycVerified && dirty.name && cleanName !== baseline.name;
    const bioChanged = dirty.bio && cleanBio !== baseline.bio;
    const cityChanged = dirty.city && cleanCity !== baseline.city;
    const interestsChanged =
      dirty.interests &&
      !sameStringArray(interestIds, baseline.interests) &&
      !sameStringArray(interestLabels, baseline.interests);
    const languagesChanged =
      dirty.languages && !sameStringArray(form.langIds || [], baseline.langIds);

    // Validate BEFORE uploading any staged photo or issuing partial writes.
    if (nameChanged && cleanName.length < 2) {
      Alert.alert(
        t('errorTitle', 'Error'),
        t('errorEmptyName', 'Enter a valid display name (at least 2 characters).'),
      );
      return;
    }
    if (cityChanged && /^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(cleanCity)) {
      Alert.alert(
        t('errorTitle', 'Invalid City'),
        'Select a supported city from the list rather than raw coordinates.',
      );
      return;
    }

    if (!stagedPhoto && !nameChanged && !bioChanged && !cityChanged && !interestsChanged && !languagesChanged) {
      Alert.alert(t('noChangesTitle', 'No Changes'), t('noChangesMsg', 'Your profile is already up to date.'));
      return;
    }

    saveLockRef.current = true;
    setIsSaving(true);

    try {
      let nextPhotoUrl: string | undefined;
      let photoQueuedForReview = false;
      if (stagedPhoto) {
        if (isKycVerified && typeof profileApi.createProfileChangeRequest === 'function') {
          const stagedUrl = await uploadStagedPhotoNow(stagedPhoto, true);
          const reqRes = await profileApi.createProfileChangeRequest({
            photoUrl: stagedUrl,
            reason: 'Updated profile photo submitted for verification review.',
          });
          photoQueuedForReview = true;
          if (reqRes?.request) {
            setChangeRequests((prev) => [reqRes.request, ...prev.filter((r) => r.id !== reqRes.request.id)]);
          }
        } else {
          nextPhotoUrl = await uploadStagedPhotoNow(stagedPhoto, false);
        }
      }

      const patchPayload: Record<string, string> = {};
      if (nameChanged) patchPayload.name = cleanName;
      if (bioChanged) patchPayload.bio = cleanBio;
      if (cityChanged) patchPayload.city = cleanCity;
      if (nextPhotoUrl) patchPayload.photoUrl = nextPhotoUrl;

      // PATCH only intentionally modified fields so verified legal name never triggers HTTP 409.
      if (Object.keys(patchPayload).length > 0) {
        await profileApi.updateProfile(patchPayload);
      }

      if (interestsChanged && interestLabels.length > 0) {
        await profileApi.updateInterests(interestLabels);
      }
      if (languagesChanged && form.langIds && form.langIds.length > 0) {
        await accountApi.updateLanguages({ spokenLanguages: form.langIds });
      }

      // Refresh authoritative server profile after save so restarted views agree.
      const freshProfile = await profileApi.getProfile();
      await clearPendingProfileEdit(userId);
      setPendingSync(null);
      dirtyFieldsRef.current = {
        name: false,
        bio: false,
        city: false,
        languages: false,
        interests: false,
        photo: false,
      };
      setStagedPhoto(null);
      setPhotoUploadError(null);
      setUploadProgress(0);

      const finalAvatar =
        resolveMediaUrl(
          freshProfile?.avatar || (freshProfile as any)?.photoUrl || nextPhotoUrl || baseline.avatarUrl,
          CUSTOMER_BASE_URL,
        ) || '';
      const finalName = freshProfile?.name ?? (nameChanged ? cleanName : baseline.name);
      const finalBio = freshProfile?.bio ?? (bioChanged ? cleanBio : baseline.bio);
      const finalCity = freshProfile?.city ?? (cityChanged ? cleanCity : baseline.city);
      const finalLangIds = Array.isArray(freshProfile?.spokenLanguages)
        ? freshProfile.spokenLanguages
        : languagesChanged
          ? form.langIds
          : baseline.langIds;
      const finalInterests = Array.isArray(freshProfile?.interests)
        ? freshProfile.interests
        : interestsChanged
          ? interestLabels
          : baseline.interests;

      serverBaselineRef.current = {
        name: finalName,
        bio: finalBio,
        city: finalCity,
        langIds: finalLangIds,
        interests: finalInterests,
        avatarUrl: finalAvatar,
      };

      setForm((prev) => ({
        ...prev,
        name: finalName,
        bio: finalBio,
        city: finalCity,
        avatarUrl: finalAvatar,
        languages: languagesChanged ? prev.languages : finalLangIds,
        langIds: finalLangIds,
        interests: mapInterestItems(finalInterests),
      }));
      updateUser({
        name: finalName,
        bio: finalBio,
        city: finalCity,
        avatar: finalAvatar || null,
      });
      const currentStoredUser = await TokenStorage.getUser<Record<string, unknown>>().catch(() => null);
      if (currentStoredUser) {
        await TokenStorage.setUser({
          ...currentStoredUser,
          name: finalName,
          bio: finalBio,
          city: finalCity,
          avatar: finalAvatar || null,
        }).catch(() => {});
      }
      if (interestsChanged && interestLabels.length > 0) {
        useUserPreferencesStore.getState().setInterests(interestLabels);
      }
      queryClient.invalidateQueries(['profile']);

      const savedImmediately: string[] = [];
      if (nameChanged) savedImmediately.push('Name');
      if (bioChanged) savedImmediately.push('Bio');
      if (cityChanged) savedImmediately.push('City');
      if (interestsChanged) savedImmediately.push('Interests');
      if (languagesChanged) savedImmediately.push('Languages');
      if (nextPhotoUrl) savedImmediately.push('Photo');

      const summaryMessage = photoQueuedForReview
        ? savedImmediately.length > 0
          ? `Saved immediately: ${savedImmediately.join(', ')}.\n\nPending Review: New profile photo (your previous approved photo stays active until reviewed).`
          : 'New profile photo submitted for review (Pending Review). Your previous approved photo stays active until reviewed.'
        : t('successProfileUpdate', 'Profile updated successfully!');

      Alert.alert(
        photoQueuedForReview ? 'Saved & Pending Review' : t('successTitle', 'Success'),
        summaryMessage,
        [{ text: t('ok', 'OK'), onPress: () => smartGoBack() }],
      );
    } catch (error: unknown) {
      const details = extractErrorDetails(error);
      if (details.isNetworkError || details.isTimeout) {
        const queued = await savePendingProfileEdit(userId, {
          ...(nameChanged ? { name: cleanName } : {}),
          ...(bioChanged ? { bio: cleanBio } : {}),
          ...(cityChanged ? { city: cleanCity } : {}),
          ...(interestsChanged ? { interests: interestLabels } : {}),
          ...(languagesChanged ? { langIds: form.langIds } : {}),
        });
        setPendingSync(queued);
        Alert.alert(
          'Pending Sync',
          `Changes queued locally because the server is unreachable (${details.displayText}). Previous saved photo remains active until synced.`,
        );
      } else {
        Alert.alert(t('errorTitle', 'Unable to save'), details.displayText);
      }
    } finally {
      saveLockRef.current = false;
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  };

  const handleSubmitIdentityChange = async () => {
    if (isSubmittingChange) return;
    const payload: { name?: string; dob?: string; gender?: string; reason?: string } = {};
    if (reqName.trim() && reqName.trim() !== form.name) payload.name = reqName.trim();
    if (reqDob.trim()) payload.dob = reqDob.trim();
    if (reqGender.trim() && reqGender.trim() !== (user?.gender || '')) payload.gender = reqGender.trim();
    if (reqReason.trim()) payload.reason = reqReason.trim();
    if (!payload.name && !payload.dob && !payload.gender) {
      Alert.alert('Re-verification Required', 'Enter at least one updated field (legal name, DOB in DD/MM/YYYY, or gender).');
      return;
    }
    setIsSubmittingChange(true);
    try {
      const res = await profileApi.createProfileChangeRequest(payload);
      if (res?.request) {
        setChangeRequests((prev) => [res.request, ...prev.filter((r) => r.id !== res.request.id)]);
      }
      setShowIdentitySheet(false);
      setReqName('');
      setReqDob('');
      setReqGender('');
      setReqReason('');
      Alert.alert('Pending Review', res?.message || 'Submitted for review. Your current verified identity stays active until approved.');
    } catch (err) {
      Alert.alert('Unable to Submit', extractErrorDetails(err).displayText);
    } finally {
      setIsSubmittingChange(false);
    }
  };

  if (isLoadingProfile) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <ActivityIndicator
          size="large"
          color={_tc.primary}
          style={{ flex: 1, alignSelf: 'center' }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => smartGoBack()}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('title', 'Edit Profile')}</Text>
        <TouchableOpacity
          style={styles.saveHeaderBtn}
          onPress={() => void handleSave()}
          disabled={isSaving || isUploadingPhoto || Boolean(profileLoadError)}
          accessibilityRole="button"
          accessibilityLabel={t('a11ySave', 'Save')}
        >
          <Text
            style={[
              styles.saveHeaderBtnText,
              (isSaving || isUploadingPhoto || Boolean(profileLoadError)) && { opacity: 0.5 },
            ]}
          >
            {isSaving ? 'Saving...' : t('saveBtn', 'Save')}
          </Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {profileLoadError ? (
            <View accessibilityRole="alert" style={styles.errorBanner}>
              <Text style={{ color: _tc.error, fontSize: 13 }}>{profileLoadError}</Text>
              <TouchableOpacity
                onPress={() => void loadProfileFromServer(true)}
                style={{ marginTop: 8 }}
                accessibilityRole="button"
              >
                <Text style={{ color: _tc.primary, fontWeight: '600' }}>
                  Tap to reload profile
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {pendingSync && !profileLoadError ? (
            <View accessibilityRole="alert" style={styles.pendingBanner}>
              <Text style={{ color: _tc.warning, fontWeight: '700', fontSize: 13 }}>
                Pending Server Sync
              </Text>
              <Text style={{ color: _tc.textSecondary, fontSize: 12, marginTop: 4 }}>
                Offline edits saved ({new Date(pendingSync.updatedAt).toLocaleTimeString()}). Tap Save
                to confirm with the server.
              </Text>
            </View>
          ) : null}

          <View style={styles.avatarSection}>
            <View style={styles.avatarWrap}>
              {displayedAvatarUri && !avatarFailed ? (
                <Image
                  source={{ uri: displayedAvatarUri }}
                  onError={() => setAvatarFailed(true)}
                  style={styles.avatar}
                />
              ) : (
                <View
                  style={[
                    styles.avatar,
                    {
                      justifyContent: 'center',
                      alignItems: 'center',
                      backgroundColor: _tc.surface,
                    },
                  ]}
                >
                  <Icon name="account" size={48} color={_tc.textSecondary} />
                </View>
              )}
              <TouchableOpacity
                style={styles.editAvatarBtn}
                onPress={() => setShowPhotoSourceSheet(true)}
                disabled={isUploadingPhoto || isSaving}
                accessibilityRole="button"
                accessibilityLabel={t('a11yCamera', 'Change profile photo')}
              >
                {isUploadingPhoto ? (
                  <ActivityIndicator size="small" color={_tc.surface} />
                ) : (
                  <Icon name="camera" size={16} color={_tc.surface} />
                )}
              </TouchableOpacity>
            </View>

            {stagedPhoto ? (
              <View style={styles.stagedPhotoControls}>
                <Text style={styles.previewBadgeText}>
                  {isUploadingPhoto
                    ? `Uploading photo... ${uploadProgress}%`
                    : stagedPhoto.uploadedUrl
                      ? 'Uploaded — tap Save to update profile'
                      : 'Local preview — tap Save to upload'}
                </Text>
                {isUploadingPhoto ? (
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${uploadProgress}%` }]} />
                  </View>
                ) : null}
                {photoUploadError ? (
                  <Text style={styles.photoErrorText}>{photoUploadError}</Text>
                ) : null}
                <View style={styles.photoActionRow}>
                  {photoUploadError ? (
                    <TouchableOpacity
                      style={styles.photoActionBtn}
                      onPress={() => void uploadStagedPhotoNow(stagedPhoto).catch(() => {})}
                      accessibilityRole="button"
                    >
                      <Text style={styles.photoActionText}>Retry Upload</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={styles.photoActionBtn}
                      onPress={() => setShowPhotoSourceSheet(true)}
                      disabled={isUploadingPhoto || isSaving}
                      accessibilityRole="button"
                    >
                      <Text style={styles.photoActionText}>Replace</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={[styles.photoActionBtn, styles.photoCancelBtn]}
                    onPress={handleCancelStagedPhoto}
                    disabled={isUploadingPhoto || isSaving}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.photoActionText, { color: _tc.error }]}>
                      Cancel
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => setShowPhotoSourceSheet(true)}
                accessibilityRole="button"
              >
                <Text style={styles.avatarSub}>{t('changePhoto', 'Tap to change photo')}</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.formSection}>
            <Text style={styles.sectionTitle}>{t('basicInfo', 'BASIC INFO')}</Text>

            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>{t('displayName', 'Display Name')}</Text>
              <TextInput
                style={[styles.input, isKycVerified && { opacity: 0.7 }]}
                value={form.name}
                editable={!isKycVerified}
                onChangeText={(v) => updateForm('name', v)}
                placeholder={t('placeholder.FirstName', 'First Name')}
                placeholderTextColor={_tc.textSecondary}
              />
              {isKycVerified ? (
                <Text style={styles.helperText}>
                  Locked after KYC verification — contact support to request a legal name correction.
                </Text>
              ) : null}
            </View>

            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>{t('shortBio', 'Short Bio')}</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={form.bio}
                onChangeText={(v) => updateForm('bio', v)}
                placeholder={t('placeholder.SaySomethingAbo', 'Say something about yourself...')}
                placeholderTextColor={_tc.textSecondary}
                multiline
                maxLength={300}
                textAlignVertical="top"
              />
              <Text style={styles.helperText}>
                {form.bio.trim().length > 0 && form.bio.trim().length < 10 ? `Minimum 10 characters recommended (${10 - form.bio.trim().length} more) · ` : ''}{form.bio.length}/300 characters · {form.bio.trim() ? form.bio.trim().split(/\s+/).length : 0} words
              </Text>
            </View>

            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>{t('currentCity', 'Current City')}</Text>
              <TouchableOpacity
                style={[styles.iconInputWrap, { paddingVertical: 14, paddingRight: 16 }]}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('LocationSelectionScreen')}
                accessibilityRole="button"
                accessibilityLabel={
                  form.city || t('a11ySelectLocation', t('profile.selectLocation', 'Select Location'))
                }
              >
                <Icon
                  name="map-marker-outline"
                  size={20}
                  color={_tc.textSecondary}
                  style={styles.inputIcon}
                />
                <Text style={[styles.iconInput, { paddingVertical: 0, paddingRight: 0 }]}>
                  {form.city || t('selectLocation', 'Select Location')}
                </Text>
                <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.formSection}>
            <View style={styles.rowHeader}>
              <Text style={styles.sectionTitle}>{t('languagesSpoken', 'LANGUAGES SPOKEN')}</Text>
              <TouchableOpacity
                style={styles.editIconBtn}
                onPress={() =>
                  navigation.navigate('SpokenLanguagesScreen', { initialLanguages: form.langIds })
                }
                accessibilityRole="button"
                accessibilityLabel={t('a11yEdit', 'Edit')}
              >
                <Icon name="pencil" size={16} color={_tc.primary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.clickableRow}
              activeOpacity={0.7}
              onPress={() =>
                navigation.navigate('SpokenLanguagesScreen', { initialLanguages: form.langIds })
              }
              accessibilityRole="button"
              accessibilityLabel={
                form.languages.length > 0
                  ? form.languages.join(', ')
                  : t('a11ySelectLanguages', t('profile.selectLanguages', 'Select Languages'))
              }
            >
              <Text style={styles.clickableRowText}>
                {form.languages.length > 0
                  ? form.languages.join(', ')
                  : t('selectLanguages', 'Select Languages')}
              </Text>
              <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.formSection}>
            <View style={styles.rowHeader}>
              <Text style={styles.sectionTitle}>
                {t('interestsActivities', 'INTERESTS & ACTIVITIES')}
              </Text>
              <TouchableOpacity
                style={styles.editIconBtn}
                onPress={() =>
                  navigation.navigate('InterestSelectionScreen', {
                    isEditMode: true,
                    initialInterests: form.interests.map((i) => i.id),
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={t('a11yEdit', 'Edit')}
              >
                <Icon name="pencil" size={16} color={_tc.primary} />
              </TouchableOpacity>
            </View>

            <View style={styles.grid}>
              {form.interests.map((item) => (
                <View key={item.id} style={[styles.tile, styles.tileActive]}>
                  <View style={styles.tileIconWrap}>
                    <Icon name={item.icon} size={20} color={_tc.primary} />
                  </View>
                  <Text style={[styles.tileLabel, styles.tileLabelActive]}>{item.label}</Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.formSection}>
            <View style={styles.rowHeader}>
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
                {t('lockedDemographics', 'LOCKED DEMOGRAPHICS')}
              </Text>
              {user?.kycStatus === 'verified' && (
                <View style={styles.kycBadge}>
                  <Icon name="shield-check" size={12} color={_tc.success} />
                  <Text style={styles.kycBadgeText}>{t('kycVerified', 'KYC Verified')}</Text>
                </View>
              )}
            </View>

            <View style={styles.lockedBlock}>
              <View style={styles.lockedRow}>
                <Text style={styles.lockedLabel}>{t('gender', 'Gender')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="lock" size={14} color={_tc.textSecondary} />
                  <Text style={styles.lockedValue}>{user?.gender || t('notSet', '—')}</Text>
                </View>
              </View>
              <View style={styles.lockedDivider} />
              <View style={styles.lockedRow}>
                <Text style={styles.lockedLabel}>{t('age', 'Age')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="lock" size={14} color={_tc.textSecondary} />
                  <Text style={styles.lockedValue}>
                    {user?.age ? `${user.age} ${t('units.yrs', 'yrs')}` : t('notSet', '—')}
                  </Text>
                </View>
              </View>
            </View>
            {isKycVerified && (
              <>
                <Text style={styles.helperTextLocked}>
                  Re-verification required to change legal name, date of birth, or gender. Your previous verified identity stays active until authorized review approves your request.
                </Text>
                <TouchableOpacity
                  style={{ marginTop: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: _tc.primary, alignItems: 'center' }}
                  onPress={() => {
                    setReqName(form.name);
                    setReqGender(user?.gender || '');
                    setShowIdentitySheet(true);
                  }}
                  accessibilityRole="button"
                >
                  <Text style={{ color: _tc.primary, fontWeight: '700', fontSize: 13 }}>
                    Request Identity Change (Re-verification)
                  </Text>
                </TouchableOpacity>
              </>
            )}
            {changeRequests.length > 0 ? (
              <View style={{ marginTop: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: _tc.border, backgroundColor: _tc.surface, gap: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: _tc.textPrimary }}>
                  Latest Profile Change Request: {changeRequests[0].status.replace('_', ' ')}
                </Text>
                <Text style={{ fontSize: 12, color: _tc.textSecondary }}>
                  Fields: {Object.keys(changeRequests[0].requestedFields || {}).join(', ')}
                </Text>
                {changeRequests[0].faceMatchStatus ? (
                  <Text style={{ fontSize: 11, color: _tc.textSecondary }}>
                    Photo check: {changeRequests[0].faceMatchStatus.replace('_', ' ')}
                  </Text>
                ) : null}
                {changeRequests[0].status === 'PENDING_REVIEW' ? (
                  <Text style={{ fontSize: 11, color: _tc.warning }}>
                    Pending review — your previous approved identity and photo remain active.
                  </Text>
                ) : changeRequests[0].status === 'REJECTED' && changeRequests[0].reviewNotes ? (
                  <Text style={{ fontSize: 11, color: _tc.error }}>
                    Declined: {changeRequests[0].reviewNotes}. Previous approved identity remains active.
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <AppBottomSheet
        visible={showIdentitySheet}
        onClose={() => setShowIdentitySheet(false)}
        title="Re-verification Required"
      >
        <View style={styles.sheetContent}>
          <Text style={{ fontSize: 12, color: _tc.textSecondary, marginBottom: 10 }}>
            Changes to verified legal name, DOB, or gender require authorized review. Your current verified identity remains active until approval.
          </Text>
          <TextInput
            style={[styles.input, { marginBottom: 8 }]}
            value={reqName}
            onChangeText={setReqName}
            placeholder="Requested Legal Name"
            placeholderTextColor={_tc.textSecondary}
          />
          <TextInput
            style={[styles.input, { marginBottom: 8 }]}
            value={reqDob}
            onChangeText={setReqDob}
            placeholder="DOB (DD/MM/YYYY, optional)"
            placeholderTextColor={_tc.textSecondary}
          />
          <TextInput
            style={[styles.input, { marginBottom: 8 }]}
            value={reqGender}
            onChangeText={setReqGender}
            placeholder="Gender (Male / Female / Other)"
            placeholderTextColor={_tc.textSecondary}
          />
          <TextInput
            style={[styles.input, { marginBottom: 12 }]}
            value={reqReason}
            onChangeText={setReqReason}
            placeholder="Reason for correction"
            placeholderTextColor={_tc.textSecondary}
          />
          <TouchableOpacity
            style={{ backgroundColor: _tc.primary, borderRadius: 12, paddingVertical: 13, alignItems: 'center', opacity: isSubmittingChange ? 0.6 : 1 }}
            disabled={isSubmittingChange}
            onPress={() => void handleSubmitIdentityChange()}
            accessibilityRole="button"
          >
            <Text style={{ color: _tc.onPrimary, fontWeight: '700', fontSize: 14 }}>
              {isSubmittingChange ? 'Submitting...' : 'Submit for Review'}
            </Text>
          </TouchableOpacity>
        </View>
      </AppBottomSheet>

      <AppBottomSheet
        visible={showPhotoSourceSheet}
        onClose={() => setShowPhotoSourceSheet(false)}
        title="Profile Photo"
      >
        <View style={styles.sheetContent}>
          <TouchableOpacity
            style={styles.sheetAction}
            onPress={() => void handleSelectPhotoMode('camera')}
            accessibilityRole="button"
          >
            <View style={styles.sheetIconBox}>
              <Icon name="camera-outline" size={22} color={_tc.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetActionTitle}>Take Photo</Text>
              <Text style={styles.sheetActionSub}>Uses camera access only when selected</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.sheetAction}
            onPress={() => void handleSelectPhotoMode('gallery')}
            accessibilityRole="button"
          >
            <View style={styles.sheetIconBox}>
              <Icon name="image-outline" size={22} color={_tc.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetActionTitle}>Choose from Photos</Text>
              <Text style={styles.sheetActionSub}>Opens system photo picker</Text>
            </View>
          </TouchableOpacity>
        </View>
      </AppBottomSheet>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            height: 60,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          saveHeaderBtn: {
            paddingHorizontal: 12,
            paddingVertical: 6,
            backgroundColor: 'rgba(212,175,55,0.1)',
            borderRadius: 12,
          },
          saveHeaderBtnText: { fontSize: 14, fontWeight: 'bold', color: _tc.primary },

          scrollContent: { padding: 16, paddingBottom: 40 },

          errorBanner: {
            backgroundColor: 'rgba(239,68,68,0.12)',
            borderWidth: 1,
            borderColor: _tc.error,
            borderRadius: 12,
            padding: 12,
            marginBottom: 16,
          },
          pendingBanner: {
            backgroundColor: 'rgba(245,158,11,0.12)',
            borderWidth: 1,
            borderColor: _tc.warning,
            borderRadius: 12,
            padding: 12,
            marginBottom: 16,
          },

          avatarSection: { alignItems: 'center', marginBottom: 32, marginTop: 10 },
          avatarWrap: {
            width: 100,
            height: 100,
            borderRadius: 50,
            backgroundColor: _tc.surface,
            borderWidth: 2,
            borderColor: _tc.primary,
            marginBottom: 12,
            position: 'relative',
          },
          avatar: { width: '100%', height: '100%', borderRadius: 50 },
          editAvatarBtn: {
            position: 'absolute',
            bottom: -4,
            right: -4,
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: _tc.primary,
            justifyContent: 'center',
            alignItems: 'center',
            borderWidth: 2,
            borderColor: _tc.background,
          },
          avatarSub: { fontSize: 12, color: _tc.primary, fontWeight: '600' },
          stagedPhotoControls: { alignItems: 'center', width: '100%', gap: 8 },
          previewBadgeText: { fontSize: 12, color: _tc.primary, fontWeight: '600' },
          progressTrack: {
            width: 180,
            height: 5,
            borderRadius: 3,
            backgroundColor: _tc.subtleTint,
            overflow: 'hidden',
          },
          progressFill: { height: '100%', backgroundColor: _tc.primary },
          photoErrorText: {
            fontSize: 12,
            color: _tc.error,
            textAlign: 'center',
            paddingHorizontal: 16,
          },
          photoActionRow: { flexDirection: 'row', gap: 10, marginTop: 2 },
          photoActionBtn: {
            paddingHorizontal: 14,
            paddingVertical: 7,
            borderRadius: 10,
            backgroundColor: 'rgba(212,175,55,0.12)',
            borderWidth: 1,
            borderColor: 'rgba(212,175,55,0.35)',
          },
          photoCancelBtn: {
            backgroundColor: 'rgba(239,68,68,0.1)',
            borderColor: 'rgba(239,68,68,0.35)',
          },
          photoActionText: { fontSize: 12, fontWeight: '700', color: _tc.primary },

          formSection: { marginBottom: 32 },
          sectionTitle: {
            fontSize: 11,
            fontWeight: 'bold',
            color: _tc.textSecondary,
            letterSpacing: 1,
            marginBottom: 16,
          },
          rowHeader: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
          },
          editIconBtn: {
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: 'rgba(212,175,55,0.1)',
            justifyContent: 'center',
            alignItems: 'center',
            marginTop: -6,
          },

          inputBlock: { marginBottom: 16 },
          inputLabel: { fontSize: 13, fontWeight: '600', color: _tc.textPrimary, marginBottom: 8 },
          input: {
            backgroundColor: _tc.surface,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: _tc.border,
            paddingHorizontal: 16,
            paddingVertical: 14,
            fontSize: 15,
            color: _tc.textPrimary,
          },

          iconInputWrap: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: _tc.surface,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: _tc.border,
            overflow: 'hidden',
          },
          inputIcon: { paddingHorizontal: 12 },
          iconInput: { flex: 1, paddingVertical: 14, paddingRight: 16, fontSize: 15, color: _tc.textPrimary },

          textArea: { height: 100 },
          helperText: { fontSize: 11, color: _tc.textSecondary, marginTop: 6, marginLeft: 4 },

          clickableRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: _tc.surface,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: _tc.border,
            paddingHorizontal: 16,
            paddingVertical: 16,
          },
          clickableRowText: { flex: 1, marginRight: 8, fontSize: 15, color: _tc.textPrimary, fontWeight: '500' },

          grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
          tile: {
            width: '48%',
            backgroundColor: _tc.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.border,
            padding: 12,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          },
          tileActive: { borderColor: 'rgba(212,175,55,0.8)', backgroundColor: 'rgba(212,175,55,0.08)' },
          tileIconWrap: {
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: _tc.subtleTint,
            alignItems: 'center',
            justifyContent: 'center',
          },
          tileLabel: { fontSize: 12, color: _tc.textSecondary, fontWeight: '600', flex: 1 },
          tileLabelActive: { color: _tc.primary },

          kycBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 100,
          },
          kycBadgeText: { fontSize: 10, fontWeight: 'bold', color: _tc.success },
          lockedBlock: {
            backgroundColor: _tc.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.border,
            overflow: 'hidden',
            marginTop: 16,
          },
          lockedRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
          lockedDivider: { height: 1, backgroundColor: _tc.border },
          lockedLabel: { fontSize: 15, color: _tc.textPrimary, fontWeight: '500' },
          lockedValue: { fontSize: 15, color: _tc.textSecondary, fontWeight: '600' },
          helperTextLocked: { fontSize: 11, color: _tc.textSecondary, marginTop: 12, marginLeft: 4, lineHeight: 16 },

          sheetContent: { padding: 16, paddingBottom: 24, gap: 12 },
          sheetAction: {
            flexDirection: 'row',
            alignItems: 'center',
            padding: 16,
            backgroundColor: _tc.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          sheetIconBox: {
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: 'rgba(212,175,55,0.12)',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 14,
          },
          sheetActionTitle: { fontSize: 15, fontWeight: '700', color: _tc.textPrimary },
          sheetActionSub: { fontSize: 12, color: _tc.textSecondary, marginTop: 2 },
        });
