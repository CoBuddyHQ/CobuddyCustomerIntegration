import AsyncStorage from '@react-native-async-storage/async-storage';

export interface PendingProfileEdit {
  name?: string;
  bio?: string;
  city?: string;
  gender?: string;
  interests?: string[];
  langIds?: string[];
  updatedAt: string;
}

const getKey = (userId: string) => `@cobuddy_pending_profile_edit_${userId}`;

export async function getPendingProfileEdit(
  userId?: string | null,
): Promise<PendingProfileEdit | null> {
  if (!userId) return null;
  try {
    const raw = await AsyncStorage.getItem(getKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as PendingProfileEdit) : null;
  } catch {
    return null;
  }
}

export async function savePendingProfileEdit(
  userId: string | undefined | null,
  patch: Partial<PendingProfileEdit>,
): Promise<PendingProfileEdit | null> {
  if (!userId) return null;
  const existing = (await getPendingProfileEdit(userId)) || {};
  const next: PendingProfileEdit = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  await AsyncStorage.setItem(getKey(userId), JSON.stringify(next));
  return next;
}

export async function clearPendingProfileEdit(userId?: string | null): Promise<void> {
  if (!userId) return;
  try {
    await AsyncStorage.removeItem(getKey(userId));
  } catch {
    // Best-effort cleanup
  }
}
