import React, { useEffect, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { buildGoogleMapsDirectionsUrl } from '../../utils/mapsDirections';
import { getSafeReactNativeMaps } from '../../utils/googleMapsNative';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

export interface MapCoord {
  latitude: number;
  longitude: number;
}

interface Props {
  venueCoord?: MapCoord | null;
  venueLabel?: string;
  userCoord?: MapCoord | null;
  companionCoord?: (MapCoord & { accuracy?: number | null; updatedAt?: string; isStale?: boolean }) | null;
  routePoints?: MapCoord[];
  distanceText?: string | null;
  durationText?: string | null;
  distanceSource?: 'google_routes_v2' | 'haversine_straight_line' | string | null;
  loading?: boolean;
  permissionDenied?: boolean;
  offline?: boolean;
  quotaExhausted?: boolean;
  onRecenter?: () => void;
  onRequestPermission?: () => void;
  onRefreshRoute?: () => void;
  height?: number;
}

function isValid(c?: MapCoord | null): c is MapCoord {
  return Boolean(
    c &&
      typeof c.latitude === 'number' &&
      typeof c.longitude === 'number' &&
      Number.isFinite(c.latitude) &&
      Number.isFinite(c.longitude) &&
      !(c.latitude === 0 && c.longitude === 0) &&
      Math.abs(c.latitude) <= 90 &&
      Math.abs(c.longitude) <= 180,
  );
}

/**
 * CoBuddy Customer map card powered strictly by Google Maps Platform:
 * - Native `react-native-maps` (`PROVIDER_GOOGLE`) when GOOGLE_MAPS_ANDROID_API_KEY is configured.
 * - Honest address-only / coordinate / Waiting-for-GPS card with external Google Maps handoff otherwise.
 * Zero OpenStreetMap/third-party tile servers and zero hardcoded city fallback pins.
 */
export const LiveBookingMapCard: React.FC<Props> = ({
  venueCoord,
  venueLabel,
  userCoord,
  companionCoord,
  routePoints = [],
  distanceText,
  durationText,
  distanceSource,
  loading = false,
  permissionDenied = false,
  offline = false,
  quotaExhausted = false,
  onRecenter,
  onRequestPermission,
  onRefreshRoute,
  height = 220,
}) => {
  const { colors: tc } = useThemeColors();
  const styles = useThemedStyles(createStyles);

  const validVenue = isValid(venueCoord) ? venueCoord : null;
  const validUser = isValid(userCoord) ? userCoord : null;
  const validComp = isValid(companionCoord) ? companionCoord : null;
  const center: MapCoord | null = validComp || validVenue || validUser || null;
  const validRoutePts = useMemo(() => routePoints.filter(isValid), [routePoints]);
  const mapsSdk = getSafeReactNativeMaps();
  const mapRef = useRef<any>(null);
  const lastRegionKeyRef = useRef<string | null>(null);

  const venueLat = validVenue?.latitude ?? null;
  const venueLng = validVenue?.longitude ?? null;
  const userLat = validUser?.latitude ?? null;
  const userLng = validUser?.longitude ?? null;
  const compLat = validComp?.latitude ?? null;
  const compLng = validComp?.longitude ?? null;

  const targetRegion = useMemo(() => {
    const pts: MapCoord[] = [];
    if (venueLat !== null && venueLng !== null) pts.push({ latitude: venueLat, longitude: venueLng });
    if (userLat !== null && userLng !== null) pts.push({ latitude: userLat, longitude: userLng });
    if (compLat !== null && compLng !== null) pts.push({ latitude: compLat, longitude: compLng });
    if (!pts.length) return null;
    if (pts.length === 1) {
      return {
        latitude: pts[0].latitude,
        longitude: pts[0].longitude,
        latitudeDelta: 0.015,
        longitudeDelta: 0.015,
      };
    }
    const lats = pts.map((p) => p.latitude);
    const lngs = pts.map((p) => p.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max(0.012, (maxLat - minLat) * 1.45),
      longitudeDelta: Math.max(0.012, (maxLng - minLng) * 1.45),
    };
  }, [venueLat, venueLng, userLat, userLng, compLat, compLng]);

  const initialRegion = useMemo(() => targetRegion, [Boolean(targetRegion)]); // eslint-disable-line react-hooks/exhaustive-deps
  const targetRegionKey = targetRegion
    ? `${targetRegion.latitude.toFixed(4)},${targetRegion.longitude.toFixed(4)},${targetRegion.latitudeDelta.toFixed(4)},${targetRegion.longitudeDelta.toFixed(4)}`
    : null;

  useEffect(() => {
    if (!mapRef.current || !targetRegion || !targetRegionKey) return;
    if (lastRegionKeyRef.current === targetRegionKey) return;
    if (lastRegionKeyRef.current !== null) {
      mapRef.current.animateToRegion?.(targetRegion, 320);
    }
    lastRegionKeyRef.current = targetRegionKey;
  }, [targetRegion, targetRegionKey]);

  const destTarget = validVenue || validComp;
  const destUrl = destTarget || venueLabel
    ? buildGoogleMapsDirectionsUrl({
        latitude: destTarget?.latitude ?? null,
        longitude: destTarget?.longitude ?? null,
        address: venueLabel,
      })
    : null;

  const isStraightLine = distanceSource === 'haversine_straight_line';
  const subText = distanceText || durationText
    ? isStraightLine
      ? `${distanceText || 'Approx. straight-line'} · Driving ETA unavailable`
      : `${distanceText || '—'}${durationText ? ` · ETA ${durationText}` : ''}`
    : validComp
      ? `Live companion pin${companionCoord?.accuracy ? ` (±${Math.round(companionCoord.accuracy)}m)` : ''}`
      : validVenue
        ? `${validVenue.latitude.toFixed(4)}, ${validVenue.longitude.toFixed(4)}`
        : permissionDenied
          ? 'Location permission denied'
          : 'Waiting for GPS or venue pin';

  const MapView = mapsSdk?.default;
  const Marker = mapsSdk?.Marker;
  const Polyline = mapsSdk?.Polyline;
  const Circle = mapsSdk?.Circle;

  return (
    <View style={styles.wrap}>
      <View style={[styles.mapBox, { height }]}>
        {MapView && initialRegion && !offline ? (
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            provider={mapsSdk.PROVIDER_GOOGLE}
            initialRegion={initialRegion}
            showsCompass={false}
            toolbarEnabled={false}
            pitchEnabled={false}
            rotateEnabled={false}
          >
            {validRoutePts.length >= 2 && Polyline && (
              <Polyline
                coordinates={validRoutePts}
                strokeColor="#0284C7"
                strokeWidth={3}
              />
            )}
            {validVenue && Marker && (
              <Marker
                coordinate={validVenue}
                title={venueLabel || 'Meeting Venue'}
                pinColor="#0284C7"
              />
            )}
            {validUser && Marker && (
              <Marker
                coordinate={validUser}
                title="Your Location"
                pinColor="#D4AF37"
              />
            )}
            {validComp && Marker && (
              <Marker
                coordinate={validComp}
                title={companionCoord?.isStale ? 'Companion (last known)' : 'Companion (live)'}
                pinColor={companionCoord?.isStale ? '#D97706' : '#10B981'}
              />
            )}
            {validComp &&
              Circle &&
              typeof companionCoord?.accuracy === 'number' &&
              companionCoord.accuracy > 0 && (
                <Circle
                  center={validComp}
                  radius={Math.min(companionCoord.accuracy, 2000)}
                  strokeColor={companionCoord.isStale ? 'rgba(217,119,6,0.7)' : 'rgba(16,185,129,0.7)'}
                  fillColor={companionCoord.isStale ? 'rgba(217,119,6,0.15)' : 'rgba(16,185,129,0.15)'}
                  strokeWidth={1.5}
                />
              )}
          </MapView>
        ) : (
          <View style={styles.centerOverlay}>
            <Icon
              name={offline ? 'wifi-off' : permissionDenied ? 'map-marker-off' : center ? 'map-marker-check-outline' : 'crosshairs-gps'}
              size={28}
              color={offline || permissionDenied ? '#F59E0B' : tc.primary}
            />
            <Text style={styles.overlayTitle}>
              {offline
                ? 'Offline — Google Maps unavailable'
                : permissionDenied
                  ? 'Location permission denied'
                  : !center
                    ? 'Waiting for GPS or venue pin'
                    : venueLabel || 'Address-only Google Maps preview'}
            </Text>
            <Text style={styles.overlayText}>
              {offline
                ? 'Reconnect or use Google Maps navigation when online.'
                : !mapsSdk
                  ? 'Native Google Maps SDK key not configured in this build. Use Open in Google Maps for turn-by-turn directions.'
                  : !center
                    ? 'Enable location permission or choose a verified public venue.'
                    : `${center.latitude.toFixed(4)}, ${center.longitude.toFixed(4)}`}
            </Text>
          </View>
        )}

        {loading && (
          <View style={styles.loadingPill}>
            <ActivityIndicator size="small" color={tc.primary} />
            <Text style={styles.loadingText}>Updating route…</Text>
          </View>
        )}

        {(onRecenter || targetRegion) && (
          <View style={styles.controlsCol}>
            <TouchableOpacity
              accessibilityLabel="Recenter map"
              style={styles.ctrlBtn}
              onPress={() => {
                if (mapRef.current && targetRegion) {
                  mapRef.current.animateToRegion?.(targetRegion, 280);
                }
                onRecenter?.();
              }}
            >
              <Icon name="crosshairs-gps" size={16} color={tc.primary} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {permissionDenied && (
        <TouchableOpacity style={styles.warnBar} onPress={onRequestPermission}>
          <Icon name="map-marker-off" size={14} color="#F59E0B" />
          <Text style={styles.warnText}>Location permission denied. Tap to enable GPS.</Text>
        </TouchableOpacity>
      )}
      {quotaExhausted && (
        <View style={styles.warnBar}>
          <Icon name="alert-circle-outline" size={14} color="#F59E0B" />
          <Text style={styles.warnText}>Maps quota reached — showing approximate distance and external Google Maps link.</Text>
        </View>
      )}
      {companionCoord?.isStale && (
        <View style={styles.warnBar}>
          <Icon name="clock-alert-outline" size={14} color="#F59E0B" />
          <Text style={styles.warnText}>Companion GPS signal is stale. Showing last known location.</Text>
        </View>
      )}

      <View style={styles.footerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.metaTitle} numberOfLines={1}>
            {venueLabel || (validVenue ? 'Meeting Venue' : 'Live Session Map')}
          </Text>
          <Text style={styles.metaSub}>{subText}</Text>
        </View>
        {onRefreshRoute && (
          <TouchableOpacity style={styles.iconAction} onPress={onRefreshRoute} accessibilityLabel="Refresh route">
            <Icon name="refresh" size={18} color={tc.textSecondary} />
          </TouchableOpacity>
        )}
        {destUrl && (
          <TouchableOpacity
            style={styles.navBtn}
            onPress={() => Linking.openURL(destUrl).catch(() => {})}
            accessibilityLabel="Open in Google Maps"
          >
            <Icon name="directions" size={15} color={tc.onPrimary} />
            <Text style={styles.navBtnText}>Maps</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const createStyles = (tc: ThemeColors) =>
  StyleSheet.create({
    wrap: { borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: tc.border, backgroundColor: tc.surface },
    mapBox: { width: '100%', backgroundColor: tc.surfaceMuted, overflow: 'hidden', position: 'relative' },
    centerOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 6, backgroundColor: tc.surfaceMuted },
    overlayTitle: { color: tc.textPrimary, fontSize: 13, fontWeight: '700', textAlign: 'center' },
    overlayText: { color: tc.textSecondary, fontSize: 11, textAlign: 'center', lineHeight: 16 },
    loadingPill: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: tc.glassBg, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
    loadingText: { color: tc.textPrimary, fontSize: 11, fontWeight: '600' },
    controlsCol: { position: 'absolute', right: 10, top: 10, gap: 6 },
    ctrlBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: tc.glassBg, borderWidth: 1, borderColor: tc.border, alignItems: 'center', justifyContent: 'center' },
    warnBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: tc.warningSubtle, borderTopWidth: 1, borderTopColor: tc.border },
    warnText: { color: tc.warning, fontSize: 11, flex: 1 },
    footerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: tc.hairline },
    metaTitle: { color: tc.textPrimary, fontSize: 13, fontWeight: '700' },
    metaSub: { color: tc.textSecondary, fontSize: 11, marginTop: 2 },
    iconAction: { padding: 8, borderRadius: 8, backgroundColor: tc.subtleTint },
    navBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: tc.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
    navBtnText: { color: tc.onPrimary, fontSize: 12, fontWeight: '800' },
  });
