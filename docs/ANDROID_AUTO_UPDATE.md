# Android beta release and in-app update setup

This repository ships a **sideloaded beta APK** using GitHub Actions and GitHub Releases. The app checks public GitHub Releases for a newer APK and shows a user-confirmed download prompt. This is **not** silent installation or over-the-air JavaScript updates.

## First-time setup

1. Generate a **private release signing keystore** for this app, store it offline securely, and never commit it. If an installed APK was signed with a different (e.g. debug) key, Android cannot upgrade it in place: uninstall the old beta (which may erase its local data) before installing the first correctly signed release.
2. In GitHub repository **Settings → Secrets and variables → Actions → Secrets**, create:
   - `COBUDDY_RELEASE_KEYSTORE_BASE64`: base64 encoding of the keystore bytes (one line, not a path)
   - `COBUDDY_RELEASE_STORE_PASSWORD`: keystore password
   - `COBUDDY_RELEASE_KEY_ALIAS`: signing key alias
   - `COBUDDY_RELEASE_KEY_PASSWORD`: key password
3. Merge the feature PR into `main`.
4. In **Actions → CoBuddy Android Beta Release → Run workflow**, run once to test signing, build and publishing. Successful runs publish a **pre-release**, not a production release.
5. After verifying the APK on test devices, create repository **Actions variable** `COBUDDY_AUTO_BETA=true` to publish a new signed beta on each successful push to `main`. Without this variable, pushes run validation only.

## How it works

- `main` push → type-check and unit tests.
- With `COBUDDY_AUTO_BETA=true`, passing checks → version stamp `1.0.<workflow run number>`, Android versionCode `100000 + run number`, signed APK, SHA-256, GitHub pre-release.
- App starts or returns to foreground (at most once per six hours while running) → checks public GitHub releases → offers a newer APK → user downloads and explicitly approves installation.

## Security and limitations

- Both the installed and new APK must have **the same application ID and signing key**; Android also requires a higher versionCode.
- Preserve signing keys and their backups permanently; losing a key prevents updates to existing installations.
- GitHub API has anonymous rate limits; for high-volume production usage move version metadata to a dedicated backend or CDN.
- Do not place secrets in JS or GitHub Releases. A release is public.
- Release creation is opt-in because payment, identity, safety and other production-sensitive flows need full testing.
- A release workflow failing validation or signing will **not** publish an APK.
- iOS updates are not supported by this Android-only implementation.
