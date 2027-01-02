# CoBuddy Customer Mobile Application — React Native & TypeScript

[![React Native](https://img.shields.io/badge/React%20Native-0.86.0-61DAFB?style=flat-square&logo=react)](https://reactnative.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Redux Toolkit](https://img.shields.io/badge/Redux%20Toolkit-2.0+-764ABC?style=flat-square&logo=redux)](https://redux-toolkit.js.org/)
[![React Navigation](https://img.shields.io/badge/React%20Navigation-6.x-6B52AE?style=flat-square)](https://reactnavigation.org/)
[![License](https://img.shields.io/badge/License-Proprietary-blue.svg?style=flat-square)](LICENSE)

The **CoBuddy Customer Mobile App** is the flagship cross-platform mobile application for customers seeking vetted, trusted companions for social activities, dining, events, city tours, and lifestyle experiences. Built on modern **React Native** and **TypeScript**, the app features real-time companion discovery, secure multi-step booking lifecycles, KYC identity verification, in-app chat, payment processing, and safety emergency dispatch.

### Signed Android beta [v1.0.96](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.96)

[**Download Customer for ARM64**](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.96/CoBuddy-Customer_v1.0.96-arm64-v8a.apk) (59.54 MB) · [All releases](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases) · Companion [v1.0.155](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.155)

For a 64-bit ARM phone, choose **arm64-v8a**. Choose **x86_64** for an x86_64 emulator. Use **Universal** for 32-bit devices or if you are unsure. Install one APK per app.

| Android device | Download and checksum |
|:--|:--|
| 64-bit ARM phone (`arm64-v8a`) | [Download 59.54 MB](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.96/CoBuddy-Customer_v1.0.96-arm64-v8a.apk) · [SHA-256](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.96/CoBuddy-Customer_v1.0.96-arm64-v8a.apk.sha256) |
| x86_64 emulator | [Download 65.09 MB](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.96/CoBuddy-Customer_v1.0.96-x86_64.apk) · [SHA-256](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.96/CoBuddy-Customer_v1.0.96-x86_64.apk.sha256) |
| Universal | [Download 168.55 MB](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.96/CoBuddy-Customer-v1.0.96.apk) · [SHA-256](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.96/CoBuddy-Customer-v1.0.96.apk.sha256) |

**Status (Jan 2, 2027):** Book Now / Instant Booking (`booking-policy-v2`), exact unrounded radius (`3/5/10 km`), fresh live GPS & `venueLat`/`venueLng` radius check, zero default `9–21` slots, Admin `serviceHours` intersection, instant vs scheduled mode separation (`0 overlap`), shared cache isolation, `slotId` + `Asia/Kolkata` venue TZ verification, delivery-ack-gated booking notifications, honest SOS status copy, and `ws` DoS patch (`GHSA-8862-65x6-997w` / `GHSA-25qv-j4h4-x525`) are **all GREEN**: Customer [`9284fbd`](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/actions/runs/53309351265) (`v1.0.96`) · Companion [`6a87051`](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/actions/runs/53309387463) (`v1.0.155`, CI [`53309387448`](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/actions/runs/53309387448)) · Customer BE [`f6dd6ee`](https://github.com/CoBuddyHQ/CobuddyCustomerBackend/actions/runs/53310449070) · Companion BE [`bf89464`](https://github.com/CoBuddyHQ/CoBuddyCompanionBackend/actions/runs/53310425764) · Admin [`90fbfbc`](https://github.com/CoBuddyHQ/CoBuddy-Admin/actions/runs/53309312147) (Deploy [`53309312254`](https://github.com/CoBuddyHQ/CoBuddy-Admin/actions/runs/53309312254)). Live payments/payouts, `h3-js`/Redis geo index, external SOS contact provider, live Google Maps Android key, and Cashfree Azure egress remain **OFF / external config pending**. Physical 2-phone & Vivo Y56 Camera2 E2E remain **BLOCKED / NOT TESTED** (`adb devices` empty).

---

## Table of Contents

- [1. Mobile Architecture & Component Design](#1-mobile-architecture--component-design)
- [2. Screen Flows & User Journeys](#2-screen-flows--user-journeys)
- [3. Deep Technical Modules](#3-deep-technical-modules)
  - [3.1 KYC Verification Stack & Document Processing](#31-kyc-verification-stack--document-processing)
  - [3.2 Booking Lifecycle & Real-Time Sync](#32-booking-lifecycle--real-time-sync)
  - [3.3 Real-Time WebSocket Chat](#33-real-time-websocket-chat)
  - [3.4 State Management & Caching Architecture](#34-state-management--caching-architecture)
- [4. Project Structure](#4-project-structure)
- [5. Navigation Graph](#5-navigation-graph)
- [6. API Client & Networking Layer](#6-api-client--networking-layer)
- [7. Internationalization (i18n)](#7-internationalization-i18n)
- [8. Local Setup & Android / iOS Build Guide](#8-local-setup--android--ios-build-guide)
- [9. Quality Assurance & Test Suites](#9-quality-assurance--test-suites)
- [10. Android Beta Releases, CI/CD & Auto-Updates](#10-android-beta-releases-cicd--auto-updates)

---

## 1. Mobile Architecture & Component Design

The mobile architecture adheres to a clean layered pattern separating UI components, state management, API services, and native bridges:

```mermaid
flowchart TD
    subgraph UI["UI Presentation Layer"]
        Screens["Screens (Home, Discover, Bookings, Chat, Profile)"]
        Components["Atomic Design Components (Button, Card, Input, Badges)"]
        Nav["React Navigation 6 (Stack + Bottom Tabs)"]
    end

    subgraph State["State Management Layer"]
        Redux["Redux Toolkit (User, Auth, Booking, Chat Slices)"]
        ServerState["ServerState Query & FlowTracker"]
        Storage["Encrypted MMKV / AsyncStorage (Tokens & Session)"]
    end

    subgraph Network["Network & Real-time Layer"]
        AxiosClient["customerApiClient (Axios + Multipart Interceptors)"]
        SocketClient["Socket.IO Client (/chat Namespace)"]
    end

    subgraph Backend["CoBuddy Customer Backend"]
        REST["REST API (Port 4002 / 4402)"]
        WS["WebSocket Server"]
    end

    Screens --> Components
    Screens --> Nav
    Screens --> Redux
    Screens --> ServerState

    Redux --> Storage
    ServerState --> AxiosClient
    Screens --> SocketClient

    AxiosClient -->|HTTPS / JSON & Multipart| REST
    SocketClient -->|WSS / Real-time Events| WS
```

---

## 2. Screen Flows & User Journeys

The application orchestrates 5 primary user workflows:

```mermaid
flowchart LR
    subgraph Flow1["1. Auth & Onboarding"]
        Splash --> PhoneLogin --> OTPVerify --> LegalConsent --> Permissions --> ProfileSetup --> SafetyTutorial
    end

    subgraph Flow2["2. Discovery & Booking"]
        HomeScreen --> DiscoverScreen --> CompanionProfile --> ActivityVenue --> Summary --> RequestSent
    end

    subgraph Flow3["3. KYC Verification"]
        ProfileScreen --> KYCIntro --> DocUpload --> SelfieCapture --> Liveness --> VerificationPending --> VerifiedBadge
    end

    subgraph Flow4["4. In-Person Session"]
        BookingConfirmed --> CheckInOTP --> LiveSession --> SessionEnd --> RatingReview
    end
```

---

## 3. Deep Technical Modules

### 3.1 KYC Verification Stack & Document Processing

The KYC verification process enforces strict identity validation before bookings can be finalized:
* **Evidence Collection**: Supports Government ID uploads (Aadhaar Front/Back, PAN, Voter ID, Driving License, Passport) using device gallery or camera.
* **Multipart Handling**: Features an automatic Axios request interceptor in `customerApiClient.ts` that dynamically detects React Native `FormData` with `_parts` arrays, stripping default JSON headers so OkHttp assigns accurate `multipart/form-data; boundary=...` headers.
* **Smart Reconciliation**: The `FlowTracker.reconcileKyc()` engine queries the backend authoritative state upon stack entry, seamlessly resuming incomplete steps or navigating directly to `VerificationPendingScreen` or `VerificationSuccessScreen`.
* **Profile State Presentation**: The user profile dynamically transitions across 4 distinct states:
  * `unverified`: Red alert icon, prompts verification.
  * `pending`: Amber hourglass badge, displays *"Under review • Submitted documents being verified"*, CTA switches to *"Verification Under Review"*.
  * `verified`: Green check-decagram badge, displays *"Identity verified • Confirmed by CoBuddy"*, CTA switches to *"View Identity Details"*.
  * `rejected`: Red warning, prompts resubmission.

### 3.2 Booking Lifecycle & Real-Time Sync

* **Drafting & Validation**: Validates meeting duration (1–8 hours), verified companions, active city geofences, and minimum advance notice windows.
* **Pricing Breakdown**: Calculates companion base fee, platform service fee (15%), taxes, and wallet balance offsets.
* **State Synchronization**: Polls booking status via `serverState` queries while listening for real-time Companion counter-offers or acceptance via WebSockets.

### 3.3 Real-Time WebSocket Chat

* **Socket Isolation**: Connects to the `/chat` namespace using JWT bearer authentication.
* **Conversation Binding**: Uses unique server-generated `conversationId` hashes linking customer and companion.
* **Offline Caching**: Messages are cached locally in Redux and optimistic UI updates render sent messages instantly with delivery ticks.

### 3.4 State Management & Caching Architecture

* **Redux Slices**: Manages transient client state (active filters, unread counts, draft bookings, auth tokens).
* **Server State Reconciliation**: Uses a lightweight custom query cache with automatic stale-time invalidation and background re-fetching.
* **FlowTracker**: Tracks screen transitions and synchronizes onboarding progress with backend checkpoints so users can resume exactly where they left off.

---

## 4. Project Structure

```text
cobuddycustomerupdated/
├── android/                       # Native Android project (Gradle, Kotlin, Java)
├── ios/                           # Native iOS project (Xcode, CocoaPods, Swift)
├── src/
│   ├── assets/                    # Static images, vectors, and illustration assets
│   ├── components/                # Reusable UI component library
│   │   ├── common/                # Buttons, Header, Badge, Card, Avatar
│   │   ├── booking/               # DurationPicker, PriceSummary, BookingCard
│   │   ├── onboarding/            # StepProgress, LegalModal, PermissionPrompt
│   │   └── ui/                    # Modals, Toast, Spinner, Divider
│   ├── config/
│   │   └── env.ts                 # Environment configurations & backend switcher
│   ├── hooks/                     # Custom React hooks (useSmartNavigation, useAuth)
│   ├── i18n/                      # Multi-language translation dictionaries
│   │   └── locales/               # en, hi JSON locale files
│   ├── navigation/                # React Navigation configuration
│   │   ├── RootNavigator.tsx      # Main application router
│   │   ├── MainTabNavigator.tsx   # Bottom tab bar (Home, Discover, Bookings, etc.)
│   │   └── KYCStack.tsx           # KYC verification stack router
│   ├── screens/                   # Screen components organized by domain
│   │   ├── auth/                  # PhoneLoginScreen, OTPVerificationScreen
│   │   ├── onboarding/            # LegalConsent, BasicProfileSetup, SafetyTutorial
│   │   ├── home/                  # HomeScreen, CompanionProfileScreen
│   │   ├── discover/              # DiscoverScreen, FilterModal
│   │   ├── booking/               # ActivitySelection, BookingSummary, PaymentScreen
│   │   ├── chat/                  # ChatListScreen, CompanionChatScreen
│   │   ├── verify/                # DocumentUpload, SelfieCapture, VerificationPending
│   │   ├── profile/               # ProfileScreen, EditProfile, SavedProfiles
│   │   └── wallet/                # WalletScreen, TransactionHistory
│   ├── services/                  # Business services & networking
│   │   ├── api/                   # Typed API service modules (kyc, booking, auth)
│   │   │   ├── customerApiClient.ts # Central Axios instance with interceptors
│   │   │   └── kyc.api.ts         # KYC document upload calls
│   │   ├── flowTracker.ts         # Multi-step onboarding & KYC reconciler
│   │   └── socket/                # Socket.IO connection manager
│   ├── store/                     # Redux Toolkit store & slices
│   │   ├── index.ts               # Root store configuration
│   │   └── slices/                # authSlice, bookingSlice, chatSlice
│   └── theme/                     # Global typography, color palette & styling
├── __tests__/                     # Jest unit and contract test suites
├── App.tsx                        # Root application component
├── index.js                       # React Native entry point
├── package.json                   # NPM dependencies and scripts
└── tsconfig.json                  # TypeScript compiler options
```

---

## 5. Navigation Graph

```text
RootNavigator
 ├── AuthStack
 │    ├── PhoneLoginScreen
 │    └── OTPVerificationScreen
 ├── OnboardingStack
 │    ├── LegalConsentScreen
 │    ├── LocationPermissionScreen
 │    ├── NotificationPermissionScreen
 │    ├── BasicProfileSetupScreen
 │    └── SafetyTutorialScreen
 ├── MainTabNavigator (Bottom Tabs)
 │    ├── HomeScreen (Tab 1)
 │    ├── DiscoverScreen (Tab 2)
 │    ├── BookingsScreen (Tab 3)
 │    ├── ChatListScreen (Tab 4)
 │    └── ProfileScreen (Tab 5)
 ├── BookingStack
 │    ├── ActivitySelectionScreen
 │    ├── VenueTimeScreen
 │    ├── BookingSummaryScreen
 │    └── PaymentScreen
 ├── KYCStack
 │    ├── KYCIntroScreen
 │    ├── DocumentVerificationScreen (Step 1)
 │    ├── SelfieCaptureScreen (Step 2)
 │    ├── LivenessDetectionScreen (Step 3)
 │    ├── VerificationPendingScreen
 │    ├── VerificationSuccessScreen
 │    └── VerificationRejectedScreen
 └── ChatStack
      └── CompanionChatScreen
```

---

## 6. API Client & Networking Layer

All communication with the Customer Backend is handled via `customerApiClient`:
* **Base URL Resolution**: Automatically maps to `http://10.0.2.2:4002/api/v1` for Android Emulators, `http://localhost:4002/api/v1` for iOS Simulators, or remote production endpoints configured in `.env`.
* **Automatic Authorization**: Injects `Authorization: Bearer <accessToken>` from secure token storage on every outgoing request.
* **Token Refresh Lock**: Synchronizes parallel 401 Unauthorized responses using a unified refresh promise queue, preventing token storms.
* **Multipart Interceptors**: Automatically strips JSON Content-Type headers when sending `FormData`, allowing React Native native network layers to set proper multipart boundaries.

---

## 7. Internationalization (i18n)

The app features full English and Hindi language localization powered by `react-i18next`:
* Modular JSON translation dictionaries in `src/i18n/locales/en/` and `src/i18n/locales/hi/`.
* Contextual keys covering all UI labels, alert dialogs, accessibility tags, and error notifications.

---

## 8. Local Setup & Android / iOS Build Guide

### Prerequisites
* Node.js $\ge$ 20.x
* Java Development Kit (JDK 17)
* Android SDK & Android Studio (with API 34+ system image)
* Xcode $\ge$ 15 (for macOS / iOS builds)
* React Native CLI

### Setup Instructions

1. **Install Dependencies**:
   ```bash
   cd cobuddycustomerupdated
   npm install
   ```

2. **iOS Pod Installation (macOS only)**:
   ```bash
   cd ios && pod install && cd ..
   ```

3. **Configure Environment Variables**:
   Create a `.env` file in the root folder:
   ```env
   CUSTOMER_API_URL=http://10.0.2.2:4002/api/v1
   SOCKET_URL=http://10.0.2.2:4002
   ENABLE_LOGGING=true
   REQUEST_TIMEOUT_MS=30000
   ```

4. **Start Metro Bundler**:
   ```bash
   npm start
   ```

5. **Run on Android Emulator**:
   ```bash
   npm run android
   ```

6. **Run on iOS Simulator**:
   ```bash
   npm run ios
   ```

---

## 9. Quality Assurance & Test Suites

The app includes comprehensive Jest test suites covering unit logic, presentation components, API contracts, and navigation flows:

```bash
# Run all tests
npm test

# Run tests in watch mode
npm test -- --watch

# Run TypeScript type-checking
npx tsc --noEmit
```
* TypeScript passed. All 162 tests in 45 Jest suites passed in CI for [v1.0.51](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.51).

---

## 10. Android Beta Releases, CI/CD & Auto-Updates

* [**Download Customer for ARM64**](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.51/CoBuddy-Customer_v1.0.51-arm64-v8a.apk) · [Other builds and checksums](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.51)
* **Automated CI/CD Workflow**: [CoBuddy Customer Android Beta Release](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/actions/workflows/android-beta-release.yml) — runs TypeScript + Jest checks on `main`, signs the APK using the configured `COBUDDY_RELEASE_*` repository secrets, saves the signed APK as a workflow artifact, and publishes versioned pre-releases (`v1.0.<run_number>`).
* [GitHubUpdatePrompt](src/components/system/GitHubUpdatePrompt.tsx) checks the [release feed](src/services/releaseUpdates.ts) at launch and on return to the foreground. It selects the matching APK when available, falling back to Universal. Older builds offer Universal on the first update. Android asks for installation confirmation.
* **Signing & Release Setup Guide**: See [docs/ANDROID_AUTO_UPDATE.md](docs/ANDROID_AUTO_UPDATE.md).
* **Companion App & Organization**: [CoBuddy Companion Repository](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration) · [Companion Releases](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases) · [CoBuddyHQ Overview](https://github.com/CoBuddyHQ)

---

## 11. Current Deployment & Integration Notes (December 2026)

* **Azure Customer API**: `https://cobuddy-customer-api-avinash-gshhhhfbdrf2dab4.indiasouthcentral-01.azurewebsites.net/api/v1`
* **Azure Companion API**: `https://cobuddy-companion-api-avinash-huhdawdkgjhedsgy.indiasouthcentral-01.azurewebsites.net/api/v1`
* **Auth & Simulated Payment Notes**:
  * **Customer Azure OTP**: QA bypass OTP is currently active on `cobuddy-customer-api-avinash` (`POST /api/v1/auth/send-otp` returned `200`, `otpChannel: "bypass"`).
  * **Simulated Payments**: Direct payment bypass (`confirmBookingPayment` / `simulated_signature`) is enabled only when `NODE_ENV !== 'production'` and is rejected in production deployments.
* **Latest Merged Changes (PR #9)**: MSG91 OTP widget integration with QA bypass, profile photo preview/URL normalization, live stale-session reconciliation, and backend S2S payment reconciliation support.
* See [Android beta releases](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases) for versioned APKs and checksums.

---

## 12. December 17, 2026 Update — Notifications, Uploads, Checkout & DigiLocker

* **Mobile Push & Heads-Up Notification UX**: Added native Android `CoBuddyNotificationsModule` (7 `IMPORTANCE_HIGH` channels + local system-tray alerts + tap intent forwarding), dark-and-gold foreground `NotificationBannerHost`, top-level background handler, unread-inbox watcher, and deep-link routing. *(For closed/killed-app FCM pushes, install `@react-native-firebase/app` + `@react-native-firebase/messaging`, place `android/app/google-services.json`, and configure `FIREBASE_*` env vars on the backend.)*
* **Photo Upload & Media Fixes**: Android 13+ System Photo Picker, `Data Saver`/`Standard`/`High Quality` upload-quality preference wired into `mediaPicker.ts`, `60s` upload timeouts on Incident/Support/Profile/Chat uploads, `.webp`/MIME normalization, and distinct chat photo stages (`Uploading photo...` → `Sending message...` → `Photo sent` / `Retry`).
* **Transparent Checkout & Honest Settings**: Checkout breakdown now explicitly shows the payment gateway fee line (`₹0 (No extra fee)` unless backend returns one). `DataCacheScreen` honestly notes that Wi-Fi-only auto-download caching is not active yet.
* **Verification**: `tsc --noEmit` exit `0`, Jest **40/40 suites (138/138 tests) PASS**.

---

## 13. December 20, 2026 Update — KoBuddy Rebrand, KB Icon, Live-Camera KYC & Booking Gate (`0f5ce79`)

* **KoBuddy Display Rebrand & Dual KB Icon**: App launcher label updated to **KoBuddy Customer** (`strings.xml`, 37 English i18n locale files) with the new **gold-on-navy KB** adaptive icon (`com.cobuddycustomer` package ID and release signing key preserved for in-place updates).
* **Live-Camera-Only KYC Selfie & Dual KYC**: Removed `"Choose from Gallery"` from `SelfieCaptureScreen` (live camera only, compact framing, `"Open Camera Settings"` fallback); added **`DigiLocker | Upload Photo`** 2-tab switcher on `DocumentVerificationScreen` (camera/gallery retained for ID card upload).
* **Mandatory KYC Booking Gate UX**: `BookingSummaryScreen` warns unverified customers with a direct `Verify Now` link and handles `403 KYC_REQUIRED` with a `"Complete KYC Verification"` action opening `KYCStack`.
* **Fee Breakdown & Pending Icon Fixes**: `PaymentScreen` & `BookingDetailScreen` display `Discount` (when `> 0`) and gateway fee wording; replaced invalid `VerificationPendingScreen` `?` icon glyphs with verified MaterialCommunityIcons.
* **Verification**: `tsc --noEmit` exit `0`, Jest **40/40 suites (138/138 tests) PASS**; published APK [v1.0.42](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.42) (`130.8 MB`) · [Companion v1.0.92](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.92) · [Org README](https://github.com/CoBuddyHQ/.github).

---

## 14. December 21, 2026 Update — Booking KYC Card Polish, Validation Audit & Themed Alerts

* **Booking Summary KYC Notice Polish (`BookingSummaryScreen.tsx`)**: Replaced the stacked duplicate banner and raw red `HTTP 403 · Ref <uuid>` text with one unified dark-gold status card and a single responsive CTA (`Complete KYC Verification` / `Check KYC Status` / `Re-verify Identity`, truncated 8-char `Ref:` only when returned by the server, plus `prevIsKycVerifiedRef` guard so stale cached `'verified'` state never hides a backend `403 KYC_REQUIRED`). The mandatory fail-closed KYC gate remains enforced.
* **Form Validation & Input Consistency Audit**: Hardened `src/utils/validation.ts` (Unicode names, strict `DD/MM/YYYY`, exact age 18–120, E.164 phone normalization, Aadhaar/VID/PAN/DL/Passport/Voter ID format checks), `OTPInput`, `PhoneLoginScreen`, `OTPVerificationScreen`, `LegalConsentScreen` (explicit Privacy Policy checkbox & accessibility roles), `BasicProfileSetupScreen`, `EditProfileScreen` (`bio` limit aligned to `300`), `DocumentVerificationScreen`, and `TrustedContactsScreen`.
* **Themed Alerts & Audit Fixes**: Added dark-gold `ThemedAlertHost`, session/call/notification router fixes, `BookingDetailScreen` paid-gate guard, and `SavedProfilesScreen` hardening.
* **Verification**: `tsc --noEmit` exit `0`, Jest **44/44 suites (148/148 tests) PASS** (`_worktrees/` excluded). Pushing to `main` triggers [android-beta-release.yml](.github/workflows/android-beta-release.yml) for the next signed APK.
* **Paired Companion Fix (Dec 21, 2026)**: Companion `msg91-widget.ts` now handles MSG91 `invisibleVerified` tokens server-side (matching Customer's verified widget flow).

---

## 15. December 21, 2026 (Batch 2) — Gallery Carousel, Native Biometric App Lock & Dark/Light Theme

* **Companion Profile Carousel & Lightbox (`CompanionProfileScreen.tsx`)**: Separated the `heroPhotoHeight` image stage from `heroOverlay` so `• • •` pagination dots stay visible above `statsRow`, added a `1/N` counter pill, lazy `FlatList` paging for up to 10 photos, swipe-snap fix, and a tap-to-open full-screen photo viewer `Modal`.
* **Native Android Biometric Lock & `FLAG_SECURE`**: Added `CoBuddyBiometricModule.kt` (`androidx.biometric:biometric:1.1.0`, `USE_BIOMETRIC`), `biometricService.ts`, `appLockStore.ts`, and `AppLockGate.tsx`. `AppLockScreen` now requires real Android fingerprint/face/screen-lock verification before enabling, enforces cold-start & background timeout locking, and applies native `FLAG_SECURE` for Hide Screen in App Switcher.
* **Real Dark / Light Theme Toggle**: Added `themeStore.ts`, `lightColors`/`useThemeColors()`, and a **Dark Mode** switch in `SettingsHubScreen` updating `NavigationContainer`, `StatusBar`, `AppLockGate`, `SettingsHubScreen`, and `AppLockScreen` live. *(Legacy static `StyleSheet` screens remain dark pending refactor.)*
* **Refund Copy & Settings Honesty**: Fixed `CancelBookingScreen` to state original payment method (`5–7 business days`) instead of instant wallet credit; clarified `Receipt Email (saved on device)` in `AccountSettingsScreen`.
* **Verification**: `tsc --noEmit` exit `0`; `appLockAndTheme` (`3/3`), `App.test`, `themedAlertHost`, `companionProfileScreen`, `bookingPaymentPreview` (**13/13**) PASS. Published APK: [v1.0.44](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.44) (run `50679556778` **success**, `21f3173`, native `CoBuddyBiometricModule` compiled) · Paired Companion: [v1.0.99](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.99) (run `50729446166` **success**, `440f873`).


---

## 16. December 21, 2026 (Batch 3) — Full-App Dark/Light Theme, Screenshots Enabled, Biometric & Background Calling

* **Live Dark / Light Theme Across All Screens**: Expanded semantic tokens (`onPrimary`, `surfaceElevated`, `inputBg`, `glassBg`, `hairline`, `subtleTint`, `switchTrackOff`), added `useThemedStyles()`, converted `104` screens/components via `ts-morph` AST codemod, and migrated `MainTabNavigator`, `KYCStack`, `OnboardingStack`, `GlassCard`, `Button`, `ThemedAlertHost`, and `SettingsHubScreen` live with dark-text-on-gold contrast protection (`onPrimary`).
* **Screenshot Blocking (`FLAG_SECURE`) Removed & Biometric Fixes**: Fixed Customer's `hideScreen: true` default bug so screenshots work freely (cleared on `MainActivity.onCreate()` and `hydrate()` + removed the blocking switch); added `Lifecycle.State.RESUMED` check in `CoBuddyBiometricModule.kt`, `authInFlight`/`suppressLockUntil` loop prevention, retry timer on `ACTIVITY_NOT_READY`, cross-account logout reset, and server sync handling for `false`.
* **Settings Reorganized (Zero Duplicates)**: Consolidated all security controls under **SECURITY & PRIVACY** in `SettingsHubScreen.tsx` (`App Lock & Fingerprint`, `Active Sessions`, `App Permissions`, `Safety & SOS Settings`, `Blocked Users`) and removed duplicated inline toggles / Support / Legal rows from `ProfileScreen.tsx`.
* **Calling Background Support & Bug Fixes**: Added `CallForegroundService.kt` (`foregroundServiceType="microphone"` with Hang Up action), upgraded `CallAudioModule.kt` (thread-safe lock, audio focus abandon + listener, headset/Bluetooth priority on API 31+, looping ringtone respecting `ringerMode`, proximity screen-off wake lock, `invalidate()` cleanup), added `ACCESS_NETWORK_STATE`, `BLUETOOTH_CONNECT`, `WAKE_LOCK`, `FOREGROUND_SERVICE_MICROPHONE`, `USE_FULL_SCREEN_INTENT` (no `READ_CONTACTS` — in-app VoIP does not use phonebook), added `ActiveCallBanner.tsx`, fixed stale `'ended'` auto-close, `IncomingCallScreen` accept/decline race, `gestureEnabled: false`, dynamic JWT sockets, post-`await` `callId` guards, ICE-restart SDP dedup, and `resetForLogout()`.
* **Verification**: `tsc --noEmit` exit `0`; full Jest **83/83 suites (293/293 tests) PASS**. Published: [v1.0.49](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.49) (run `50742995620` **success**, `e53f2cd`, ARM64 `44.71 MB` / x86_64 `49.22 MB` / Universal `130.81 MB`) · Paired Companion: [v1.0.103](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.103) (run `50743017463` **success**, `44d109a`) · Azure deploys: Customer `50742969401`, Companion `50742977870` (**success**).

---

## 17. December 21, 2026 (Batch 4) — Media Origin Fixes, Multi-Device Logout, Chat Ticks/Edit/Unsend, Audio+Video Calling & Perf

* **Companion Media Visibility**: Added `resolveCompanionMediaUrl` (`chatMedia.ts`) routing `/uploads/public/companions/...` and LAN origins to Companion Azure HTTPS across `companionProfileMapper.ts`, `SavedProfilesScreen.tsx`, and `CompanionCard.tsx`; `ChatListScreen.tsx` now renders real `avatarUrl` photos with initials fallback.
* **Multi-Device Session Logout**: Handled `session_revoked` Socket.IO events in `chatSocket.service.ts` and `authStore.ts` to clear tokens, disconnect sockets, and reset `accountStatusStore` immediately on remote logout/ban.
* **Chat Receipts, Edit & Unsend (`CompanionChatScreen.tsx`, `chat.api.ts`)**: Real sent/delivered/double-blue (`#0284C7`) ticks, `markConversationAsDelivered`/`markConversationAsRead`, long-press **Edit** (15m) & **Unsend for Everyone** modals, `edited` label, and unsent tombstones.
* **Audio + Video Calling & Return-to-Call**: Fixed WebRTC `getUserMedia`/`addTrack` race and API 30+ `RECORD_AUDIO` FGS crash, added `FOREGROUND_SERVICE_CAMERA` + `Return`/`Hang Up` notification actions (`CallForegroundService.kt`), `setProximityDisabled`, event-driven `ActiveCallBanner.tsx` (`zIndex: 10000`), light-mode contrast fix, and full **Video Calling** (`ENABLE_VIDEO_CALL: true`, `<RTCView>` PiP, flip/toggle camera, audio→video upgrade consent modal).
* **Latency & Polling**: Socket-gated `AppState`-aware fallback polls (`10s` chat, `20s` call, `30s` push/home, `10s` booking detail) and cached startup sync (`syncRemoteConfigAndMasterData(false)`).
* **Verification**: `tsc --noEmit` exit `0`; CI Jest **45/45 suites (162/162 tests) PASS**. Published: [v1.0.50](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.50) (run `50750774625` **success**, `5db65f9`, ARM64 `44.74 MB` / x86_64 `49.25 MB` / Universal `130.84 MB`) · Paired Companion: [v1.0.104](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.104) (run `50750786933` **success**, `d9112dd`) · Azure deploys: Customer `50751176518`, Companion `50751186666` (**success**).

---

## 18. December 21, 2026 (Batch 4.1) — Video Calling Removed (Audio-Only Voice Calling Kept)

* **Removed Video Calling**: Set `ENABLE_VIDEO_CALL: false`, removed `FOREGROUND_SERVICE_CAMERA` and `camera` FGS type from `AndroidManifest.xml`/`CallForegroundService.kt`, removed `<RTCView>` / camera toggle / flip / audio→video upgrade modal from `VoiceCallScreen.tsx`, removed Video Call button from `CompanionChatScreen.tsx`, and simplified `customerCallManager.ts` + `ActiveCallBanner.tsx` to voice-only while retaining **all audio calling fixes and notification `Return`/`Hang Up` actions**.
* **Published**: [v1.0.51](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.51) (run `50755154072` **success**, `0d4f8f5`, ARM64 `44.73 MB` / x86_64 `49.23 MB` / Universal `130.83 MB`) · Paired Companion: [v1.0.105](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.105) (run `50755164094` **success**, `40b7d9d`) · Azure deploys: Customer `50755133894`, Companion `50755142639` (**success**).

---

## 19. December 24, 2026 (Batch 5) — Razorpay Test Mode Checkout & Bypass Removal

* **Published**: [v1.0.52](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.52) (run `51619659265` **success**, `03aecd0`, ARM64 `44.72 MB` / x86_64 `49.23 MB` / Universal `130.83 MB`) · Paired Companion: [v1.0.106](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.106) (run `51619672184` **success**, `cc28d57`) · Azure deploys: Customer `51620590339` (`d91bac6`), Companion `51620858805` (`a47527e`).
* **`PaymentScreen.tsx` & `AddMoneyScreen.tsx`**: Added prominent **`TEST MODE – NO REAL CHARGE`** banner, removed direct `Demo Pay` / `Demo Top-up` / `simulated_signature` bypasses, displayed supported **UPI / Card / Net Banking** methods with official Razorpay test values, added **Test Mode QR Demo Notice Modal** (`DEMO ONLY – NO REAL DEBIT`), paise-accurate price-drift check, **Cancel Attempt** (`markOrderFailed`), **Retry Pay**, **Check Payment Status**, **Reopen Checkout**, `paymentId`/method receipt display, and `cobuddy://payment/result` deep-link handler (`AndroidManifest.xml`).
* **Verification**: `tsc --noEmit` (`0`), payment Jest **6/6 suites (28/28 tests) PASS**, CI build **success**.

---

## 24. December 25, 2026 (Batch 6 Released) — Live Maps, Credits/Refunds, Guided Liveness, Session Extension Sync & 3-Mode Theme

* **Published**: [v1.0.53](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.53) (run `51645620786` **success**, merge `528cdfd`, ARM64 `45.29 MB` / x86_64 `49.80 MB` / Universal `131.40 MB`) · Paired Companion: [v1.0.107](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.107) (run `51645487797` **success**, merge `8c4db3b`) · Azure deploys: Customer `51645392901` (`65905e5`), Companion `51645418643` (`558fb6c`), Admin `51645844493` (`7b364bd`).

---

## 20. December 24, 2026 — Live Booking Map, Places Search & Safe Auto-Stop (Superseded Dec 27 by Google Maps Unification)

* **Note (Dec 27, 2026):** Replaced all slippy/Carto/OSM tiles in `LiveBookingMapCard.tsx` with `react-native-maps` (`PROVIDER_GOOGLE`) + honest address-only fallback when `GOOGLE_MAPS_ANDROID_API_KEY` is unset; added `sessionToken` + `getPlaceDetails` + `computeRouteMatrix` proxies (`e42ef05`, `v1.0.87`).
* **Server Proxy & Map Card (`src/services/api/maps.api.ts`, `src/components/map/LiveBookingMapCard.tsx`)**: Historical Dec 24 note — previously used Carto slippy map before the Dec 27 Google Maps Platform unification.
* **Screens (`LocationSelectionScreen.tsx`, `SessionReminderScreen.tsx`, `ActiveSessionScreen.tsx`, `chatSocket.service.ts`, `authStore.ts`)**: Replaced fake `setTimeout` GPS mock with real `LocationModule` + Geocoding v4 reverse lookup + Places (New) autocomplete (graceful local fallback on 429/offline), wired `join_booking_location` room updates + cached route calc, and explicit `LocationModule.stopWatch()` on logout.
* **Verification**: `tsc --noEmit` (`0`), Jest **4/4 suites (6/6 tests) PASS**. Released to `main` (Batch 6).


---

## 21. December 24, 2026 (Released) — CoBuddy Credits (Booking-Only) & Choose Refund Method UI

* **Withdrawals Removed (`MainTabNavigator.tsx`, `types/navigation/index.ts`, `wallet.api.ts`, `services/api/index.ts`, `config/adminValues.ts`)**: Removed `WithdrawMoneyScreen`, `WithdrawalMethodsScreen`, and `AddBankAccountScreen` files, routes, types, and client withdrawal API helpers; defaulted `features.withdrawalsEnabled = false`.
* **CoBuddy Credits Wallet (`WalletScreen.tsx`, `AddMoneyScreen.tsx`, `TransactionHistoryScreen.tsx`, `TransactionDetailScreen.tsx`, `HelpCenterScreen.tsx`)**: Renamed wallet to **CoBuddy Credits** with **BOOKING-ONLY CREDITS** badge, separated **Paid / Promo / Test / Demo** buckets, removed Withdraw button, added `TEST / DEMO MODE — NO REAL CHARGE` top-up banner, labeled historical `'withdrawal'` rows read-only as `Legacy Withdrawal (Historical)`, and displayed credit bucket / mode tags.
* **Choose Refund Method & Pay with Credits (`CancelBookingScreen.tsx`, `PaymentScreen.tsx`, `booking.api.ts`)**: Added `getRefundQuote` preview showing policy tier, amount paid, cancellation fee, refundable amount, processing time, **Original Payment Method (Default)**, and optional **Instant CoBuddy Credits** with explicit consent checkbox (`DEMO ONLY` in non-prod) plus final confirmation summary and server `refundStatus`/`refundId` result. Wired **Pay with CoBuddy Credits** on `PaymentScreen` with non-blocking credits fetch, separated `Paid` / `Promo` / `Test` buckets (hides `Test` on live bookings), insufficient-balance guard, and double-tap lock.
* **Verification**: `tsc --noEmit` exit `0`; active-repo Jest **46/46 suites (166/166 tests) PASS** (`41/41` non-payment suites `146/146` + `5/5` targeted payment/credits suites `20/20`, including `customerCreditsAndRefunds.test.tsx` `4/4`). Released to `main` (Batch 6); Companion Earnings withdrawal untouched.


---

## 22. December 24, 2026 (Released) — Audit Fixes: Refund Retry UI, Tip Checkout, Safety Share, Tokenization Copy & Jest Cleanup

* **Refund Pending / Retry UI (`BookingDetailScreen.tsx`, `CancelBookingScreen.tsx`, `booking.api.ts`)**: Added Refund Status card with `Retry Refund` button (`POST /bookings/:id/retry-refund`) for `pending_retry` / `failed` refunds and honest `Booking Cancelled — Refund Pending` confirmation message.
* **Razorpay Tip Checkout (`TipGratuityScreen.tsx`, `payment.api.ts`)**: Replaced unconfigured direct tip call with `createTipOrder()` → official Razorpay hosted checkout (`TEST MODE` disclosure) + `AppState` order-status verification on resume.
* **Tokenization Honesty & Safety Actions (`AddPaymentMethodScreen.tsx`, `PaymentMethodsScreen.tsx`, `SafetyHubScreen.tsx`)**: Clarified cards/UPI are tokenized inside official Razorpay Checkout (no bank linking/withdrawals); replaced dead location alert with manual phone `Share.share()` Google Maps pin sharing + direct **Call 112 (Emergency Services)** dialer button (`tel:112`).
* **Jest Cleanup (`jest.config.js`)**: Excluded `/_worktrees/` via `testPathIgnorePatterns` and `modulePathIgnorePatterns` — eliminating duplicate suite discovery and open-handle warnings (**46/46 active-repo suites, 166/166 tests PASS**). Released to `main` (Batch 6).


---

## 23. December 24, 2026 (Released) — Front-Camera-Only Selfie Capture & Guided Liveness UI

* **Front Camera Fix (`src/utils/mediaPicker.ts`)**: Added `captureFrontSelfie()` forcing `cameraType: 'front'`, `quality: 0.9`, `saveToPhotos: false`, `includeBase64: false`; shows explicit error instead of silently falling back to rear camera when front camera is unavailable; rejects HEIC.
* **Guided Liveness Overlay (`src/utils/livenessGuide.ts`, `src/components/kyc/LivenessOverlay.tsx`, `SelfieCaptureScreen.tsx`, `LivenessDetectionScreen.tsx`, `kyc.api.ts`)**: Explicit biometric consent gate, animated oval face-outline overlay, all 6 accessible prompts, step progress, single high-quality front selfie bound to `/kyc/liveness/session` + `/kyc/liveness/verify`, honest states (`Under Review` / `Retake Required` / `Server Confirmed`), and sandbox separation.
* **Verification**: `tsc --noEmit` exit `0`; Jest **2/2 suites (7/7 tests) PASS**; secret scan **0 hits**. Real Android ML Kit/anti-spoofing device pass remains **BLOCKED** pending native camera SDK & provider config. Released to `main` (Batch 6).

### Authoritative Session Extension Lifecycle & Cross-App Timer Sync

- **Root Cause Fixed (Released Dec 25, 2026)**: Removed direct unverified `extendSession` bypasses and immediate local timer increments on both mobile apps. Fixed Customer `sessionClock.ts` double-counting `extensionMinutes` when `endsAt` is present.
- **Approval + Payment-Gated Flow**: Customer requests quote (`POST /sessions/:id/extensions/quote`) → creates `PENDING` extension (`POST /sessions/:id/extensions`, timer unchanged) → Companion receives real-time `session:extension_requested` modal/notification with **Accept / Decline** + expiry countdown → Customer pays via verified **Razorpay Checkout** (`EXT:<extId>`) or isolated **CoBuddy Credits** bucket → Only upon verified settlement does one authoritative server `endsAt` timestamp update and broadcast (`session:updated` + `serverTime`) to Customer, Companion, and Admin (`EXTENDED` with updated `endTime`, `durationMins`, and amounts).
- **Clock-Skew Sync & Recovery**: Both apps compute remaining time from `endsAt` + `serverTime` offset, recover open requests on `AppState` resume/reconnect/polling, and auto-expire open requests when a session ends or cancels.

### Global 3-Mode Theme & Companion Identity Status

- **Appearance (Light / Dark / System Default)**: Both Customer and Companion apps now persist a 3-mode theme preference (`light`, `dark`, `system`) across restarts and account sessions, reacting immediately to OS theme changes via `Appearance.addChangeListener`. Replaced hardcoded dark-only colors in `GitHubUpdatePrompt`, `LiveBookingMapCard` (plus dark/light CartoDB tiles), and Companion `ActiveSessionScreen`. Added optional `CoBuddySystemUi` Android system-bar sync (takes effect on rebuilt APKs).
- **Companion Identity & KYC Status Screen**: `Profile > More > Identity Verification (KYC)` now opens a read-only `IdentityVerificationStatusScreen` backed by `kycSummary` in `GET /companion/kyc/status` — showing separate statuses for Aadhaar/Govt ID, Selfie/Liveness, PAN, Bank payout, and UPI payout, masked details only, sandbox/demo badge, rejection reason + resubmit, remaining steps, and retry on network errors (never auto-restarts KYC when verified).

---

## 24. December 25, 2026 (Batch 7 Deployed) — Native Front-Camera ML Kit Liveness, Contrast Sweep & DigiLocker/OTP Fixes

* **Published**: [v1.0.54](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.54) (`23cd387`, run `51656994577` **success**, ARM64 `56.41 MB` / x86_64 `61.83 MB` / Universal `162.31 MB`, 16 KB alignment verified) · Paired Companion: [v1.0.115](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.115) (`e93c997`, run `51660167360` **success**) · Azure deploys: Customer BE `ceb1673` (`51656971307`, `/health` `200`), Companion BE `bdff811` (`51656980860`, `/health` `200`).
* **In-App Front-Camera Liveness (`CoBuddyLivenessCamera*`, `FaceOvalOverlayView.kt`, `LiveSelfieCameraModal.tsx`, `livenessGuide.ts`)**: Replaced external system camera picker on `SelfieCaptureScreen` and `LivenessDetectionScreen` with CameraX `1.4.2` + bundled Google ML Kit `16.1.7` (`DEFAULT_FRONT_CAMERA` only, zero rear fallback), animated `EVEN_ODD` oval cutout + clockwise progress arc, real-time yaw/pitch/blink/lighting/blur/single-face state machine (never advances on timer alone), single auto-capture into private `cacheDir`, immediate resource release, and temp-file cleanup.
* **Theme Contrast, OTP & DigiLocker UX**: Swept 169 foreground `color: _tc.background` → `_tc.onPrimary` tokens across 65 files plus `AppLockGate`, `SkeletonLoader`, `DiscoverScreen`, `GlassCard`, `ThemedAlertHost`, `CompanionCardSkeleton`, `SafetySettingsScreen`, and `AccountSettingsScreen`; added permanent `themeCoverageGuard.test.ts`; fixed `OTPInput` keyboard dismiss/refocus; fixed `DocumentVerificationScreen` CTA clipping, `onPrimary` spinner, friendly `503` message + `Switch to Upload Photo` fallback; fixed `BookingSummaryScreen` KYC-redirect contrast.
* **Status**: Typecheck, Jest, Kotlin compile, and CI release builds **PASS**. Real physical Android device tests (front camera, rotation, low light, spoof replay) remain **NOT TESTED** until tested on an attached phone.

---

## 25. December 25, 2026 (Batch 16) — Light Mode Fixes, Step 4 Capture Fix, KYC Booking Loop Fix, EditProfile Data-Loss Fix & Profile Change Review Workflow

* **Published**: [v1.0.64](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.64) (`7634f41`, run `51755430993` **success**, ARM64 `56.43 MB` / x86_64 `61.85 MB` / Universal `162.33 MB`) · Paired Companion: [v1.0.124](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.124) (`8d5467d`, run `51755439835` **success**) · Azure deploys: Customer BE `06b4e57` (`51755403750`), Companion BE `121d7bc` (`51755412514`), Admin `5125e35` (Verify `51756184585` **success**).
* **Key Fixes**: Light Mode OFF-switch visibility & centered `System Default` label (`v1.0.60`); Step 4 auto-capture camera lifecycle fix (`v1.0.61`); authoritative KYC booking-gate reconciliation across `KYCStack`, `VerificationSuccess`, `VerificationPending`, and `BookingSummary` (`v1.0.62`); `EditProfile` picker bridge, per-field dirty tracking, free-text city rejection & changed-fields-only PATCH fixing HTTP 409 (`v1.0.63`); Profile Change Review request workflow with `stageOnly` photo review (`v1.0.64`).
* **Open / Blocked**: Cashfree Sandbox IP whitelist (`152.58.25.22`, HTTP `403`); Razorpay Test Mode secret mismatch in Azure App Service (local `.env` & `azure-config` verified HTTP `200`, update Azure Portal); physical Vivo Y56 camera stream test pending USB attachment.

---

## 26. December 25, 2026 (Batch 17) — Master QA Live Emulator Fixes & Fail-Closed Refunds

* **Published**: [v1.0.65](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.65) (`b95ad85`, run `51760605682` **success**, ARM64 `56.59 MB` / x86_64 `62.01 MB` / Universal `162.49 MB`) · Paired Companion: [v1.0.125](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.125) (`4f4ff8e`, run `51760615699` **success**) · Backends: Customer BE `25ccdde`, Companion BE `2b13a2b`, Admin `2cb28b1`.
* **Live Emulator Fixes Verified (`emulator-5554`, `versionCode=100065`)**: Smooth full-card SVG `<LinearGradient>` scrim on `ProfileScreen`; `"Saved Checklists"` → `"Saved Companions"`; `HomeDashboardScreen` `KB` monogram; `DiscoverScreen` singular `"Showing 1 companion"`; `BookingsListScreen` singular `"TIME (1 HR)"` without duplicate duration; honest `"English (Hindi coming soon)"` in `SettingsHubScreen`; removed 3 dead legacy wallet-withdraw i18n imports.
* **Tests**: Customer App `51/51` suites (`192/192` tests) **PASS**.

---

## 27. December 25, 2026 (Batch 18) — Live Razorpay Test Checkout PASS, SmartHeader/Saved Copy & Badge Fixes

* **Published**: [v1.0.67](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.67) (`651db83`, run `51766590578` **success**, ARM64 `56.59 MB` / x86_64 `62.01 MB` / Universal `162.49 MB`) · Paired Companion: [v1.0.127](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.127) (`5b90489`, ARM64 `58.03 MB` / x86_64 `63.30 MB` / Universal `165.66 MB`).
* **Live Proof**: Real Razorpay Test Mode ₹1,329 order `order_UGEzdd45w706fo` (`paid`, `pay_UGF0GlnBCrbvtJ`, `method=upi`, `captured=True`, zero real debit) unlocked Meetup Day / Active Session & `Extend Session` (`order_UGFDgEHIWj4ZCg` live WebView checkout). Fixed `SmartHeader` single-line `Mark all read`, `Saved Companions`, `reviews received`, doubled `Open Safety Hub` a11y label (`v1.0.67`), plus `BookingsListScreen` `Confirmed · Paid` / `Paid` badge & `ActiveSessionScreen` `Open Checkout` / `Refresh Status` clipping (`main`).
* **Tests**: Customer App `52/52` (`194/194` **PASS**), Customer BE `45/45` (`292/292` incl. hardened `isolated_qa` guard `7e464f7`).
