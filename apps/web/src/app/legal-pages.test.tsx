import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrivacyPage, { metadata as privacyMetadata } from "./privacy/page";
import TermsPage, { metadata as termsMetadata } from "./terms/page";

const pages = [
  { name: "privacy", html: renderToStaticMarkup(<PrivacyPage />), metadata: privacyMetadata },
  { name: "terms", html: renderToStaticMarkup(<TermsPage />), metadata: termsMetadata },
];

describe.each(pages)("the $name page", ({ html, metadata }) => {
  it("says it is a draft before anything else, and stays out of search engines while it is", () => {
    expect(html.indexOf("Draft, not in force.")).toBeGreaterThan(0);
    expect(html.indexOf("Draft, not in force.")).toBeLessThan(html.indexOf("<h1"));
    expect(metadata.robots).toEqual({ index: false });
  });

  it("is for adults, is not medical advice, and says how to delete an account", () => {
    expect(html).toMatch(/18 (and|or) over/);
    expect(html).toContain("Not medical advice");
    expect(html).toMatch(/To have your account and\s+everything in it\s+deleted, write to|To have your account\s+deleted,\s+write to/);
  });
});

describe("the privacy page", () => {
  it("names everyone who gets data, and rules out advertising", () => {
    for (const name of ["Supabase", "Google (Gemini)", "The coach", "Open Food Facts"]) {
      expect(pages[0]!.html).toContain(`<strong>${name}</strong>`);
    }
    expect(pages[0]!.html).toContain("never used for advertising");
  });

  it("says how to get a copy of your data", () => {
    expect(pages[0]!.html).toContain("open Profile, then Export my data");
  });
});
