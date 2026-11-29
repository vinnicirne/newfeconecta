import { describe, expect, it } from "vitest";
import { safeAuthDestination } from "../auth-destination";

describe("destinos após autenticação", () => {
  it("mantém caminho, filtros e âncora de uma página interna", () => {
    expect(safeAuthDestination("/messages?tab=all#latest")).toBe("/messages?tab=all#latest");
  });

  it.each(["https://example.test/", "//example.test/", "/..//example.test/", "/login?redirect=/messages", null])(
    "volta ao início quando o destino não pode ser usado: %s",
    destination => expect(safeAuthDestination(destination)).toBe("/")
  );
});
