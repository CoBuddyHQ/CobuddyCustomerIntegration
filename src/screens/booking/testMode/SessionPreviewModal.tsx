import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { NavigationContainer, NavigationIndependentTree, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Booking } from '../../../services/api/booking.api';
import { theme } from '../../../theme';
import { ArrivalCheckInScreen } from '../../session/ArrivalCheckInScreen';
import { ActiveSessionScreen } from '../../session/ActiveSessionScreen';
import { SessionCompleteScreen } from '../../session/SessionCompleteScreen';
import { CompanionReviewScreen } from '../../session/CompanionReviewScreen';
import { createPreviewSession, SessionPreview, useSessionPreview } from './previewSession';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../../theme/colors";

const Stack = createNativeStackNavigator();

function Result() {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const rating = useSessionPreview()?.getRating();
  return (
    <View style={styles.result}>
      <Text style={styles.title}>Test complete</Text>
      <Text style={styles.note}>{rating ? `Test rating: ${rating}/5. ` : ''}No review was posted. Exit to return to your unpaid booking.</Text>
    </View>
  );
}

export function SessionPreviewModal({ booking, close }: { booking: Booking; close: () => void }) {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const [preview] = useState(() => createPreviewSession(booking));
  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView edges={['top']} style={styles.root}>
        <View style={styles.bar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>TEST ONLY · ₹0 charged</Text>
            <Text style={styles.note}>On this phone only. Booking stays unpaid.</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" onPress={close} style={styles.exit}>
            <Text style={styles.label}>Exit test</Text>
          </TouchableOpacity>
        </View>
        <SessionPreview.Provider value={preview}>
          <NavigationIndependentTree>
            <NavigationContainer theme={DarkTheme}>
              <Stack.Navigator screenOptions={{ headerShown: false, gestureEnabled: false }}>
                <Stack.Screen name="ArrivalCheckInScreen" component={ArrivalCheckInScreen} initialParams={preview.params} />
                <Stack.Screen name="ActiveSessionScreen" component={ActiveSessionScreen} />
                <Stack.Screen name="SessionCompleteScreen" component={SessionCompleteScreen} />
                <Stack.Screen name="CompanionReviewScreen" component={CompanionReviewScreen} />
                <Stack.Screen name="MainTabNavigator" component={Result} />
              </Stack.Navigator>
            </NavigationContainer>
          </NavigationIndependentTree>
        </SessionPreview.Provider>
      </SafeAreaView>
    </Modal>
  );
}

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          bar: { paddingHorizontal: 16, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', backgroundColor: '#332B14' },
          label: { fontSize: 13, color: '#FFDB77', fontWeight: '700' },
          note: { color: '#F2E9CC', fontSize: 12, lineHeight: 18 },
          exit: { minHeight: 44, paddingLeft: 12, justifyContent: 'center' },
          result: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
          title: { color: _tc.primary, fontWeight: '700', fontSize: 22, marginBottom: 12 },
        });
