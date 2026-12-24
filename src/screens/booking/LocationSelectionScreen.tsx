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
import { getCurrentDeviceLocation } from '../../services/deviceLocation';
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
  const [searchQuery, setSearchQuery] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceSuggestion[]>([]);
  const [quotaFallback, setQuotaFallback] = useState(false);
  React.useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 3) { setPlaceSuggestions([]); return; }
    const timer = setTimeout(() => {
      mapsApi.autocompletePlaces({ query: q })
        .then((res) => { setPlaceSuggestions(Array.isArray(res?.suggestions) ? res.suggestions : []); setQuotaFallback(false); })
        .catch((err: any) => { setPlaceSuggestions([]); if (err?.response?.status === 429 || err?.quotaExhausted) setQuotaFallback(true); });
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
        mainText: c.name,
        subText: c.state ? `${c.state}, India` : 'Active CoBuddy City',
        icon: 'map-marker-outline',
      })),
    [admin.cities],
  );

  const areaItems = React.useMemo(() => {
    const cityById = new Map(admin.cities.map((c) => [c.id, c.name]));
    return admin.areas.map((a) => ({
      id: `area-${a.id}`,
      mainText: `${a.name}${a.cityId && cityById.get(a.cityId) ? `, ${cityById.get(a.cityId)}` : ''}`,
      subText: (a.cityId && cityById.get(a.cityId)) || 'Service Area',
      icon: 'map-marker-radius-outline',
    }));
  }, [admin.cities, admin.areas]);

  const filteredMatches = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const places = placeSuggestions.map((item) => ({
      id: `gp-${item.placeId}`,
      mainText: item.title || item.description,
      subText: item.subtitle || (quotaFallback ? 'Local match' : 'Google Places (Demo)'),
      icon: 'map-marker-check-outline',
    }));
    const locals = [...cityItems, ...areaItems].filter((item) => item.mainText.toLowerCase().includes(q) || item.subText.toLowerCase().includes(q));
    return [...places, ...locals];
  }, [searchQuery, placeSuggestions, quotaFallback, cityItems, areaItems]);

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
      let label = `${pos.latitude.toFixed(4)}, ${pos.longitude.toFixed(4)}`;
      try {
        const geo = await mapsApi.reverseGeocode(pos.latitude, pos.longitude);
        if (geo?.found) { label = [geo.area, geo.city, geo.state].filter(Boolean).join(', ') || geo.address || label; }
      } catch {}
      Alert.alert(t('alertTitleLocationFound', 'Location Found'), `Detected: ${label}`, [
        { text: t('useThisBtn', 'Use this'), onPress: () => navigation.navigate({ name: 'EditProfileScreen', params: { updatedCity: label }, merge: true }) },
        { text: t('cancelBtn', 'Cancel'), style: 'cancel' },
      ]);
    } catch {
      Alert.alert(t('locationUnavailableTitle', 'GPS Unavailable'), t('locationUnavailableMsg', 'Enable device GPS or select your city manually below.'));
    } finally {
      setIsLocating(false);
    }
  };

  const handleSelectLocation = (location: string) => {
      navigation.navigate({
          name: 'EditProfileScreen',
          params: { updatedCity: location },
          merge: true,
      });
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
                            onPress={() => handleSelectLocation(loc.mainText)} accessibilityRole="button" accessibilityLabel={t('a11ySelectLocation', 'Select {{location}}', { location: loc.mainText })}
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
                <View style={styles.card}>
                    {filteredMatches.map((loc, index) => (
                      <TouchableOpacity
                        key={loc.id}
                        style={[styles.row, index !== filteredMatches.length - 1 && styles.borderBottom]}
                        activeOpacity={0.7}
                        onPress={() => handleSelectLocation(loc.mainText)}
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
                    ))}
                    <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={() => handleSelectLocation(searchQuery)} accessibilityRole="button" accessibilityLabel={t('a11ySelectSearchedLocation', 'Select {{location}}', { location: searchQuery })}>
                        <View style={styles.iconWrap}>
                            <Icon name="map-marker" size={20} color={_tc.primary} />
                        </View>
                        <View style={styles.meta}>
                            <Text style={styles.title}>{searchQuery}</Text>
                            <Text style={styles.sub}>{t('tapToSelect', 'Tap to select this location')}</Text>
                        </View>
                    </TouchableOpacity>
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
