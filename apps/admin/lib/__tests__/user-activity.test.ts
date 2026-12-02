import { describe, expect, it } from "vitest";
import { activityPage } from "@/lib/user-activity";

describe("user activity page labels", () => {
  it("distinguishes screens without sending private identifiers", () => {
    expect(activityPage("/biblia/salmos/23/1", false)).toBe("biblia:versiculo");
    expect(activityPage("/biblia/salmos/23", false)).toBe("biblia:capitulo");
    expect(activityPage("/igreja/igreja-exemplo/culto", false)).toBe("igrejas:culto");
    expect(activityPage("/messages/conversa-exemplo", false)).toBe("chat");
    expect(activityPage("/profile/nome-exemplo", false)).toBe("perfil:publico");
    expect(activityPage("/privado/referencia-exemplo", false)).toBe("outros");
  });

  it("ignores administrative and authentication screens", () => {
    expect(activityPage("/admin/users", true)).toBeNull();
    expect(activityPage("/complete-profile", false)).toBeNull();
    expect(activityPage("/guardian/token-exemplo", false)).toBeNull();
    expect(activityPage("/", true)).toBe("fe_music:player");
  });
});
