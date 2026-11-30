import { applyModifiedItem, modifyItemRequest, type RematchResponse, type TrayItem } from '@hh/shared';

import { ApiRequestError, postModifyItem, postRematch } from '@/lib/api';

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

/**
 * The item revised as you described ("it was a large bowl, made with whole milk"), re-estimated
 * and re-matched by the API, under the same key and capture. Throws ApiRequestError when it fails.
 */
export async function modifyItem(item: TrayItem, instruction: string): Promise<TrayItem> {
  const response = await postModifyItem(modifyItemRequest(item, instruction));
  const revised = applyModifiedItem(item, response);
  if (!revised) throw new ApiRequestError("Couldn't apply that change. Try describing it another way, or edit the fields yourself.", null);
  return revised;
}
