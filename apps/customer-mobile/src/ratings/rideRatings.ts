import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export interface RideRating {
  bookingId: string;
  rating: number; // 1 to 5
  feedback?: string;
  createdAt: string;
}

const RATINGS_STORAGE_KEY = 'ravero.customer.ride_ratings';

async function readStorage(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return typeof window !== 'undefined' ? window.localStorage.getItem(RATINGS_STORAGE_KEY) : null;
  }
  try {
    return await SecureStore.getItemAsync(RATINGS_STORAGE_KEY);
  } catch {
    return null;
  }
}

async function writeStorage(data: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(RATINGS_STORAGE_KEY, data);
    }
    return;
  }
  try {
    await SecureStore.setItemAsync(RATINGS_STORAGE_KEY, data);
  } catch (error) {
    console.warn('Could not persist ride rating to device storage.', error);
  }
}

export async function getSavedRatings(): Promise<Record<string, RideRating>> {
  try {
    const raw = await readStorage();
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, RideRating>;
  } catch {
    return {};
  }
}

export async function saveRideRating(
  bookingId: string,
  rating: number,
  feedback?: string,
): Promise<RideRating> {
  const ratings = await getSavedRatings();
  const entry: RideRating = {
    bookingId,
    rating,
    feedback: feedback?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };
  ratings[bookingId] = entry;
  await writeStorage(JSON.stringify(ratings));
  return entry;
}
