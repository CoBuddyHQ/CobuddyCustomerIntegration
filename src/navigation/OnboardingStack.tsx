import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, BackHandler, Alert } from 'react-native';
import { createStackNavigator } from '@react-navigation/stack';
import { useThemeColors } from '../theme/colors';
import { FlowTracker } from '../services/flowTracker';
import { useAuthStore } from '../store/slices/authStore';

import { LegalConsentScreen } from '../screens/onboarding/LegalConsentScreen';
import { LocationPermissionScreen } from '../screens/auth/LocationPermissionScreen';
import { NotificationPermissionScreen } from '../screens/auth/NotificationPermissionScreen';
import { BasicProfileSetupScreen } from '../screens/onboarding/BasicProfileSetupScreen';
import { InterestSelectionScreen } from '../screens/onboarding/InterestSelectionScreen';
import { SafetyTutorialScreen } from '../screens/onboarding/SafetyTutorialScreen';
import { TrustedContactsScreen } from '../screens/safety/TrustedContactsScreen';

const Stack = createStackNavigator();

export const OnboardingStack = () => {
  const { colors } = useThemeColors();
  const [initialRoute, setInitialRoute] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const resolveStep = async () => {
      const result = await FlowTracker.reconcileOnboarding();
      if (isMounted) {
        if (result.screenName === 'MainTabNavigator' || result.isOnboardingComplete) {
          useAuthStore.setState({ isOnboardingComplete: true });
        } else {
          setInitialRoute(result.screenName || 'LegalConsentScreen');
        }
      }
    };
    resolveStep();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const handleBack = () => {
      Alert.alert(
        'Exit Profile Setup?',
        'Your profile setup progress is saved. You can continue anytime.',
        [
          { text: 'Continue Setup', style: 'cancel' },
          { text: 'Exit', onPress: () => BackHandler.exitApp() },
        ]
      );
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, []);

  if (!initialRoute) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName={initialRoute}>
      <Stack.Screen name="LegalConsentScreen" component={LegalConsentScreen} />
      <Stack.Screen name="LocationPermissionScreen" component={LocationPermissionScreen} />
      <Stack.Screen name="NotificationPermissionScreen" component={NotificationPermissionScreen} />
      <Stack.Screen name="BasicProfileSetupScreen" component={BasicProfileSetupScreen} />
      <Stack.Screen name="InterestSelectionScreen" component={InterestSelectionScreen} />
      <Stack.Screen name="SafetyTutorialScreen" component={SafetyTutorialScreen} />
      {/* 
        NOTE: TrustedContactsScreen is intentionally dual-registered here in OnboardingStack 
        and SafetySupportStack so it can be accessed during onboarding or from Safety Hub/Settings.
      */}
      <Stack.Screen name="TrustedContactsScreen" component={TrustedContactsScreen} />
    </Stack.Navigator>
  );
};
