import { ReviewResult } from "../types/review.types";

// In-memory cache — cukup untuk MVP single-instance, tanpa dependency tambahan.
// Kalau nanti butuh persist lintas restart/instance, ganti isi 2 fungsi ini
// dengan query ke Supabase — signature tetap sama, controller tidak perlu berubah.
const cache = new Map<string, { result: ReviewResult; cachedAt: number }>();
const TTL_MS = 1000 * 60 * 60; // 1 jam

export async function getCachedReview(hash: string): Promise<ReviewResult | null> {
  const entry = cache.get(hash);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > TTL_MS) {
    cache.delete(hash);
    return null;
  }
  return entry.result;
}

export async function saveCachedReview(hash: string, result: ReviewResult): Promise<void> {
  cache.set(hash, { result, cachedAt: Date.now() });
}