import { Complaint } from '../types';

const STORAGE_KEYS = {
  LEGACY_COMPLAINTS: 'namma_city_complaints_v1',
  LANGUAGE: 'namma_city_lang_v1',
  FEEDBACK_TOKENS: 'namma_city_feedback_tokens_v1',
};

export function saveFeedbackToken(trackingCode: string, token: string): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.FEEDBACK_TOKENS);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[trackingCode] = token;
    localStorage.setItem(STORAGE_KEYS.FEEDBACK_TOKENS, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getFeedbackToken(trackingCode: string): string | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.FEEDBACK_TOKENS);
    if (!raw) return undefined;
    const map = JSON.parse(raw) as Record<string, string>;
    return typeof map[trackingCode] === 'string' ? map[trackingCode] : undefined;
  } catch {
    return undefined;
  }
}

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeImageUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/api/v1/media/')) {
    return true;
  }
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)) {
    return true;
  }
  return isSafeHttpUrl(trimmed);
}

/**
 * Read-only accessor for legacy browser localStorage complaints.
 * Never clears or deletes localStorage data automatically.
 */
export function getLegacyLocalComplaints(): Complaint[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LEGACY_COMPLAINTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getLanguage(): 'en' | 'kn' {
  return (localStorage.getItem(STORAGE_KEYS.LANGUAGE) as 'en' | 'kn') || 'en';
}

export function setLanguage(lang: 'en' | 'kn'): void {
  try {
    localStorage.setItem(STORAGE_KEYS.LANGUAGE, lang);
  } catch {
    // ignore storage errors for harmless UI preference
  }
}
