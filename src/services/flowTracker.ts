/**
 * CoBuddy Customer — Production Flow Tracker & Reconciliation System
 *
 * Implements 3-Level State Management:
 *  - Level 1: UI Component State (forms, inputs, animations)
 *  - Level 2: Local Persistence (AsyncStorage - flow caching, active screen)
 *  - Level 3: Backend Authoritative State (the single source of truth)
 *
 * Rule: Backend state ALWAYS wins on conflict.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { profileApi, kycApi } from './api';
import { nextKycSyncSeq, useAuthStore } from '../store/slices/authStore';

export type FlowType = 'ONBOARDING' | 'KYC' | 'BOOKING' | 'SESSION' | 'PAYMENT';

export interface FlowState {
  flowType: FlowType;
  currentStep: string;
  completedSteps: string[];
  lastAttemptedStep?: string;
  lastSuccessfulStep?: string;
  lastUpdatedAt: string;
}

const FLOW_TRACKER_PREFIX = 'cb_flow_state_';
const ACTIVE_SCREEN_KEY = 'cb_active_screen';

export const FlowTracker = {
  /**
   * Log flow action in development
   */
  log(flow: FlowType, screen: string, action: string, status: 'START' | 'SUCCESS' | 'FAILURE', details?: any) {
    if (__DEV__) {
      console.log(`[FlowTracker:${flow}] ${screen} → ${action} [${status}]`, details ?? '');
    }
  },

  /**
   * Save currently active screen so reload stays on exact screen
   */
  async saveActiveScreen(screenName: string): Promise<void> {
    try {
      await AsyncStorage.setItem(ACTIVE_SCREEN_KEY, screenName);
    } catch {
      // Non-critical
    }
  },

  /**
   * Get last active screen before reload
   */
  async getActiveScreen(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(ACTIVE_SCREEN_KEY);
    } catch {
      return null;
    }
  },

  /**
   * Level 2 Local Persistence: Save cached flow state
   */
  async saveFlowState(customerId: string, flowState: FlowState): Promise<void> {
    try {
      const key = `${FLOW_TRACKER_PREFIX}${customerId}_${flowState.flowType}`;
      await AsyncStorage.setItem(key, JSON.stringify(flowState));
    } catch {
      // Non-critical local caching failure
    }
  },

  /**
   * Level 2 Local Persistence: Get cached flow state
   */
  async getFlowState(customerId: string, flowType: FlowType): Promise<FlowState | null> {
    try {
      const key = `${FLOW_TRACKER_PREFIX}${customerId}_${flowType}`;
      const raw = await AsyncStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  /**
   * Clear flow tracker for account logout/switching
   */
  async clearAccountFlows(customerId: string): Promise<void> {
    try {
      const flows: FlowType[] = ['ONBOARDING', 'KYC', 'BOOKING', 'SESSION', 'PAYMENT'];
      const keys = flows.map((f) => `${FLOW_TRACKER_PREFIX}${customerId}_${f}`);
      keys.push(ACTIVE_SCREEN_KEY);
      await Promise.all(keys.map((k) => AsyncStorage.removeItem(k)));
    } catch {
      // Best-effort
    }
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // LEVEL 3: AUTHORITATIVE RECONCILIATION
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Clear active screen key from storage
   */
  async clearActiveScreen(): Promise<void> {
    try {
      await AsyncStorage.removeItem(ACTIVE_SCREEN_KEY);
    } catch {
      // Non-critical
    }
  },

  /**
   * Reconcile Onboarding flow against backend authoritative state.
   * Returns exact next screen to render.
   */
  async reconcileOnboarding(): Promise<{
    screenName: 'LegalConsentScreen' | 'LocationPermissionScreen' | 'NotificationPermissionScreen' | 'BasicProfileSetupScreen' | 'InterestSelectionScreen' | 'SafetyTutorialScreen' | 'TrustedContactsScreen' | 'MainTabNavigator';
    isOnboardingComplete: boolean;
    completedSteps: string[];
    currentStep: string;
  }> {
    try {
      const progress = await profileApi.getOnboardingProgress();
      const authStore = useAuthStore.getState();

      if (progress.isOnboardingComplete) {
        if (!authStore.isOnboardingComplete) {
          authStore.updateUser({ ...progress.customer, isOnboardingComplete: true } as any);
          useAuthStore.setState({ isOnboardingComplete: true });
        }
        await this.clearActiveScreen();
        return {
          screenName: 'MainTabNavigator',
          isOnboardingComplete: true,
          completedSteps: progress.completedSteps || [],
          currentStep: 'completed',
        };
      }

      const completed = progress.completedSteps || [];
      const backendStep = progress.currentStep || 'legal_consent';

      // Step mapping from backend step string to screen name
      const stepToScreen: Record<string, 'LegalConsentScreen' | 'LocationPermissionScreen' | 'NotificationPermissionScreen' | 'BasicProfileSetupScreen' | 'InterestSelectionScreen' | 'SafetyTutorialScreen' | 'TrustedContactsScreen'> = {
        'legal_consent': 'LegalConsentScreen',
        'location': 'LocationPermissionScreen',
        'notification': 'NotificationPermissionScreen',
        'profile_setup': 'BasicProfileSetupScreen',
        'interests': 'InterestSelectionScreen',
        'safety_tutorial': 'SafetyTutorialScreen',
        'trusted_contacts': 'TrustedContactsScreen',
      };

      let targetScreen = stepToScreen[backendStep] || 'LegalConsentScreen';

      // Check if user was already on an active screen in this session
      const lastScreen = await this.getActiveScreen();
      const stepOrder = [
        'LegalConsentScreen',
        'LocationPermissionScreen',
        'NotificationPermissionScreen',
        'BasicProfileSetupScreen',
        'InterestSelectionScreen',
        'SafetyTutorialScreen',
        'TrustedContactsScreen',
      ];
      const backendIndex = stepOrder.indexOf(targetScreen);

      // Backend authoritative step always takes precedence.
      // Only keep lastScreen if it matches the exact current backend step.
      if (lastScreen && stepOrder.includes(lastScreen)) {
        const lastIndex = stepOrder.indexOf(lastScreen);
        if (lastIndex === backendIndex) {
          targetScreen = lastScreen as any;
        }
      }

      this.log('ONBOARDING', targetScreen, 'reconcileOnboarding', 'SUCCESS', { completed, backendStep, lastScreen });

      return {
        screenName: targetScreen,
        isOnboardingComplete: false,
        completedSteps: completed,
        currentStep: backendStep,
      };
    } catch (e) {
      this.log('ONBOARDING', 'LegalConsentScreen', 'reconcileOnboarding', 'FAILURE', e);
      return {
        screenName: 'LegalConsentScreen',
        isOnboardingComplete: false,
        completedSteps: [],
        currentStep: 'legal_consent',
      };
    }
  },

  /**
   * Reconcile KYC flow against backend authoritative state.
   * Returns exact KYC screen to render.
   */
  async reconcileKyc(): Promise<{
    screenName: 'KYCIntroScreen' | 'DocumentVerificationScreen' | 'SelfieCaptureScreen' | 'LivenessDetectionScreen' | 'VerificationPendingScreen' | 'VerificationSuccessScreen' | 'VerificationRejectedScreen';
    status: string;
    currentStep: string;
    documentSubmitted: boolean;
    selfieSubmitted: boolean;
    livenessSubmitted: boolean;
  }> {
    try {
      const authState = useAuthStore.getState?.();
      const expectedUserId = authState?.user?.id ?? null;
      const requestSeq = typeof nextKycSyncSeq === 'function' ? nextKycSyncSeq() : undefined;
      const lastScreen = await this.getActiveScreen();
      const kycData = await kycApi.getKycStatus();
      const status = (kycData as any).status || 'unverified';
      authState?.applyAuthoritativeKycStatus?.(status, { expectedUserId, requestSeq });
      const documentSubmitted =
        typeof (kycData as any).documentSubmitted === 'boolean'
          ? (kycData as any).documentSubmitted
          : Boolean((kycData as any).kyc?.frontDocUrl);
      const selfieSubmitted =
        typeof (kycData as any).selfieSubmitted === 'boolean'
          ? (kycData as any).selfieSubmitted
          : Boolean((kycData as any).kyc?.selfieUrl);
      const livenessSubmitted =
        typeof (kycData as any).livenessSubmitted === 'boolean'
          ? (kycData as any).livenessSubmitted
          : Boolean((kycData as any).kyc?.livenessUrl);

      let screenName: 'KYCIntroScreen' | 'DocumentVerificationScreen' | 'SelfieCaptureScreen' | 'LivenessDetectionScreen' | 'VerificationPendingScreen' | 'VerificationSuccessScreen' | 'VerificationRejectedScreen' = 'KYCIntroScreen';

      if (status === 'verified' || status === 'approved') {
        screenName = 'VerificationSuccessScreen';
      } else if (status === 'rejected') {
        screenName = 'VerificationRejectedScreen';
      } else if (!documentSubmitted) {
        screenName = 'DocumentVerificationScreen';
      } else if (!selfieSubmitted) {
        screenName = 'SelfieCaptureScreen';
      } else if ((kycData as any).currentStep === 'LIVENESS' && !livenessSubmitted) {
        screenName = 'LivenessDetectionScreen';
      } else {
        screenName = 'VerificationPendingScreen';
      }

      // Backend authoritative state wins: never allow lastScreen to reopen a completed step
      if (lastScreen) {
        if (lastScreen === 'KYCIntroScreen' && !documentSubmitted) {
          screenName = 'KYCIntroScreen';
        } else if (lastScreen === 'DocumentVerificationScreen' && !documentSubmitted) {
          screenName = 'DocumentVerificationScreen';
        } else if (lastScreen === 'SelfieCaptureScreen' && documentSubmitted && !selfieSubmitted) {
          screenName = 'SelfieCaptureScreen';
        } else if (
          lastScreen === 'LivenessDetectionScreen' &&
          (kycData as any).currentStep === 'LIVENESS' &&
          selfieSubmitted &&
          !livenessSubmitted
        ) {
          screenName = 'LivenessDetectionScreen';
        }
      }

      this.log('KYC', screenName, 'reconcileKyc', 'SUCCESS', { status, documentSubmitted, selfieSubmitted, livenessSubmitted, lastScreen });

      return {
        screenName,
        status,
        currentStep: (kycData as any).currentStep || screenName,
        documentSubmitted,
        selfieSubmitted,
        livenessSubmitted,
      };
    } catch (e) {
      this.log('KYC', 'KYCIntroScreen', 'reconcileKyc', 'FAILURE', e);
      return {
        screenName: 'KYCIntroScreen',
        status: 'unverified',
        currentStep: 'DOCUMENT',
        documentSubmitted: false,
        selfieSubmitted: false,
        livenessSubmitted: false,
      };
    }
  },
};
