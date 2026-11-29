import { savedByCapture, type TrayItem } from '@hh/shared';

import { supabase } from '@/lib/supabase';

/**
 * After a meal is logged, records on each capture it came from what was saved and in which meal,
 * to measure accuracy later. Failures are only logged: the meal is already saved.
 */
export async function recordCaptureSaved(mealId: string, items: TrayItem[]): Promise<void> {
  const savedAt = new Date().toISOString();
  await Promise.all(
    savedByCapture(items).map(async ({ captureId, rows }) => {
      const { error } = await supabase
        .from('captures')
        .update({ saved: rows, meal_log_id: mealId, saved_at: savedAt })
        .eq('id', captureId);
      if (error) console.warn('Could not record what was saved for a capture', error.message);
    }),
  );
}
