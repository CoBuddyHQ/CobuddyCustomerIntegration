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
import { useAccountStatusStore } from '../store/slices/accountStatusStore';
import { useAdminValues, adminValues } from '../config/adminValues';
import { shouldForceUpdate } from '../utils/appVersion';
import { syncRemoteConfigAndMasterData } from '../services/api/discovery.api';
import { chatSocketService } from '../services/socket/chatSocket.service';
import { customerCallManager } from '../services/call/customerCallManager';
import { AccountSuspendedScreen } from '../screens/system/AccountSuspendedScreen';
import { AccountDeactivatedScreen } from '../screens/system/AccountDeactivatedScreen';
import { AccountUnderManualReviewScreen } from '../screens/system/AccountUnderManualReviewScreen';
import { AccountReactivationRequestScreen } from '../screens/system/AccountReactivationRequestScreen';
import { PolicyViolationNoticeScreen } from '../screens/system/PolicyViolationNoticeScreen';

const Stack = createStackNavigator();

export const RootNavigator = () => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOnboardingComplete = useAuthStore((state) => state.isOnboardingComplete);
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const rehydrate = useAuthStore((state) => state.rehydrate);
  const userId = useAuthStore((state) => state.user?.id || null);
  const accountStatus = useAccountStatusStore((state) => state.accountStatus);
  const restoreStatus = useAccountStatusStore((state) => state.restoreStatus);
  useAdminValues();

  const maintenanceActive = Boolean(adminValues.configLoaded && adminValues.appConfig.maintenanceMode);
  const forceUpdateActive = shouldForceUpdate(adminValues.configLoaded, adminValues.appConfig);
  const isAccountRestricted =
    accountStatus === 'suspended' || accountStatus === 'deactivated' || accountStatus === 'under_review';

  console.log('[CustomerApp] RootNavigator render:', { isAuthenticated, isOnboardingComplete, isHydrated, accountStatus });

  useEffect(() => {
    rehydrate();
    void restoreStatus();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    if (isAuthenticated && userId) {
      void useAccountStatusStore.getState().refreshStatus();
    } else if (!isAuthenticated && accountStatus === 'active') {
      void useAccountStatusStore.getState().clearAccountStatus();
    }
  }, [isHydrated, isAuthenticated, userId, accountStatus]);

  useEffect(() => {
    if (!isHydrated) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void syncRemoteConfigAndMasterData(false).catch(() => {});
        if (isAuthenticated || isAccountRestricted) {
          void useAccountStatusStore.getState().refreshStatus();
        }
      }
    });
    return () => sub.remove();
  }, [isHydrated, isAuthenticated, isAccountRestricted]);

  useEffect(() => {
    if (!isHydrated) return;
    if (isAuthenticated && !isAccountRestricted && !maintenanceActive && !forceUpdateActive) {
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
        if (AppState.currentState === 'active' && !chatSocketService.isConnected()) {
          void customerCallManager.checkPendingCall();
        }
      }, 20000);
      (pollTimer as any)?.unref?.();
      return () => {
        sub.remove();
        clearInterval(pollTimer);
      };
    } else {
      chatSocketService.disconnectAll();
    }
  }, [isHydrated, isAuthenticated, isAccountRestricted, maintenanceActive, forceUpdateActive]);

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!isHydrated ? (
        <Stack.Screen name="SplashScreen" component={SplashScreen} />
      ) : maintenanceActive ? (
        <Stack.Screen name="MaintenanceModeScreen" component={MaintenanceModeScreen} options={{ gestureEnabled: false }} />
      ) : forceUpdateActive ? (
        <Stack.Screen name="ForceUpdateScreen" component={ForceUpdateScreen} options={{ gestureEnabled: false }} />
      ) : accountStatus === 'suspended' ? (
        <>
          <Stack.Screen name="AccountSuspendedScreen" component={AccountSuspendedScreen} options={{ gestureEnabled: false }} />
          <Stack.Screen name="AccountReactivationRequestScreen" component={AccountReactivationRequestScreen} />
          <Stack.Screen name="PolicyViolationNoticeScreen" component={PolicyViolationNoticeScreen} />
          <Stack.Screen name="AccountUnderManualReviewScreen" component={AccountUnderManualReviewScreen} />
        </>
      ) : accountStatus === 'deactivated' ? (
        <>
          <Stack.Screen name="AccountDeactivatedScreen" component={AccountDeactivatedScreen} options={{ gestureEnabled: false }} />
          <Stack.Screen name="AccountReactivationRequestScreen" component={AccountReactivationRequestScreen} />
        </>
      ) : accountStatus === 'under_review' ? (
        <>
          <Stack.Screen name="AccountUnderManualReviewScreen" component={AccountUnderManualReviewScreen} options={{ gestureEnabled: false }} />
          <Stack.Screen name="AccountReactivationRequestScreen" component={AccountReactivationRequestScreen} />
        </>
      ) : !isAuthenticated ? (
        <Stack.Screen name="AuthStack" component={AuthStack} />
      ) : !isOnboardingComplete ? (
        <Stack.Screen name="OnboardingStack" component={OnboardingStack} />
      ) : (
        <>
          <Stack.Screen name="MainTabNavigator" component={MainTabNavigator} />
          <Stack.Screen name="NetworkErrorScreen" component={NetworkErrorScreen} options={{ presentation: 'modal' }} />
          <Stack.Screen name="SystemStateStack" component={SystemStateStack} options={{ presentation: 'modal' }} />
          <Stack.Screen name="BookingFlowStack" component={BookingFlowStack} options={{ presentation: 'modal' }} />
          <Stack.Screen name="KYCStack" component={KYCStack} options={{ presentation: 'modal' }} />
          <Stack.Screen name="LiveSessionStack" component={LiveSessionStack} options={{ presentation: 'modal' }} />
          <Stack.Screen name="SafetySupportStack" component={SafetySupportStack} options={{ presentation: 'modal' }} />
          <Stack.Screen name="PaymentScreen" component={PaymentScreen} options={{ presentation: 'modal' }} />
          <Stack.Screen name="IncomingCallScreen" component={IncomingCallScreen} options={{ presentation: 'modal', gestureEnabled: false }} />
          <Stack.Screen name="VoiceCallScreen" component={VoiceCallScreen} options={{ presentation: 'modal', gestureEnabled: false }} />
        </>
      )}
    </Stack.Navigator>
  );
};
