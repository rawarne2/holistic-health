// Looks up a barcode on Open Food Facts and saves the product as a shared food.
// The app checks the foods table itself first and calls this only on a miss. The phone never
// sends nutrition numbers: this function fetches them, so no user can write numbers others see.
import { withSupabase } from "@supabase/server";

import { mayAsk, rememberMiss } from "./limit.ts";
import { foodFromOffProduct, isNormalizedBarcode, isStoreBarcode, nutrientsFromOffProduct, OFF_FIELDS } from "./off.ts";

const APP = "HolisticHealth/0.4";
const TIMEOUT_MS = 5000;

type Reply = { status: "found" | "not_found" | "unavailable" };
const reply = (status: Reply["status"]) => Response.json({ status } satisfies Reply);

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405 });
    const body = await req.json().catch(() => null);
    const barcode = body?.barcode;
    if (!isNormalizedBarcode(barcode)) return Response.json({ error: "invalid_barcode" }, { status: 400 });
    // A store's own code means a different product in each store: never fetch or share it.
    if (isStoreBarcode(barcode)) return reply("not_found");

    // Callers other than the app may skip its database check: never fetch a product already saved.
    const { data: saved } = await ctx.supabaseAdmin
      .from("foods")
      .select("id")
      .eq("source", "open_food_facts")
      .eq("source_ref", barcode)
      .is("owner_id", null)
      .maybeSingle();
    if (saved) return reply("found");

    const contact = Deno.env.get("OFF_CONTACT_EMAIL");
    if (!contact) {
      console.error("OFF_CONTACT_EMAIL is not set");
      return reply("unavailable");
    }

    const allowed = await mayAsk(ctx.supabaseAdmin, ctx.userClaims?.id, barcode);
    if (allowed !== "ask") return reply(allowed);
    const missed = async () => {
      await rememberMiss(ctx.supabaseAdmin, barcode);
      return reply("not_found");
    };

    let product: unknown;
    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${barcode}?fields=${OFF_FIELDS}`, {
        headers: { "User-Agent": `${APP} (${contact})` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 404) return await missed();
      if (!res.ok) {
        console.warn(`Open Food Facts answered ${res.status} for ${barcode}`);
        return reply("unavailable"); // 429 rate limit, 503 overload, ...
      }
      const json = await res.json();
      if (json?.status !== 1) return await missed();
      product = json.product;
    } catch (error) {
      console.warn(`Open Food Facts lookup failed for ${barcode}: ${error}`);
      return reply("unavailable");
    }

    const mapped = foodFromOffProduct(barcode, product);
    if (!mapped) return await missed();

    // Shared rows need the admin client: row-level security only lets users insert foods they own.
    const admin = ctx.supabaseAdmin;
    const { data: inserted, error } = await admin.from("foods").insert({ ...mapped.food, owner_id: null }).select("id").single();
    if (error) {
      // 23505: another lookup saved the same product a moment ago. The app reads it either way.
      if (error.code === "23505") return reply("found");
      console.error(`Saving ${barcode} failed: ${error.message}`);
      return reply("unavailable");
    }
    const { error: portionError } = await admin
      .from("food_portions")
      .insert({ food_id: inserted.id, label: mapped.portion.label, amount: mapped.portion.amount });
    // The food keeps its serving on the row itself, so a missing portion only loses a chip.
    if (portionError) console.error(`Saving the portion for ${barcode} failed: ${portionError.message}`);
    // The same goes for its vitamins and minerals: without the row they are unknown.
    const per_100 = nutrientsFromOffProduct(product);
    if (Object.keys(per_100).length > 0) {
      const { error: nutrientsError } = await admin.from("food_nutrients").insert({ food_id: inserted.id, per_100 });
      if (nutrientsError) console.error(`Saving the vitamins and minerals for ${barcode} failed: ${nutrientsError.message}`);
    }
    return reply("found");
  }),
};
