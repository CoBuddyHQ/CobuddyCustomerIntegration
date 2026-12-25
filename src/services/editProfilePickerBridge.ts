/**
 * Typed bridge for returning single-field picker results back to the EXACT
 * originating EditProfileScreen instance without React Navigation `merge: true`
 * pushing a duplicate blank screen.
 *
 * Scoped to ownerUserId so account switches or logouts can never leak edits.
 */

export interface EditProfilePickerPatch {
  city?: string;
  cityId?: string;
  languages?: string[];
  langIds?: string[];
  interests?: string[];
}

interface StoredPickerResult {
  ownerUserId: string | null;
  patch: EditProfilePickerPatch;
  updatedAt: number;
}

let pendingPickerResult: StoredPickerResult | null = null;

export function setEditProfilePickerResult(
  ownerUserId: string | null | undefined,
  patch: EditProfilePickerPatch,
): void {
  const existing =
    pendingPickerResult && pendingPickerResult.ownerUserId === (ownerUserId ?? null)
      ? pendingPickerResult.patch
      : {};
  pendingPickerResult = {
    ownerUserId: ownerUserId ?? null,
    patch: { ...existing, ...patch },
    updatedAt: Date.now(),
  };
}

export function consumeEditProfilePickerResult(
  ownerUserId: string | null | undefined,
): EditProfilePickerPatch | null {
  if (!pendingPickerResult) return null;
  if (pendingPickerResult.ownerUserId !== (ownerUserId ?? null)) {
    pendingPickerResult = null;
    return null;
  }
  const patch = pendingPickerResult.patch;
  pendingPickerResult = null;
  return patch;
}

export function clearEditProfilePickerResult(): void {
  pendingPickerResult = null;
}

export function returnToEditProfile(navigation: {
  popTo?: (...args: any[]) => void;
  canGoBack?: () => boolean;
  goBack?: () => void;
  navigate: (...args: any[]) => void;
}): void {
  if (typeof navigation.canGoBack === 'function' && navigation.canGoBack() && typeof navigation.goBack === 'function') {
    navigation.goBack();
    return;
  }
  if (typeof navigation.popTo === 'function') {
    navigation.popTo('EditProfileScreen');
    return;
  }
  navigation.navigate('EditProfileScreen');
}
