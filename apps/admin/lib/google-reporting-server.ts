import { createClient } from "@supabase/supabase-js";
import jwt from "jsonwebtoken";
import { requireAuth } from "@/lib/auth-server";

export class GoogleReportError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const googleTokenUrl = "https://oauth2.googleapis.com/token";
export function googleTokenProvider(secretName: string, scope: string, service: string) {
  let pendingToken: Promise<{ value: string; expiresAt: number }> | undefined;

  async function requestGoogleToken() {
    const value = process.env[secretName];
    if (!value) throw new GoogleReportError(`A integração do ${service} ainda precisa ser conectada.`, 503);

    let assertion: string;
    try {
      const credentials = JSON.parse(value);
      if (credentials.type !== "service_account"
        || typeof credentials.client_email !== "string" || !credentials.client_email
        || typeof credentials.private_key !== "string" || !credentials.private_key) {
        throw new Error("Credencial inválida");
      }
      assertion = jwt.sign({ scope },
        credentials.private_key, {
          algorithm: "RS256", issuer: credentials.client_email, audience: googleTokenUrl, expiresIn: "1h",
          keyid: typeof credentials.private_key_id === "string" ? credentials.private_key_id : undefined,
        });
    } catch {
      throw new GoogleReportError(`A credencial do ${service} está inválida.`, 503);
    }

    const response = await fetch(googleTokenUrl, {
      method: "POST",
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new GoogleReportError("Não foi possível autenticar a conta de serviço do Google.", 502);
    const { access_token, expires_in } = await response.json();
    if (typeof access_token !== "string" || !access_token || !Number.isFinite(expires_in) || expires_in <= 0) {
      throw new GoogleReportError("O Google não retornou um token válido.", 502);
    }
    return { value: access_token, expiresAt: Date.now() + expires_in * 1000 };
  }

  return async function getGoogleToken() {
    if (pendingToken) {
      const current = pendingToken;
      const token = await current;
      if (token.expiresAt > Date.now() + 60_000) return token.value;
      if (current === pendingToken) pendingToken = undefined;
    }
    pendingToken ??= requestGoogleToken().catch(error => {
      pendingToken = undefined;
      throw error;
    });
    return (await pendingToken).value;
  };
}

export async function requireGoogleReportAdmin(request: Request) {
  const user = await requireAuth(request).catch(() => null);
  if (!user) throw new GoogleReportError("Entre na sua conta para acessar o relatório.", 401);
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new GoogleReportError("Não foi possível verificar o acesso administrativo.", 503);
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (error) throw new GoogleReportError("Não foi possível verificar o acesso administrativo.", 503);
  if (data?.role !== "admin" && data?.role !== "superadmin") {
    throw new GoogleReportError("Este relatório é restrito a administradores.", 403);
  }
}

export async function googleReportJson<T>(url: string, token: string, body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 403) {
    throw new GoogleReportError("Verifique se a API está ativa e se a conta de serviço tem acesso de leitura a esta propriedade.", 502);
  }
  if (!response.ok) throw new GoogleReportError("O Google não retornou os dados do relatório. Tente novamente.", 502);
  return response.json();
}
