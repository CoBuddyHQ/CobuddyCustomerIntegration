declare const __dirname: string;
const fs = require('fs');
const path = require('path');

const SRC_ROOT = path.resolve(__dirname, '..');

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsx(full, out);
    } else if (entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('Customer full-app Light/Dark/System theme coverage guard', () => {
  const allTsx = [
    ...walkTsx(path.join(SRC_ROOT, 'screens')),
    ...walkTsx(path.join(SRC_ROOT, 'components')),
  ];

  it('has zero hardcoded barStyle="light-content" in screens or components (except full-screen camera scrim)', () => {
    const allowedDarkScrimModals = new Set([
      path.join('components', 'kyc', 'LiveSelfieCameraModal.tsx'),
    ]);
    const offenders: string[] = [];
    for (const file of allTsx) {
      const rel = path.relative(SRC_ROOT, file);
      if (allowedDarkScrimModals.has(rel)) continue;
      const text = fs.readFileSync(file, 'utf8');
      if (text.includes('barStyle="light-content"')) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('has zero static theme.colors.* consumers without useThemeColors()', () => {
    const offenders: string[] = [];
    for (const file of allTsx) {
      const text = fs.readFileSync(file, 'utf8');
      if (/\btheme\.colors\./.test(text) && !text.includes('useThemeColors(')) {
        offenders.push(path.relative(SRC_ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps GlassCard, ThemedAlertHost, CompanionCardSkeleton, SafetySettingsScreen & AccountSettingsScreen reactive', () => {
    for (const rel of [
      'components/ui/GlassCard.tsx',
      'components/ui/ThemedAlertHost.tsx',
      'components/ui/CompanionCardSkeleton.tsx',
      'screens/safety/SafetySettingsScreen.tsx',
      'screens/settings/AccountSettingsScreen.tsx',
    ]) {
      const text = fs.readFileSync(path.join(SRC_ROOT, rel), 'utf8');
      expect(text).toContain('useThemeColors(');
      expect(text).not.toContain('theme.colors.');
      expect(text).not.toContain('#1E223A');
    }
  });

  it('guards OTP keyboard refocus after dismiss and DigiLocker onPrimary contrast', () => {
    const otpInput = fs.readFileSync(path.join(SRC_ROOT, 'components/ui/OTPInput.tsx'), 'utf8');
    expect(otpInput).toContain("Keyboard.addListener('keyboardDidHide'");
    expect(otpInput).toContain('inputRef.current?.blur()');
    expect(otpInput).toContain('pointerEvents="none"');
    expect(otpInput).toContain('keyboardVisibleRef');

    const docVerify = fs.readFileSync(path.join(SRC_ROOT, 'screens/verify/DocumentVerificationScreen.tsx'), 'utf8');
    expect(docVerify).not.toMatch(/modeTabTextActive:\s*\{[^}]*_tc\.background/);
    expect(docVerify).not.toMatch(/ctaBtnText:[^}]*_tc\.background/);
    expect(docVerify).not.toContain('color={_tc.background}');
    expect(docVerify).toContain('color={_tc.onPrimary}');
    expect(docVerify).toMatch(/ctaBtn:\s*\{[^}]*paddingHorizontal:\s*20/);
    expect(docVerify).toContain('adjustsFontSizeToFit');
    expect(docVerify).toContain('Switch to Upload Photo');
    expect(docVerify).toContain('formatDigiLockerError');

    const skeleton = fs.readFileSync(path.join(SRC_ROOT, 'components/ui/SkeletonLoader.tsx'), 'utf8');
    expect(skeleton).toContain('_tc.skeletonBase');
    expect(skeleton).toContain('_tc.skeletonHighlight');

    const discover = fs.readFileSync(path.join(SRC_ROOT, 'screens/home/DiscoverScreen.tsx'), 'utf8');
    expect(discover).toMatch(/filterPillTextActive:\s*\{[^}]*color:\s*_tc\.onPrimary/);
    expect(discover).toMatch(/modalApplyBtnText:\s*\{[^}]*color:\s*_tc\.onPrimary/);
  });

  it('has zero foreground color: _tc.background or color={_tc.background} across screens/components/navigation', () => {
    const files = [
      ...walkTsx(path.join(SRC_ROOT, 'screens')),
      ...walkTsx(path.join(SRC_ROOT, 'components')),
      ...walkTsx(path.join(SRC_ROOT, 'navigation')),
    ];
    const offenders: string[] = [];
    const re = /(?<![A-Za-z0-9_])color(\s*:\s*|\=\{[^}]*?)_tc\.background\b/;
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      if (re.test(text)) {
        offenders.push(path.relative(SRC_ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps AppLockGate free of hardcoded #0B0D1A and Selfie/Liveness wired to LiveSelfieCameraModal', () => {
    const appLock = fs.readFileSync(path.join(SRC_ROOT, 'components/security/AppLockGate.tsx'), 'utf8');
    expect(appLock).not.toContain('#0B0D1A');
    expect(appLock).toContain('colors.onPrimary');
    const selfie = fs.readFileSync(path.join(SRC_ROOT, 'screens/verify/SelfieCaptureScreen.tsx'), 'utf8');
    const liveness = fs.readFileSync(path.join(SRC_ROOT, 'screens/verify/LivenessDetectionScreen.tsx'), 'utf8');
    expect(selfie).toContain('LiveSelfieCameraModal');
    expect(liveness).toContain('LiveSelfieCameraModal');
    expect(selfie).not.toContain('captureFrontSelfie(');
    expect(liveness).not.toContain('captureFrontSelfie(');
  });
});
