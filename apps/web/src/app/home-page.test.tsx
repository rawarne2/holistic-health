import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HomePage, { metadata } from "./page";

const html = renderToStaticMarkup(<HomePage />);

describe("the home page", () => {
  it("says the app cannot be had yet, and stays out of search engines until it can", () => {
    expect(html).toContain("In development, not available yet.");
    expect(metadata.robots).toEqual({ index: false });
  });

  it("links to the privacy policy and the terms, and asks for nothing", () => {
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).not.toMatch(/<(form|input|button)/);
  });

  it("is for adults, and is not medical advice", () => {
    expect(html).toContain("18 and over");
    expect(html).toContain("not medical advice");
  });
});
