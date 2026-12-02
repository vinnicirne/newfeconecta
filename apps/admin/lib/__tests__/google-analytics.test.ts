import { describe, expect, it } from "vitest";
import { analyticsPage, analyticsReferrer } from "@/lib/google-analytics";

describe("Google Analytics public page measurement", () => {
  it("supports both production addresses", () => {
    expect(analyticsPage("www.feconecta.com.br", "/")).toBe("/");
    expect(analyticsPage("newfeconecta.vercel.app", "/")).toBe("/");
    expect(analyticsPage("localhost", "/")).toBeNull();
  });

  it("groups public content URLs and excludes private routes", () => {
    expect(analyticsPage("www.feconecta.com.br", "/culto/igreja-exemplo")).toBe("/culto");
    expect(analyticsPage("www.feconecta.com.br", "/biblia/salmos/123")).toBe("/biblia");
    for (const path of ["/admin", "/profile/exemplo", "/messages", "/igreja/exemplo/culto"]) {
      expect(analyticsPage("www.feconecta.com.br", path)).toBeNull();
    }
  });

  it("keeps the origin of known acquisition channels without sending the referrer path or query", () => {
    expect(analyticsReferrer("https://www.google.com.br/search?q=private")).toBe("https://www.google.com.br/");
    expect(analyticsReferrer("https://l.facebook.com/link?secret=private")).toBe("https://l.facebook.com/");
    expect(analyticsReferrer("https://www.feconecta.com.br/profile/test")).toBe("");
    expect(analyticsReferrer("https://facebook.com.example.org/private")).toBe("");
  });
});
