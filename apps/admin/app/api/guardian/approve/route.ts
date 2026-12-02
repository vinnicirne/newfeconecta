import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const tokenPattern = /^[a-f0-9]{64}$/i;
const privateHeaders = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: privateHeaders });
}

// Email scanners can open links before the guardian does.
export function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const destination = token && tokenPattern.test(token)
    ? "/guardian/approve?token=" + encodeURIComponent(token)
    : "/guardian/result?status=invalid";
  const response = NextResponse.redirect(new URL(destination, request.url), 303);
  for (const [name, value] of Object.entries(privateHeaders)) response.headers.set(name, value);
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null);
    const token = (body as { token?: unknown } | null)?.token;
    if (typeof token !== "string" || !tokenPattern.test(token)) {
      return errorResponse("Link de autorização inválido.", 400);
    }
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const { data: approval, error } = await supabase
      .rpc("approve_registration_guardian", { approval_token: tokenHash });
    if (error && error.code !== "PGRST202") throw error;
    if (approval?.status === "approved") {
      return NextResponse.json({ success: true, name: approval.name || "seu filho(a)" }, { headers: privateHeaders });
    }
    if (approval?.status) return errorResponse("Link expirado ou já utilizado.", 410);

    // Keep existing consent links valid for accounts registered before the private table.
    const validUntil = new Date().toISOString();
    const { data: legacy, error: readError } = await supabase.from("profiles")
      .select("id").in("guardian_token", [token, tokenHash])
      .eq("is_minor", true).eq("guardian_approved", false)
      .gt("guardian_token_expires_at", validUntil).maybeSingle();
    if (readError) throw readError;
    if (!legacy) return errorResponse("Link expirado ou já utilizado.", 410);

    const { data: registration, error: registrationError } = await supabase.from("profile_registration_details")
      .select("profile_id").eq("profile_id", legacy.id).maybeSingle();
    if (registrationError && registrationError.code !== "PGRST205") throw registrationError;
    if (registration) return errorResponse("Solicite um novo link de autorização.", 410);

    const { data: profile, error: updateError } = await supabase.from("profiles")
      .update({ guardian_approved: true, guardian_approved_at: validUntil, guardian_token: null })
      .eq("id", legacy.id).in("guardian_token", [token, tokenHash])
      .eq("is_minor", true).eq("guardian_approved", false)
      .gt("guardian_token_expires_at", validUntil).select("full_name").maybeSingle();
    if (updateError) throw updateError;
    if (!profile) return errorResponse("Link expirado ou já utilizado.", 410);
    return NextResponse.json({ success: true, name: profile.full_name || "seu filho(a)" }, { headers: privateHeaders });
  } catch {
    return errorResponse("Não foi possível concluir a autorização.", 500);
  }
}
