import { supabase } from "@/lib/supabase";

export async function readGoogleReport<T>(url: string): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Entre novamente para acessar o relatório.");
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Não foi possível carregar o relatório.");
  return data;
}
