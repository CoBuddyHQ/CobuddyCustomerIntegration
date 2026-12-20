/**
 * Sample React Native App
 * https://github.com/facebook/react-native
 *
 * @format
 */

import { GitHubUpdatePrompt } from './src/components/system/GitHubUpdatePrompt';
import { NotificationBannerHost } from './src/components/notifications/NotificationBannerHost';
import { ThemedAlertHost } from './src/components/ui/ThemedAlertHost';
import { registerCustomerNotificationNavigator } from './src/services/notifications/notificationRouter';
import { customerPushService } from './src/services/notifications/pushNotification.service';
import { useAuthStore } from './src/store/slices/authStore';
import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer, DefaultTheme, createNavigationContainerRef } from '@react-navigation/native';
import { RootNavigator } from './src/navigation/RootNavigator';
import { theme } from './src/theme';
import { useHardwareBackLock } from './src/hooks/useSmartNavigation';
import { initAppStateSync, queryClient } from './src/services/serverState';
import { syncRemoteConfigAndMasterData } from './src/services/api/discovery.api';
import { FlowTracker } from './src/services/flowTracker';
import { customerCallManager } from './src/services/call/customerCallManager';

export const customerNavRef = createNavigationContainerRef<any>();

// Initialize i18n
import './src/i18n';

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: theme.colors.background,
  },
};

function App() {
  console.log('[CustomerApp] App rendering...');
  const isAuthenticated = useAuthStore((s) => Boolean(s.isAuthenticated));
  // Global lock against double hardware back presses that corrupt react-native-screens
  useHardwareBackLock();

  React.useEffect(() => {
    console.log('[CustomerApp] App mounted');
    customerCallManager.registerNavigationHandler((screen, params) => {
      if (!customerNavRef.isReady()) return;
      (customerNavRef.navigate as any)(screen, params);
    });
    registerCustomerNotificationNavigator((screen, params) => {
      if (!customerNavRef.isReady()) return;
      (customerNavRef.navigate as any)(screen, params);
    });
    queryClient.initPersistence().catch(() => {});
    syncRemoteConfigAndMasterData(true).catch(() => {});
    const cleanup = initAppStateSync(async () => {
      await syncRemoteConfigAndMasterData(true);
    });
    return cleanup;
  }, []);

  React.useEffect(() => {
    if (isAuthenticated) {
      void customerPushService.initialize();
    } else {
      customerPushService.cleanup();
    }
  }, [isAuthenticated]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
        <NavigationContainer
          ref={customerNavRef}
          theme={navTheme}
          onStateChange={() => {
            if (customerNavRef.isReady()) {
              const currentRoute = customerNavRef.getCurrentRoute();
              if (currentRoute && currentRoute.name) {
                FlowTracker.saveActiveScreen(currentRoute.name);
              }
            }
          }}
        >
          <RootNavigator />
        </NavigationContainer>
        <NotificationBannerHost />
        <ThemedAlertHost />
        <GitHubUpdatePrompt />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default App;
