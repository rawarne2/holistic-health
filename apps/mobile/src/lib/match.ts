import { matchFoodsVia, type MatchCandidate } from '@hh/shared';

import { supabase } from '@/lib/supabase';

/** Database candidates for one item's search terms (after a question is answered), best first. */
export async function rematch(searchTerms: string[]): Promise<MatchCandidate[]> {
  const [candidates] = await matchFoodsVia(supabase, [searchTerms]);
  return candidates ?? [];
}
