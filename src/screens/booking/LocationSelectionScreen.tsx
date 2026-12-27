import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, TextInput, Alert, ActivityIndicator, PermissionsAndroid, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { mapsApi, type PlaceSuggestion } from '../../services/api/maps.api';
import { createPlacesSessionToken } from '../../utils/googleMapsNative';
import { getCurrentDeviceLocation } from '../../services/deviceLocation';
import { returnToEditProfile, setEditProfilePickerResult } from '../../services/editProfilePickerBridge';
import { useAuthStore } from '../../store/slices/authStore';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const LocationSelectionScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('booking.locationSelection');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const admin = useAdminValues();
  const currentUserId = useAuthStore((s) => s.user?.id ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceSuggestion[]>([]);
  const [quotaFallback, setQuotaFallback] = useState(false);
  const placesSessionTokenRef = React.useRef<string>(createPlacesSessionToken());
  const autocompleteSeqRef = React.useRef<number>(0);
  React.useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 3) {
      autocompleteSeqRef.current += 1;
      setPlaceSuggestions([]);
      setQuotaFallback(false);
      return;
    }
    const seq = ++autocompleteSeqRef.current;
    const timer = setTimeout(() => {
      mapsApi.autocompletePlaces({ query: q, sessionToken: placesSessionTokenRef.current })
        .then((res) => {
          if (seq !== autocompleteSeqRef.current) return;
          setPlaceSuggestions(Array.isArray(res?.suggestions) ? res.suggestions : []);
          setQuotaFallback(Boolean((res as any)?.quotaExhausted));
        })
        .catch((err: any) => {
          if (seq !== autocompleteSeqRef.current) return;
          setPlaceSuggestions([]);
          if (err?.response?.status === 429 || err?.quotaExhausted) setQuotaFallback(true);
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);

  const cityItems = React.useMemo(
    () =>
      admin.cities.map((c) => ({
        id: c.id,
        cityId: c.id,
        cityName: c.name,
        mainText: c.name,
        subText: c.state ? `${c.state}, India` : 'Active CoBuddy City',
        icon: 'map-marker-outline',
      })),
    [admin.cities],
  );

  const areaItems = React.useMemo(() => {
    const cityById = new Map(admin.cities.map((c) => [c.id, c.name]));
    return admin.areas
      .filter((a) => Boolean(a.cityId && cityById.get(a.cityId)))
      .map((a) => {
        const parentCity = cityById.get(a.cityId!)!;
        return {
          id: `area-${a.id}`,
          cityId: a.cityId!,
          cityName: parentCity,
          mainText: `${a.name}, ${parentCity}`,
          subText: parentCity,
          icon: 'map-marker-radius-outline',
        };
      });
  }, [admin.cities, admin.areas]);

  const isCoordinateString = (val: string) =>
    /^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(val);

  const resolveCityFromPlace = React.useCallback(
    (item: PlaceSuggestion): { cityName: string; cityId?: string } | null => {
      const haystack = [item.title, item.subtitle, item.description]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      const matched = admin.cities.find((c) => haystack.includes(c.name.toLowerCase()));
      if (matched) return { cityName: matched.name, cityId: matched.id };
      return null;
    },
    [admin.cities],
  );

  const filteredMatches = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const places = placeSuggestions
      .map((item) => {
        const resolved = resolveCityFromPlace(item);
        if (!resolved) return null;
        return {
          id: `gp-${item.placeId}`,
          cityId: resolved.cityId,
          cityName: resolved.cityName,
          mainText: resolved.cityName,
          subText: item.description || (quotaFallback ? 'Supported city match' : 'Verified city'),
          icon: 'map-marker-check-outline',
        };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);
    const locals = [...cityItems, ...areaItems].filter(
      (item) => item.mainText.toLowerCase().includes(q) || item.subText.toLowerCase().includes(q),
    );
    const seen = new Set<string>();
    return [...locals, ...places].filter((item) => {
      const key = `${item.cityName.toLowerCase()}|${item.mainText.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [searchQuery, placeSuggestions, quotaFallback, cityItems, areaItems, resolveCityFromPlace]);

  const handleSelectCity = (cityName: string, cityId?: string) => {
    const cleanCity = String(cityName || '').trim();
    if (!cleanCity || isCoordinateString(cleanCity)) {
      Alert.alert(
        t('invalidCityTitle', 'Select a Valid City'),
        t('invalidCityMsg', 'Choose a supported city from the list. Raw coordinates or custom text cannot be saved as your city.'),
      );
      return;
    }
    setEditProfilePickerResult(currentUserId, { city: cleanCity, ...(cityId ? { cityId } : {}) });
    placesSessionTokenRef.current = createPlacesSessionToken();
    returnToEditProfile(navigation);
  };

  const handleUseCurrentLocation = async () => {
    setIsLocating(true);
    try {
      if (Platform.OS === 'android') {
        const res = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        ]);
        const granted =
          res[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED ||
          res[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED;
        if (!granted) {
          Alert.alert(t('permissionDeniedTitle', 'Location Permission Required'), t('permissionDeniedMsg', 'Allow location access or select your city manually.'));
          return;
        }
      }
      const pos = await getCurrentDeviceLocation(8000);
      let detectedCity = '';
      let detectedCityId: string | undefined;
      let geoLookupFailed = false;
      let unsupportedRawCity = '';
      try {
        const geo = await mapsApi.reverseGeocode(pos.latitude, pos.longitude);
        const rawCity = String(geo?.city || '').trim();
        if (geo?.found && rawCity && !isCoordinateString(rawCity)) {
          const matched = admin.cities.find((c) => c.name.toLowerCase() === rawCity.toLowerCase());
          if (matched) {
            detectedCity = matched.name;
            detectedCityId = matched.id;
          } else {
            unsupportedRawCity = rawCity;
          }
        }
      } catch {
        geoLookupFailed = true;
      }
      if (geoLookupFailed) {
        Alert.alert(
          t('cityLookupFailedTitle', 'Location Lookup Unavailable'),
          t('cityLookupFailedMsg', 'Could not reach the city lookup service right now. Please select a supported city from the list below.'),
        );
        return;
      }
      if (unsupportedRawCity) {
        Alert.alert(
          t('unsupportedCityTitle', 'City Not Supported Yet'),
          t('unsupportedCityMsg', `We detected "${unsupportedRawCity}", which is not yet an active CoBuddy city. Please pick a supported city below.`),
        );
        return;
      }
      if (!detectedCity) {
        Alert.alert(
          t('cityUnavailableTitle', 'City Not Detected'),
          t('cityUnavailableMsg', 'Could not resolve your city from GPS. Please pick a supported city from the list below.'),
        );
        return;
      }
      Alert.alert(t('alertTitleLocationFound', 'City Found'), `Detected city: ${detectedCity}`, [
        { text: t('useThisBtn', 'Use this'), onPress: () => handleSelectCity(detectedCity, detectedCityId) },
        { text: t('cancelBtn', 'Cancel'), style: 'cancel' },
      ]);
    } catch {
      Alert.alert(t('locationUnavailableTitle', 'GPS Unavailable'), t('locationUnavailableMsg', 'Enable device GPS or select your city manually below.'));
    } finally {
      setIsLocating(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Select Location')}</Text>
        <View style={styles.backBtn} />
      </View>

      <View style={styles.searchContainer}>
          <View style={styles.searchBox}>
              <Icon name="magnify" size={22} color={_tc.textSecondary} style={styles.searchIcon} />
              <TextInput 
                  style={styles.searchInput}
                  placeholder={t('placeholder.SearchCityAreaO', 'Search city, area, or landmark')}
                  placeholderTextColor={_tc.textSecondary}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  autoFocus={true}
              />
              {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                      <Icon name="close-circle" size={20} color={_tc.textSecondary} />
                  </TouchableOpacity>
              )}
          </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {searchQuery.length === 0 && (
            <TouchableOpacity 
                style={styles.gpsBtn} 
                activeOpacity={0.7}
                onPress={handleUseCurrentLocation}
                disabled={isLocating} accessibilityRole="button" accessibilityLabel={t('a11yUseCurrentLocation', 'Use current location')}
            >
                {isLocating ? (
                    <ActivityIndicator size="small" color={_tc.primary} />
                ) : (
                    <Icon name="crosshairs-gps" size={22} color={_tc.primary} />
                )}
                <View style={styles.gpsMeta}>
                    <Text style={styles.gpsTitle}>{t('gpsTitle', 'Use Current Location')}</Text>
                    <Text style={styles.gpsSub}>{t('gpsSub', 'Enable GPS for accurate meetups')}</Text>
                </View>
                <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
            </TouchableOpacity>
        )}

        {searchQuery.length === 0 && (
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>{t('sectionTitle', 'AVAILABLE CITIES')}</Text>
                <View style={styles.card}>
                    {cityItems.map((loc, index) => (
                        <TouchableOpacity 
                            key={loc.id} 
                            style={[styles.row, index !== cityItems.length - 1 && styles.borderBottom]}
                            activeOpacity={0.7}
                            onPress={() => handleSelectCity(loc.cityName, loc.cityId)} accessibilityRole="button" accessibilityLabel={t('a11ySelectLocation', 'Select {{location}}', { location: loc.mainText })}
                        >
                            <View style={styles.iconWrap}>
                                <Icon name={loc.icon} size={20} color={_tc.textSecondary} />
                            </View>
                            <View style={styles.meta}>
                                <Text style={styles.title}>{loc.mainText}</Text>
                                <Text style={styles.sub}>{loc.subText}</Text>
                            </View>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>
        )}

        {searchQuery.length > 0 && (
            <View style={styles.section}>
                {quotaFallback && (
                  <View style={[styles.row, { marginBottom: 10, borderRadius: 12, backgroundColor: 'rgba(245, 158, 11, 0.1)', borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.35)' }]}>
                    <Icon name="alert-circle-outline" size={18} color={_tc.warning} />
                    <Text style={[styles.sub, { flex: 1, color: _tc.warning }]}>
                      Places search quota reached — showing supported local cities only.
                    </Text>
                  </View>
                )}
                <View style={styles.card}>
                    {filteredMatches.length > 0 ? (
                      filteredMatches.map((loc, index) => (
                        <TouchableOpacity
                          key={loc.id}
                          style={[styles.row, index !== filteredMatches.length - 1 && styles.borderBottom]}
                          activeOpacity={0.7}
                          onPress={() => handleSelectCity(loc.cityName, loc.cityId)}
                          accessibilityRole="button"
                        >
                          <View style={styles.iconWrap}>
                            <Icon name={loc.icon} size={20} color={_tc.primary} />
                          </View>
                          <View style={styles.meta}>
                            <Text style={styles.title}>{loc.mainText}</Text>
                            <Text style={styles.sub}>{loc.subText}</Text>
                          </View>
                        </TouchableOpacity>
                      ))
                    ) : (
                      <View style={styles.row}>
                        <View style={styles.iconWrap}>
                          <Icon name="map-marker-off-outline" size={20} color={_tc.textSecondary} />
                        </View>
                        <View style={styles.meta}>
                          <Text style={styles.title}>{t('noMatchingCity', 'No supported city found')}</Text>
                          <Text style={styles.sub}>{t('noMatchingCitySub', 'Choose a supported city from the list. Custom names cannot be saved as your city.')}</Text>
                        </View>
                      </View>
                    )}
                </View>
            </View>
        )}

      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          searchContainer: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: _tc.border, backgroundColor: _tc.surface },
          searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.subtleTint, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          searchIcon: { paddingHorizontal: 12 },
          searchInput: { flex: 1, height: 48, fontSize: 16, color: _tc.textPrimary },
          clearBtn: { padding: 12 },

          scrollContent: { padding: 16, paddingBottom: 40 },
          
          gpsBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(212, 175, 55, 0.08)', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(212, 175, 55, 0.3)', padding: 16, marginBottom: 24 },
          gpsMeta: { flex: 1, paddingLeft: 12 },
          gpsTitle: { fontSize: 15, fontWeight: 'bold', color: _tc.primary, marginBottom: 2 },
          gpsSub: { fontSize: 12, color: _tc.textSecondary },

          section: { marginBottom: 24 },
          sectionTitle: { fontSize: 11, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1, marginBottom: 12, marginLeft: 8 },
          card: { backgroundColor: _tc.surface, borderRadius: 20, borderWidth: 1, borderColor: _tc.border, overflow: 'hidden' },
          row: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 },
          borderBottom: { borderBottomWidth: 1, borderBottomColor: _tc.border },
          iconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center' },
          meta: { flex: 1 },
          title: { fontSize: 15, fontWeight: '600', color: _tc.textPrimary, marginBottom: 4 },
          sub: { fontSize: 13, color: _tc.textSecondary },
        });
