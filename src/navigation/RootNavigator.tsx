import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { createStackNavigator } from '@react-navigation/stack';
import { SplashScreen } from '../screens/auth/SplashScreen';
import { ForceUpdateScreen } from '../screens/system/ForceUpdateScreen';
import { MaintenanceModeScreen } from '../screens/system/MaintenanceModeScreen';
import { NetworkErrorScreen } from '../screens/system/NetworkErrorScreen';

import { AuthStack } from './AuthStack';
import { OnboardingStack } from './OnboardingStack';
import { MainTabNavigator } from './MainTabNavigator';
import { SystemStateStack } from './SystemStateStack';
import { BookingFlowStack } from './BookingFlowStack';
import { KYCStack } from './KYCStack';
import { LiveSessionStack } from './LiveSessionStack';
import { SafetySupportStack } from './SafetySupportStack';
import { PaymentScreen } from '../screens/booking/PaymentScreen';
import { IncomingCallScreen } from '../screens/chat/IncomingCallScreen';
import { VoiceCallScreen } from '../screens/chat/VoiceCallScreen';

import { useAuthStore } from '../store/slices/authStore';
import { chatSocketService } from '../services/socket/chatSocket.service';
import { customerCallManager } from '../services/call/customerCallManager';

const Stack = createStackNavigator();

export const RootNavigator = () => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOnboardingComplete = useAuthStore((state) => state.isOnboardingComplete);
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const rehydrate = useAuthStore((state) => state.rehydrate);

  console.log('[CustomerApp] RootNavigator render:', { isAuthenticated, isOnboardingComplete, isHydrated });

  useEffect(() => {
    // Restore session from AsyncStorage on boot.
    // isHydrated becomes true once this completes (success or failure).
    rehydrate();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    if (isAuthenticated) {
      void chatSocketService.connectGlobal(
        (signal) => {
          void customerCallManager.handleInboundSignal(signal);
        },
        () => {
          void customerCallManager.checkPendingCall();
        },
      );
      void customerCallManager.checkPendingCall();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          void customerCallManager.checkPendingCall();
        }
      });
      const pollTimer = setInterval(() => {
        void customerCallManager.checkPendingCall();
      }, 8000);
      (pollTimer as any)?.unref?.();
      return () => {
        sub.remove();
        clearInterval(pollTimer);
      };
    } else {
      chatSocketService.disconnectAll();
    }
  }, [isHydrated, isAuthenticated]);

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!isHydrated ? (
        // Show splash until session is restored (or confirmed absent)
        <Stack.Screen name="SplashScreen" component={SplashScreen} />
      ) : !isAuthenticated ? (
        <Stack.Screen name="AuthStack" component={AuthStack} />
      ) : !isOnboardingComplete ? (
        <Stack.Screen name="OnboardingStack" component={OnboardingStack} />
      ) : (
        <Stack.Screen name="MainTabNavigator" component={MainTabNavigator} />
      )}

      {/* System state and modal screens */}
      <Stack.Screen name="ForceUpdateScreen" component={ForceUpdateScreen} options={{ presentation: 'modal' }} />
      <Stack.Screen name="MaintenanceModeScreen" component={MaintenanceModeScreen} options={{ presentation: 'modal' }} />
      <Stack.Screen name="NetworkErrorScreen" component={NetworkErrorScreen} options={{ presentation: 'modal' }} />
      <Stack.Screen name="SystemStateStack" component={SystemStateStack} options={{ presentation: 'modal' }} />
      <Stack.Screen name="BookingFlowStack" component={BookingFlowStack} options={{ presentation: 'modal' }} />
      <Stack.Screen name="KYCStack" component={KYCStack} options={{ presentation: 'modal' }} />
      <Stack.Screen name="LiveSessionStack" component={LiveSessionStack} options={{ presentation: 'modal' }} />
      <Stack.Screen name="SafetySupportStack" component={SafetySupportStack} options={{ presentation: 'modal' }} />
      <Stack.Screen name="PaymentScreen" component={PaymentScreen} options={{ presentation: 'modal' }} />
      <Stack.Screen name="IncomingCallScreen" component={IncomingCallScreen} options={{ presentation: 'modal', gestureEnabled: false }} />
      <Stack.Screen name="VoiceCallScreen" component={VoiceCallScreen} options={{ presentation: 'modal', gestureEnabled: false }} />
    </Stack.Navigator>
  );
};
