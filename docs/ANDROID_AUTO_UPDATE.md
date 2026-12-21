# Android beta release and in-app update setup

This repository ships a **sideloaded beta APK** using GitHub Actions and GitHub Releases. The app checks public GitHub Releases for a newer APK and shows a user-confirmed download prompt. This is **not** silent installation or over-the-air JavaScript updates.

## First-time setup

1. Generate a **private release signing keystore** for this app, store it offline securely, and never commit it. If an installed APK was signed with a different (e.g. debug) key, Android cannot upgrade it in place: uninstall the old beta (which may erase its local data) before installing the first correctly signed release.
2. In GitHub repository **Settings → Secrets and variables → Actions → Secrets**, create:
   - `COBUDDY_RELEASE_KEYSTORE_BASE64`: base64 encoding of the keystore bytes (one line, not a path)
   - `COBUDDY_RELEASE_STORE_PASSWORD`: keystore password
   - `COBUDDY_RELEASE_KEY_ALIAS`: signing key alias
   - `COBUDDY_RELEASE_KEY_PASSWORD`: key password
3. On a push to `main` or a manual workflow run, the beta job signs and publishes a pre-release after validation. Pull requests run validation without using the release key.

## Android APK selection

- Choose **arm64-v8a** for a 64-bit ARM phone or **x86_64** for an x86_64 emulator. The APK with no ABI suffix is universal and also includes 32-bit ARM and x86.
- To check a connected device, run `adb shell getprop ro.product.cpu.abi`. Install only one APK per version.
- The app reads the primary ABI from Android and matches the exact tag, filename and repository URL. A missing ABI or missing matching split falls back to the universal APK. Older clients only recognize the universal filename.
- `./gradlew :app:assembleRelease -PcobuddySplitApks=true` enables splits for this build. The release job uses a common version name, version code and signing key for all variants. Local debug and normal bundle builds keep their existing settings.
- The workflow checks native library folders, signatures and ZIP alignment before publishing three APKs and their SHA-256 files. Download a matching checksum and run `sha256sum -c <filename>.apk.sha256` from the download folder.
- The app checks GitHub at launch and on return to the foreground, at most once per six hours. Android prompts for installation.

## Security and limitations

- Both the installed and new APK must have **the same application ID and signing key**; Android also requires a higher versionCode.
- Preserve signing keys and their backups permanently; losing a key prevents updates to existing installations.
- GitHub API has anonymous rate limits; for high-volume production usage move version metadata to a dedicated backend or CDN.
- Do not place secrets in JS or GitHub Releases. A release is public.
- A release workflow failing validation or signing will **not** publish an APK.
- iOS updates are not supported by this Android-only implementation.
