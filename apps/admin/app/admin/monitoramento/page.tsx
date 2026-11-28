"use client";

import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

type Check = { name: string; passed: boolean; ms: number };
type Incident = { id: string; module: string | null; error_message: string; created_at: string };

async function measure(name: string, run: () => PromiseLike<{ error: unknown }>): Promise<Check> {
  const start = performance.now();
  try {
    const { error } = await run();
    return { name, passed: !error, ms: Math.round(performance.now() - start) };
  } catch {
    return { name, passed: false, ms: Math.round(performance.now() - start) };
  }
}

export default function MonitoringPage() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);

  async function refresh() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    try {
      const [database, auth, storage, errors] = await Promise.all([
        measure("Banco de dados", () => supabase.from("profiles").select("id").limit(1)),
        measure("Autenticação", () => supabase.auth.getUser()),
        measure("Armazenamento", () => supabase.storage.listBuckets()),
        supabase.from("system_errors").select("id, module, error_message, created_at")
          .eq("resolved", false)
          .order("created_at", { ascending: false }).limit(10),
      ]);
      setChecks([database, auth, storage]);
      setIncidents(errors.error ? null : errors.data);
      if (errors.error) toast.error("Não foi possível carregar as ocorrências.");
      setCheckedAt(new Date());
    } catch {
      setChecks([]);
      setIncidents(null);
      toast.error("Não foi possível atualizar o monitoramento.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function sendDevotional() {
    setSending(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sua sessão expirou. Entre novamente.");
      const response = await fetch("/api/cron/daily-message", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const result = await response.json();
      if (result.failed > 0) {
        throw new Error(`${result.sent ?? 0} enviados e ${result.failed} com falha.`);
      }
      if (!response.ok) throw new Error(result.error || "Não foi possível enviar o devocional.");
      toast.success(result.message || `Devocional enviado para ${result.sent ?? result.sent_now ?? 0} destinatários.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar o devocional.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Monitoramento do sistema" description="Consultas de saúde e ocorrências recentes">
        <button type="button" onClick={refresh} disabled={loading}
          className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-muted focus-visible:ring-2">
          {loading ? "Verificando…" : "Atualizar"}
        </button>
      </PageHeader>

      <section aria-labelledby="service-checks">
        <h2 id="service-checks" className="mb-3 font-semibold">Serviços</h2>
        <div className="grid gap-3 sm:grid-cols-3" aria-live="polite">
          {checks.map(({ name, passed, ms }) => (
            <div key={name} className="rounded-xl border border-border bg-card p-4">
              <h3 className="font-medium">{name}</h3>
              <p className={passed ? "text-sm text-muted-foreground" : "text-sm text-red-500"}>
                {passed ? `Consulta respondeu em ${ms} ms` : "Falha na consulta"}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {checkedAt && `Última verificação às ${checkedAt.toLocaleTimeString("pt-BR")}.`}
          {" "}Entrega de push, e-mail e extração de mídia ainda estão sem medição.
        </p>
      </section>

      <section aria-labelledby="recent-incidents" className="rounded-xl border border-border bg-card p-4">
        <h2 id="recent-incidents" className="mb-3 font-semibold">Últimas ocorrências abertas</h2>
        {incidents?.length ? (
          <ul className="divide-y divide-border">
            {incidents.map((incident) => (
              <li key={incident.id} className="py-3 text-sm">
                <p className="break-words">{incident.error_message}</p>
                <p className="text-xs text-muted-foreground">
                  {incident.module && `${incident.module} · `}{new Date(incident.created_at).toLocaleString("pt-BR")}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {loading ? "Carregando…" : incidents ? "Nenhuma ocorrência aberta." : "Ocorrências indisponíveis."}
          </p>
        )}
      </section>

      <section aria-labelledby="daily-message" className="rounded-xl border border-border bg-card p-4">
        <h2 id="daily-message" className="mb-3 font-semibold">Devocional diário</h2>
        <button type="button" disabled={sending}
          onClick={() => {
            if (window.confirm("Disparar o devocional agora para os destinatários pendentes?")) void sendDevotional();
          }}
          className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-muted focus-visible:ring-2">
          {sending ? "Enviando…" : "Disparar devocional"}
        </button>
      </section>
    </div>
  );
}
