import { describe, expect, it } from "vitest";
import { analyticsPage } from "@/lib/google-analytics";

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
});
