-- A store's own barcode (GS1 restricted circulation: EAN-13 20-29, UPC-A number systems 2 and 4,
-- EAN-8 starting 0 or 2) names a different product in each store, so a shared food never carries
-- one. Your own food may: it is the product from your store. Matches isStoreBarcode in
-- packages/shared/src/barcode.ts.
alter table public.foods
  add constraint foods_shared_no_store_barcode check (
    owner_id is not null
    or barcode is null
    or not (case when length(barcode) = 8 then barcode ~ '^[02]' else barcode ~ '^(2|02|04)' end)
  );
