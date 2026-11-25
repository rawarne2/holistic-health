/** The 8-digit symbologies a scanner can name; every other type is read from the digits alone. */
export type BarcodeType = "upc_e" | "ean8";

export type BarcodeResult =
  | { ok: true; code: string }
  | { ok: false; reason: "not_digits" | "wrong_length" | "bad_check_digit" };

/** The scanner's type name (expo-camera on iOS or Android) as one of ours, if it matters. */
export function barcodeTypeFrom(scannerType: string): BarcodeType | undefined {
  const t = scannerType.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (t.endsWith("upce")) return "upc_e";
  if (t.endsWith("ean8")) return "ean8";
  return undefined;
}

/** GS1 check digit: from the right (excluding the check digit), weights 3, 1, 3, 1, ... */
function checkDigitOk(code: string): boolean {
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  let sum = 0;
  digits.reverse().forEach((d, i) => {
    sum += d * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

/** UPC-E (number system, six digits, check digit) to its 12-digit UPC-A. */
function upcEToUpcA(code: string): string {
  const [ns, d1, d2, d3, d4, d5, d6, check] = code.split("");
  let body: string;
  if (d6 === "0" || d6 === "1" || d6 === "2") body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  else if (d6 === "3") body = `${d1}${d2}${d3}00000${d4}${d5}`;
  else if (d6 === "4") body = `${d1}${d2}${d3}${d4}00000${d5}`;
  else body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  return `${ns}${body}${check}`;
}

/**
 * The form barcodes are stored and looked up in: 13 digits (EAN-13, or UPC-A with a leading 0)
 * or 8 digits (EAN-8). UPC-E is expanded. An 8-digit code with no scanner type is read as UPC-E
 * when it starts with 0 or 1 (UPC-E's number systems), otherwise as EAN-8.
 */
export function normalizeBarcode(raw: string, type?: BarcodeType): BarcodeResult {
  const digits = raw.replace(/[\s-]/g, "");
  if (digits !== "" && !/^\d+$/.test(digits)) return { ok: false, reason: "not_digits" };

  let code: string;
  if (digits.length === 8) {
    const upcE = type === "upc_e" || (type === undefined && (digits[0] === "0" || digits[0] === "1"));
    code = upcE ? `0${upcEToUpcA(digits)}` : digits;
  } else if (digits.length === 12) {
    code = `0${digits}`;
  } else if (digits.length === 13) {
    code = digits;
  } else if (digits.length === 14 && digits[0] === "0") {
    code = digits.slice(1);
  } else {
    return { ok: false, reason: "wrong_length" };
  }
  return checkDigitOk(code) ? { ok: true, code } : { ok: false, reason: "bad_check_digit" };
}

/**
 * True for a store's own barcode (GS1 "restricted circulation"): EAN-13 20-29, UPC-A number
 * systems 2 (priced by weight) and 4 (in-store use), and EAN-8 starting 0 or 2. Each store
 * assigns these itself, so the same code is a different product in another store: they are
 * never looked up on Open Food Facts or saved as shared foods. Takes a normalized code.
 * The barcode-lookup Edge Function keeps a copy in supabase/functions/barcode-lookup/off.ts.
 */
export function isStoreBarcode(code: string): boolean {
  return code.length === 8 ? /^[02]/.test(code) : /^(2|02|04)/.test(code);
}
