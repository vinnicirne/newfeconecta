import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const logIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pixel = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==", "base64"));

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (id && logIdPattern.test(id) && url && key) {
    try {
      const supabase = createClient(url, key, { auth: { persistSession: false } });
      const { error } = await supabase.from("email_logs")
        .update({ opened_at: new Date().toISOString() })
        .eq("id", id)
        .in("status", ["sending", "success", "sent", "delivered"])
        .is("opened_at", null)
        .abortSignal(AbortSignal.timeout(3000));
      if (error) console.error("[EmailOpen] Falha ao registrar abertura:", error.code);
    } catch {
      console.error("[EmailOpen] Serviço de rastreamento indisponível.");
    }
  }

  return new Response(pixel, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
