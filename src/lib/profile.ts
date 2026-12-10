/** The user's profile document (users/{uid}). Fields marked server-only are written by Cloud Functions. */
export interface UserProfile {
  uid: string;
  email: string | null;
  name: string;
  createdAt: string;
  lastActive?: number;
  emergencyNumber?: string;
  birthYear?: number;
  onboardingDone?: boolean;
  // server-only
  role?: 'admin' | 'client';
  isDisabled?: boolean;
  parentConsent?: 'pending' | 'accepted' | 'declined' | 'revoked';
  parentEmail?: string;
}

/** Keep in sync with CONSENT_AGE in functions/src/common.js. */
export const CONSENT_AGE = 16;

export function needsConsent(profile: UserProfile | null) {
  if (!profile || typeof profile.birthYear !== 'number') return true;
  return new Date().getFullYear() - profile.birthYear < CONSENT_AGE;
}

/** AI and community features are open: adult enough, or a parent accepted. */
export function featuresUnlocked(profile: UserProfile | null) {
  return !needsConsent(profile) || profile?.parentConsent === 'accepted';
}
