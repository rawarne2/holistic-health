import { describe, expect, it } from "vitest";

import { barcodeTypeFrom, isStoreBarcode, normalizeBarcode } from "./index";

describe("normalizeBarcode", () => {
  it("keeps a valid EAN-13", () => {
    expect(normalizeBarcode("4006381333931")).toEqual({ ok: true, code: "4006381333931" });
  });

  it("pads a UPC-A to 13 digits", () => {
    expect(normalizeBarcode("036000291452")).toEqual({ ok: true, code: "0036000291452" });
  });

  it("ignores spaces and hyphens", () => {
    expect(normalizeBarcode(" 0 36000-29145 2 ")).toEqual({ ok: true, code: "0036000291452" });
  });

  it("drops the leading 0 of a GTIN-14", () => {
    expect(normalizeBarcode("00036000291452")).toEqual({ ok: true, code: "0036000291452" });
  });

  it("keeps an EAN-8 that does not start with 0 or 1", () => {
    expect(normalizeBarcode("96385074")).toEqual({ ok: true, code: "96385074" });
  });

  it("expands a typed UPC-E (starts with 0 or 1) to a padded UPC-A", () => {
    expect(normalizeBarcode("01234565")).toEqual({ ok: true, code: "0012345000065" });
  });

  it("follows the scanner's type for 8-digit codes", () => {
    expect(normalizeBarcode("01234565", "upc_e")).toEqual({ ok: true, code: "0012345000065" });
    expect(normalizeBarcode("01234565", "ean8")).toEqual({ ok: true, code: "01234565" });
  });

  it("expands each UPC-E pattern", () => {
    // last digit 0-2: mfr d1 d2 d6 0 0, product 0 0 d3 d4 d5
    expect(normalizeBarcode("04252614", "upc_e")).toEqual({ ok: true, code: "0042100005264" });
    // last digit 3: mfr d1 d2 d3 0 0, product 0 0 0 d4 d5
    expect(normalizeBarcode("01234531", "upc_e")).toEqual({ ok: true, code: "0012300000451" });
  });

  it("rejects a wrong check digit", () => {
    expect(normalizeBarcode("036000291453")).toEqual({ ok: false, reason: "bad_check_digit" });
  });

  it("rejects letters and wrong lengths", () => {
    expect(normalizeBarcode("abc123")).toEqual({ ok: false, reason: "not_digits" });
    expect(normalizeBarcode("12345")).toEqual({ ok: false, reason: "wrong_length" });
    expect(normalizeBarcode("12345678901234")).toEqual({ ok: false, reason: "wrong_length" });
    expect(normalizeBarcode("")).toEqual({ ok: false, reason: "wrong_length" });
  });
});

describe("barcodeTypeFrom", () => {
  it("reads the scanner's type names", () => {
    expect(barcodeTypeFrom("upc_e")).toBe("upc_e");
    expect(barcodeTypeFrom("org.gs1.UPC-E")).toBe("upc_e");
    expect(barcodeTypeFrom("ean8")).toBe("ean8");
    expect(barcodeTypeFrom("org.gs1.EAN-8")).toBe("ean8");
    expect(barcodeTypeFrom("ean13")).toBeUndefined();
    expect(barcodeTypeFrom("upc_a")).toBeUndefined();
  });
});

describe("isStoreBarcode", () => {
  it("flags GS1 restricted-circulation prefixes, which each store assigns itself", () => {
    expect(isStoreBarcode("2000000000008")).toBe(true); // EAN-13 20-29
    expect(isStoreBarcode("2987654321096")).toBe(true);
    expect(isStoreBarcode("0212345000006")).toBe(true); // UPC-A number system 2: priced by weight
    expect(isStoreBarcode("0412345000004")).toBe(true); // UPC-A number system 4: in-store use
    expect(isStoreBarcode("21234567")).toBe(true); // EAN-8 2xx
  });

  it("leaves manufacturer barcodes alone", () => {
    expect(isStoreBarcode("3017620422003")).toBe(false);
    expect(isStoreBarcode("0036000291452")).toBe(false);
    expect(isStoreBarcode("4006381333931")).toBe(false);
    expect(isStoreBarcode("96385074")).toBe(false);
  });
});
