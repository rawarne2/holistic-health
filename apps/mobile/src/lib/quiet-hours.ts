import { QUIET_HOURS_MS } from '@hh/shared';

import { supabase } from '@/lib/supabase';

/**
 * Whether an eating concern was shared with the coach in the last 24 hours. The app then asks nothing about food.
 * Throws when it cannot tell, so callers stay quiet.
 */
export async function inQuietHours(now: Date = new Date()): Promise<boolean> {
  const { data, error } = await supabase
    .from('coach_state')
    .select('user_id')
    .gte('eating_concern_at', new Date(now.getTime() - QUIET_HOURS_MS).toISOString())
    .limit(1);
  if (error) throw new Error(error.message);
  return data.length > 0;
}
