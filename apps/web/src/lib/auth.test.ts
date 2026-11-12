import { describe, expect, it } from "vitest";
import { bearerToken } from "./auth";

describe("bearerToken", () => {
  it("returns the token from a Bearer header", () => {
    expect(bearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
  });
  it("ignores case and surrounding spaces", () => {
    expect(bearerToken("  bearer abc ")).toBe("abc");
  });
  it.each([null, "", "abc", "Basic abc", "Bearer", "Bearer a b"])("returns null for %j", (header) => {
    expect(bearerToken(header)).toBeNull();
  });
});
