import {
  CaptureResponseSchema,
  LabelDraftSchema,
  ModifyItemResponseSchema,
  RematchResponseSchema,
  type CaptureRequest,
  type CaptureResponse,
  type CoachRequest,
  type LabelDraft,
  type LabelRequest,
  type ModifyItemRequest,
  type ModifyItemResponse,
  type RematchRequest,
  type RematchResponse,
} from '@hh/shared';
import { router } from 'expo-router';
import { z } from 'zod';

import { savedAiConsent } from '@/lib/ai-consent';
import { supabase } from '@/lib/supabase';

const API_URL = process.env.EXPO_PUBLIC_API_URL!;

// The API gives up on the AI after 45 seconds; allow a little longer for the round trip.
const REQUEST_TIMEOUT_MS = 55_000;
// The coach route only saves the message before it answers.
const COACH_TIMEOUT_MS = 15_000;

const FAILURE_MESSAGES: Record<string, string> = {
  unauthorized: 'Please sign in again.',
  capture_failed: 'Could not read that. Try another photo or describe it in words.',
  label_failed: 'Could not read that label. Try a sharper photo with the panel filling the frame.',
  daily_limit: "You've reached today's limit for AI features. Logging by hand still works.",
  busy: 'The service is busy. Try again in a moment.',
  ai_unavailable: 'The AI service is unavailable. Try again in a moment.',
  modify_failed: "Couldn't apply that change. Try describing it another way, or edit the fields yourself.",
  match_failed: "Couldn't check the food database. Try again in a moment.",
  consent_required: 'Allow AI features first, then try again.',
  busy_replying: 'The coach is still answering your last message. Try again when it has.',
};

/** A failed AI request, with the API's reason when it gave one (for example "not_a_label"). */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly reason: string | null,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/** Throws unless you have allowed AI features, opening the screen that asks unless `openScreen` is false. */
async function requireAiConsent(openScreen: boolean): Promise<void> {
  let consent: string | null;
  try {
    consent = await savedAiConsent();
  } catch {
    throw new ApiRequestError("Couldn't check whether AI features are allowed, so nothing was sent. Try again.", null);
  }
  if (consent) return;
  if (!openScreen) throw new ApiRequestError('Allow AI features in Profile first, then try again.', null);
  // Not push: two requests at once would open it twice.
  router.navigate('/ai-consent');
  throw new ApiRequestError(FAILURE_MESSAGES.consent_required, null);
}

type PostOptions = {
  timeoutMs?: number;
  /** False when the request comes from a sheet that a screen cannot open over. */
  openConsent?: boolean;
};

/** Posts to one of our AI routes as the signed-in user, if AI features are allowed, and returns its validated response. */
async function postAi<T>(
  path: string,
  body: unknown,
  schema: z.ZodType<T>,
  { timeoutMs = REQUEST_TIMEOUT_MS, openConsent = true }: PostOptions = {},
): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiRequestError(FAILURE_MESSAGES.unauthorized, null);
  await requireAiConsent(openConsent);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new ApiRequestError(
      controller.signal.aborted
        ? 'That took too long. Try again in a moment.'
        : 'Could not reach the server. Check your connection and try again.',
      null,
    );
  } finally {
    clearTimeout(timer);
  }
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiRequestError(
      FAILURE_MESSAGES[payload?.error] ?? `Something went wrong (${response.status}).`,
      typeof payload?.reason === 'string' ? payload.reason : null,
    );
  }
  return schema.parse(payload);
}

/**
 * Sends a photo and/or text to the capture API: the draft, each item's database candidates, and the capture's id.
 * `body.mode` is "workout" when the capture is known to be a workout; otherwise the AI decides.
 */
export function postCapture(body: CaptureRequest): Promise<CaptureResponse> {
  return postAi('/api/capture', body, CaptureResponseSchema);
}

/** Sends an answered item to the rematch API: the answer's database candidates and the AI's pick among them. */
export function postRematch(body: RematchRequest): Promise<RematchResponse> {
  return postAi('/api/rematch', body, RematchResponseSchema);
}

/** Sends an item and a described change to the modify API: the revised item, its database candidates, and the AI's pick among them. */
export function postModifyItem(body: ModifyItemRequest): Promise<ModifyItemResponse> {
  // Asked for from the item sheet, a React Native Modal: opening a screen would dismiss it natively while it still
  // counts as open, losing your edits, and it would not open again.
  return postAi('/api/modify-item', body, ModifyItemResponseSchema, { openConsent: false });
}

/** Sends a nutrition label photo (and optionally the package front) and returns what was read. */
export async function postLabel(body: LabelRequest): Promise<LabelDraft> {
  return (await postAi('/api/label', body, z.object({ draft: LabelDraftSchema }))).draft;
}

/** Sends the coach a message. It is saved and answered later: the reply arrives in `coach_messages`. */
export async function postCoach(body: CoachRequest): Promise<void> {
  await postAi('/api/coach', body, z.object({ id: z.string() }), { timeoutMs: COACH_TIMEOUT_MS });
}
