"use client";

import { useState } from "react";
import useSWR from "swr";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { analyticsAccountId, analyticsPeriods, analyticsPropertyId, type AnalyticsReport, type AnalyticsTotals } from "@/lib/google-analytics";
import { supabase } from "@/lib/supabase";

const integer = new Intl.NumberFormat("pt-BR");
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const card = "rounded-2xl border border-border bg-card p-4 sm:p-5";

async function readReport(url: string): Promise<AnalyticsReport> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Entre novamente para acessar o relatório.");
  const response = await fetch(url, { headers: { Authorization: `Bearer ${session.access_token}` } });
  const report = await response.json();
  if (!response.ok) throw new Error(report.error || "Não foi possível consultar o Google Analytics.");
  return report;
}

function Breakdown({ title, label, rows }: { title: string; label: string; rows: (AnalyticsTotals & { label: string })[] }) {
  return (
    <section className={card}>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">Sem dados no período.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="pb-2 text-left font-medium">{label}</th>
                <th className="px-2 pb-2 text-right font-medium">Usuários ativos</th>
                <th className="px-2 pb-2 text-right font-medium">Sessões</th>
                <th className="pb-2 text-right font-medium">Visualizações</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.label} className="border-b border-border last:border-0">
                  <td className="break-all py-2">{row.label}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{integer.format(row.users)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{integer.format(row.sessions)}</td>
                  <td className="py-2 text-right tabular-nums">{integer.format(row.views)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function GoogleAnalyticsAdminPage() {
  const [days, setDays] = useState(28);
  const { data, error, isLoading, isValidating, mutate } = useSWR<AnalyticsReport, Error>(
    `/api/admin/google-analytics?days=${days}`, readReport, { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const totals = data?.totals;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 text-foreground sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Google Analytics</h1>
          <p className="text-sm text-muted-foreground">Visitas medidas nas páginas públicas do FéConecta.</p>
        </div>
        <a href={`https://analytics.google.com/analytics/web/#/a${analyticsAccountId}p${analyticsPropertyId}/reports/intelligenthome`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4">
          Abrir Google Analytics <ExternalLink className="size-4" />
        </a>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-sm font-medium">
          Período
          <select className="mt-1 block rounded-lg border border-border bg-background px-3 py-2" value={days} onChange={event => setDays(Number(event.target.value))}>
            {analyticsPeriods.map(period => <option key={period} value={period}>Últimos {period} dias</option>)}
          </select>
        </label>
        <button type="button" onClick={() => void mutate()} disabled={isValidating} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-60">
          <RefreshCw className={`size-4 ${isValidating ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      {isLoading && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Carregando métricas…</p>}
      {error && <p role="alert" className={`${card} text-sm`}>{error.message}</p>}
      {data && totals && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Usuários ativos", integer.format(totals.users)],
              ["Sessões", integer.format(totals.sessions)],
              ["Visualizações", integer.format(totals.views)],
              ["Engajamento", percent.format(totals.engagementRate)],
            ].map(([name, value]) => (
              <dl key={name} className={card}><dt className="text-sm text-muted-foreground">{name}</dt><dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd></dl>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Breakdown title="Canais de aquisição" label="Canal" rows={data.channels} />
            <Breakdown title="Acessos por domínio" label="Domínio" rows={data.hosts} />
          </div>
        </>
      )}
    </div>
  );
}
