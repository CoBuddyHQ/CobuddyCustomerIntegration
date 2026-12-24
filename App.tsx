/**
 * Sample React Native App
 * https://github.com/facebook/react-native
 *
 * @format
 */

import { GitHubUpdatePrompt } from './src/components/system/GitHubUpdatePrompt';
import { NotificationBannerHost } from './src/components/notifications/NotificationBannerHost';
import { ThemedAlertHost } from './src/components/ui/ThemedAlertHost';
import { AppLockGate } from './src/components/security/AppLockGate';
import { ActiveCallBanner } from './src/components/call/ActiveCallBanner';
import { registerCustomerNotificationNavigator } from './src/services/notifications/notificationRouter';
import { customerPushService } from './src/services/notifications/pushNotification.service';
import { useAuthStore } from './src/store/slices/authStore';
import { useAppLockStore } from './src/store/slices/appLockStore';
import { useThemeColors } from './src/theme/colors';
import { syncAndroidSystemBars, useThemeStore } from './src/theme/themeStore';
import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer, DefaultTheme, DarkTheme, createNavigationContainerRef } from '@react-navigation/native';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useHardwareBackLock } from './src/hooks/useSmartNavigation';
import { initAppStateSync, queryClient } from './src/services/serverState';
import { syncRemoteConfigAndMasterData } from './src/services/api/discovery.api';
import { FlowTracker } from './src/services/flowTracker';
import { customerCallManager } from './src/services/call/customerCallManager';

export const customerNavRef = createNavigationContainerRef<any>();

// Initialize i18n
import './src/i18n';

function App() {
  console.log('[CustomerApp] App rendering...');
  const isAuthenticated = useAuthStore((s) => Boolean(s.isAuthenticated));
  const { colors, isDark, mode } = useThemeColors();
  React.useEffect(() => {
    syncAndroidSystemBars(mode);
  }, [mode]);
  const navTheme = React.useMemo(
    () => ({
      ...(isDark ? DarkTheme : DefaultTheme),
      colors: {
        ...(isDark ? DarkTheme : DefaultTheme).colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.textPrimary,
        border: colors.border,
      },
    }),
    [isDark, colors],
  );
  // Global lock against double hardware back presses that corrupt react-native-screens
  useHardwareBackLock();

  React.useEffect(() => {
    console.log('[CustomerApp] App mounted');
    void useThemeStore.getState().hydrate();
    void useAppLockStore.getState().hydrate();
    customerCallManager.registerNavigationHandler((screen, params) => {
      if (!customerNavRef.isReady()) return;
      (customerNavRef.navigate as any)(screen, params);
    });
    registerCustomerNotificationNavigator((screen, params) => {
      if (!customerNavRef.isReady()) return;
      (customerNavRef.navigate as any)(screen, params);
    });
    queryClient.initPersistence().catch(() => {});
    syncRemoteConfigAndMasterData(false).catch(() => {});
    const cleanup = initAppStateSync(async () => {
      await syncRemoteConfigAndMasterData(false);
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
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider>
        <StatusBar
          barStyle={isDark ? 'light-content' : 'dark-content'}
          backgroundColor={colors.background}
          translucent
        />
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
        <ActiveCallBanner />
        <AppLockGate />
        <NotificationBannerHost />
        <ThemedAlertHost />
        <GitHubUpdatePrompt />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default App;
