import { describe, expect, it, vi } from "vitest";

import { LOOKUPS_A_DAY, mayAsk, rememberMiss, type Database } from "../../../supabase/functions/barcode-lookup/limit";

const CODE = "0036000291452";
type Answer = Awaited<ReturnType<Database["rpc"]>>;
const database = (answer: Answer) => ({ rpc: vi.fn(async (_name: string, _args: Record<string, unknown>) => answer) });
const failed = (code: string): Answer => ({ data: null, error: { code, message: "failed" } });
const quietly = () => vi.spyOn(console, "error").mockImplementation(() => undefined);

describe("mayAsk", () => {
  it("counts the lookup for the person before Open Food Facts is asked", async () => {
    const db = database({ data: "ask", error: null });
    expect(await mayAsk(db, "me", CODE)).toBe("ask");
    expect(db.rpc).toHaveBeenCalledWith("reserve_barcode_lookup", { p_user: "me", p_barcode: CODE, p_limit: LOOKUPS_A_DAY });
  });

  it("answers from memory for a barcode that was not found lately", async () => {
    expect(await mayAsk(database({ data: "missed", error: null }), "me", CODE)).toBe("not_found");
  });

  it("is unavailable over the limit", async () => {
    expect(await mayAsk(database({ data: "over", error: null }), "me", CODE)).toBe("unavailable");
  });

  it.each(["PGRST202", "42883"])("asks without a limit while the database does not have it yet (%s)", async (code) => {
    expect(await mayAsk(database(failed(code)), "me", CODE)).toBe("ask");
  });

  it("does not ask when the lookup cannot be counted, or for nobody", async () => {
    const log = quietly();
    expect(await mayAsk(database(failed("42501")), "me", CODE)).toBe("unavailable");
    expect(await mayAsk(database({ data: null, error: null }), "me", CODE)).toBe("unavailable");
    const db = database({ data: "ask", error: null });
    expect(await mayAsk(db, undefined, CODE)).toBe("unavailable");
    expect(db.rpc).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("rememberMiss", () => {
  it("keeps the barcode, and nobody's name with it", async () => {
    const db = database({ data: null, error: null });
    await rememberMiss(db, CODE);
    expect(db.rpc).toHaveBeenCalledWith("remember_barcode_miss", { p_barcode: CODE });
  });

  it("never fails the lookup, and says nothing about a database that does not have it yet", async () => {
    const log = quietly();
    await rememberMiss(database(failed("PGRST202")), CODE);
    expect(log).not.toHaveBeenCalled();
    await rememberMiss(database(failed("42501")), CODE);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
