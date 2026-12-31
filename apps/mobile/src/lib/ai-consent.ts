import { signedInUserId } from '@/lib/foods';
import { supabase } from '@/lib/supabase';

/**
 * What you agree to. It names where your data goes: when a provider changes, change this text and ask for consent
 * again (clear everyone's `profiles.ai_consent_at`), because the consent given was for the old destination.
 */
export const AI_CONSENT_TEXT = {
  captures: "Photos and text you ask the app to read (meals, workouts, labels) go to Google's Gemini.",
  coach:
    'Coach messages and a summary of your food, workouts, runs (with heart rate), targets, plan and check-in answers go to an AI model running on your own computer. The chat is saved in your account.',
  limits: "For adults 18 and over. The AI can be wrong, and it isn't medical advice.",
} as const;

/** When you allowed AI features, or null when you have not. */
export async function savedAiConsent(): Promise<string | null> {
  const userId = await signedInUserId();
  const { data, error } = await supabase.from('profiles').select('ai_consent_at').eq('id', userId).single();
  if (error) throw new Error(error.message);
  return data.ai_consent_at;
}

export const aiConsentQuery = { queryKey: ['ai-consent'] as ['ai-consent'], queryFn: savedAiConsent };

/** Allows AI features from now, or turns them off. Returns what was saved. */
export async function saveAiConsent(allow: boolean): Promise<string | null> {
  const userId = await signedInUserId();
  const { data, error } = await supabase
    .from('profiles')
    .update({ ai_consent_at: allow ? new Date().toISOString() : null })
    .eq('id', userId)
    // Read back: an update that matches no row is not an error by itself.
    .select('ai_consent_at')
    .single();
  if (error) throw new Error(error.message);
  return data.ai_consent_at;
}
