import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { buildGoogleMapsDirectionsUrl } from '../../utils/mapsDirections';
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
  loading?: boolean;
  permissionDenied?: boolean;
  offline?: boolean;
  quotaExhausted?: boolean;
  onRecenter?: () => void;
  onRequestPermission?: () => void;
  onRefreshRoute?: () => void;
  height?: number;
}

const TILE_SIZE = 256;

function latLngToWorld(lat: number, lng: number, zoom: number) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const x = ((lng + 180) / 360) * scale;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * scale;
  return { x, y };
}

function isValid(c?: MapCoord | null): c is MapCoord {
  return Boolean(
    c &&
      typeof c.latitude === 'number' &&
      typeof c.longitude === 'number' &&
      Number.isFinite(c.latitude) &&
      Number.isFinite(c.longitude) &&
      Math.abs(c.latitude) <= 90 &&
      Math.abs(c.longitude) <= 180,
  );
}

export const LiveBookingMapCard: React.FC<Props> = ({
  venueCoord,
  venueLabel,
  userCoord,
  companionCoord,
  routePoints = [],
  distanceText,
  durationText,
  loading = false,
  permissionDenied = false,
  offline = false,
  quotaExhausted = false,
  onRecenter,
  onRequestPermission,
  onRefreshRoute,
  height = 220,
}) => {
  const { colors: tc, isDark } = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const [zoom, setZoom] = useState(14);
  const [tileError, setTileError] = useState(false);

  const validVenue = isValid(venueCoord) ? venueCoord : null;
  const validUser = isValid(userCoord) ? userCoord : null;
  const validComp = isValid(companionCoord) ? companionCoord : null;
  const center: MapCoord = validComp || validVenue || validUser || { latitude: 28.6139, longitude: 77.209 };

  const cardWidth = 340;
  const centerPx = useMemo(() => latLngToWorld(center.latitude, center.longitude, zoom), [center.latitude, center.longitude, zoom]);

  const toLocal = (c: MapCoord) => {
    const p = latLngToWorld(c.latitude, c.longitude, zoom);
    return { x: p.x - centerPx.x + cardWidth / 2, y: p.y - centerPx.y + height / 2 };
  };

  const tiles = useMemo(() => {
    const maxTile = Math.pow(2, zoom) - 1;
    const minX = Math.floor((centerPx.x - cardWidth / 2) / TILE_SIZE);
    const maxX = Math.floor((centerPx.x + cardWidth / 2) / TILE_SIZE);
    const minY = Math.floor((centerPx.y - height / 2) / TILE_SIZE);
    const maxY = Math.floor((centerPx.y + height / 2) / TILE_SIZE);
    const list: Array<{ key: string; url: string; left: number; top: number }> = [];
    for (let tx = minX; tx <= maxX; tx++) {
      for (let ty = minY; ty <= maxY; ty++) {
        if (ty < 0 || ty > maxTile) continue;
        const wx = ((tx % (maxTile + 1)) + (maxTile + 1)) % (maxTile + 1);
        list.push({
          key: `${zoom}-${tx}-${ty}`,
          url: `https://tile.openstreetmap.org/${zoom}/${wx}/${ty}.png`,
          left: tx * TILE_SIZE - centerPx.x + cardWidth / 2,
          top: ty * TILE_SIZE - centerPx.y + height / 2,
        });
      }
    }
    return list;
  }, [zoom, centerPx.x, centerPx.y, height, isDark]);

  const lineSegments = useMemo(() => {
    const pts = routePoints.filter(isValid);
    const activePts = pts.length >= 2 ? pts : validComp && validVenue ? [validComp, validVenue] : validUser && validVenue ? [validUser, validVenue] : [];
    const segs: Array<{ key: string; left: number; top: number; width: number; angleDeg: number }> = [];
    const step = Math.max(1, Math.floor(activePts.length / 40));
    for (let i = 0; i < activePts.length - step; i += step) {
      const a = toLocal(activePts[i]);
      const b = toLocal(activePts[Math.min(i + step, activePts.length - 1)]);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) continue;
      segs.push({
        key: `seg-${i}`,
        left: (a.x + b.x) / 2 - len / 2,
        top: (a.y + b.y) / 2 - 1.5,
        width: len,
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
      });
    }
    return segs;
  }, [routePoints, validComp, validVenue, validUser, centerPx.x, centerPx.y, zoom, height]);

  const destUrl = validVenue || validComp
    ? buildGoogleMapsDirectionsUrl({
        latitude: (validVenue || validComp)!.latitude,
        longitude: (validVenue || validComp)!.longitude,
        address: venueLabel,
      })
    : null;

  return (
    <View style={styles.wrap}>
      <View style={[styles.mapBox, { height }]}>
        {!offline && !tileError && tiles.map((t) => (
          <Image
            key={t.key}
            source={{ uri: t.url, headers: { 'User-Agent': 'CoBuddyApp/1.0 (+https://github.com/CoBuddyHQ)' } }}
            style={{ position: 'absolute', width: TILE_SIZE, height: TILE_SIZE, left: t.left, top: t.top }}
            onError={() => setTileError(true)}
          />
        ))}
        {!offline && !tileError && (
          <View style={{ position: 'absolute', left: 6, bottom: 4, backgroundColor: 'rgba(11,14,23,0.6)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
            <Text style={{ color: '#F8FAFC', fontSize: 9 }}>© OpenStreetMap</Text>
          </View>
        )}
        {(offline || tileError) && (
          <View style={styles.centerOverlay}>
            <Icon name="wifi-off" size={24} color="#F59E0B" />
            <Text style={styles.overlayText}>
              {offline ? 'Offline — map tiles unavailable' : 'Map tiles unavailable — use Google Maps button below'}
            </Text>
          </View>
        )}

        {lineSegments.map((s) => (
          <View
            key={s.key}
            style={{
              position: 'absolute',
              left: s.left,
              top: s.top,
              width: s.width,
              height: 3,
              backgroundColor: '#38BDF8',
              opacity: 0.9,
              transform: [{ rotate: `${s.angleDeg}deg` }],
            }}
          />
        ))}

        {validVenue && (() => {
          const p = toLocal(validVenue);
          return (
            <View style={[styles.pinWrap, { left: p.x - 14, top: p.y - 28 }]}>
              <Icon name="map-marker" size={28} color="#38BDF8" />
            </View>
          );
        })()}
        {validUser && (() => {
          const p = toLocal(validUser);
          return (
            <View style={[styles.dotWrap, { left: p.x - 8, top: p.y - 8, backgroundColor: '#D4AF37' }]} />
          );
        })()}
        {validComp && (() => {
          const p = toLocal(validComp);
          return (
            <View
              style={[
                styles.dotWrap,
                {
                  left: p.x - 10,
                  top: p.y - 10,
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  backgroundColor: companionCoord?.isStale ? '#D97706' : '#10B981',
                },
              ]}
            />
          );
        })()}

        {loading && (
          <View style={styles.loadingPill}>
            <ActivityIndicator size="small" color={tc.primary} />
            <Text style={styles.loadingText}>Updating route…</Text>
          </View>
        )}

        <View style={styles.controlsCol}>
          <TouchableOpacity accessibilityLabel="Zoom in" style={styles.ctrlBtn} onPress={() => setZoom((z) => Math.min(18, z + 1))}>
            <Icon name="plus" size={18} color={tc.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityLabel="Zoom out" style={styles.ctrlBtn} onPress={() => setZoom((z) => Math.max(5, z - 1))}>
            <Icon name="minus" size={18} color={tc.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityLabel="Recenter map" style={styles.ctrlBtn} onPress={onRecenter}>
            <Icon name="crosshairs-gps" size={16} color={tc.primary} />
          </TouchableOpacity>
        </View>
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
          <Text style={styles.warnText}>Demo Maps quota reached — external navigation remains active.</Text>
        </View>
      )}
      {companionCoord?.isStale && (
        <View style={styles.warnBar}>
          <Icon name="clock-alert-outline" size={14} color="#F59E0B" />
          <Text style={styles.warnText}>Companion GPS signal is stale. Last update may be delayed.</Text>
        </View>
      )}

      <View style={styles.footerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.metaTitle} numberOfLines={1}>
            {venueLabel || (validVenue ? 'Meeting Venue' : 'Live Session Map')}
          </Text>
          <Text style={styles.metaSub}>
            {distanceText || durationText
              ? `${distanceText || '—'} · ETA ${durationText || '—'}`
              : validComp
                ? `Live companion pin${companionCoord?.accuracy ? ` (±${Math.round(companionCoord.accuracy)}m)` : ''}`
                : 'External Maps navigation uses zero API quota'}
          </Text>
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
    centerOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 8, backgroundColor: tc.glassBg },
    overlayText: { color: tc.textSecondary, fontSize: 12, textAlign: 'center' },
    pinWrap: { position: 'absolute' },
    dotWrap: { position: 'absolute', width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: '#FFFFFF' },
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
