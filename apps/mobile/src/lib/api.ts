import { CaptureDraftSchema, type CaptureDraft, type CaptureRequest } from '@hh/shared';

import { supabase } from '@/lib/supabase';

const API_URL = process.env.EXPO_PUBLIC_API_URL!;

// The API gives up on the AI after 45 seconds; allow a little longer for the round trip.
const REQUEST_TIMEOUT_MS = 55_000;

const FAILURE_MESSAGES: Record<string, string> = {
  unauthorized: 'Please sign in again.',
  capture_failed: 'Could not read that. Try another photo or describe it in words.',
  busy: 'The service is busy. Try again in a moment.',
  ai_unavailable: 'The AI service is unavailable. Try again in a moment.',
};

/** Sends a photo and/or text to the capture API and returns the draft log entry. */
export async function postCapture(body: CaptureRequest): Promise<CaptureDraft> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error(FAILURE_MESSAGES.unauthorized);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new Error(
      controller.signal.aborted
        ? 'That took too long. Try again in a moment.'
        : 'Could not reach the server. Check your connection and try again.',
    );
  } finally {
    clearTimeout(timer);
  }
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(FAILURE_MESSAGES[payload?.error] ?? `Something went wrong (${response.status}).`);
  }
  return CaptureDraftSchema.parse(payload.draft);
}
