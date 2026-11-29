import { type RematchResponse, type TrayItem } from '@hh/shared';

import { postRematch } from '@/lib/api';

/**
 * The database candidates for an answered item, and the AI's pick among them, from the API.
 * `searchTerms` are the answer's; `detail` is the item's detail as the answer leaves it.
 */
export function rematch(item: TrayItem, detail: string | null, searchTerms: string[]): Promise<RematchResponse> {
  const capture = item.capture;
  return postRematch({
    name: item.name,
    detail,
    brand: item.brand,
    quantity: capture?.quantity ?? item.amount,
    unit: capture?.unit ?? item.basisUnit,
    grams: capture?.grams ?? null,
    search_terms: searchTerms,
  });
}
