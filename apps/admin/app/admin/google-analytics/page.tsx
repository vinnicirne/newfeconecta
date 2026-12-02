"use client";

import { useState } from "react";
import useSWR from "swr";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PeriodChange } from "@/components/admin/PeriodChange";
import { analyticsAccountId, analyticsPeriods, analyticsPropertyId, type AnalyticsReport, type AnalyticsBreakdown } from "@/lib/google-analytics";
import { readGoogleReport } from "@/lib/google-report-client";

const integer = new Intl.NumberFormat("pt-BR");
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const card = "rounded-2xl border border-border bg-card p-4 sm:p-5";

function Breakdown({ title, label, rows, previous }: { title: string; label: string; rows: AnalyticsBreakdown[]; previous?: AnalyticsBreakdown[] }) {
  const currentByLabel = new Map(rows.map(row => [row.label, row]));
  const previousByLabel = new Map(previous?.map(row => [row.label, row]));
  const labels = Array.from(new Set([...rows, ...(previous ?? [])].map(row => row.label)));
  return (
    <section className={card}>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {labels.length === 0 ? <p className="text-sm text-muted-foreground">Sem dados no período.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="pb-2 text-left font-medium">{label}</th>
                <th className="px-2 pb-2 text-right font-medium">Usuários ativos</th>
                <th className="px-2 pb-2 text-right font-medium">Sessões</th>
                {previous && <th className="px-2 pb-2 text-right font-medium">Sessões anteriores</th>}
                <th className="pb-2 text-right font-medium">Visualizações</th>
              </tr>
            </thead>
            <tbody>
              {labels.map(value => {
                const row = currentByLabel.get(value);
                const before = previousByLabel.get(value);
                return (
                  <tr key={value} className="border-b border-border last:border-0">
                    <td className="break-all py-2">{value}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{row ? integer.format(row.users) : "—"}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{row ? integer.format(row.sessions) : "—"}</td>
                    {previous && <td className="px-2 py-2 text-right tabular-nums">{before ? integer.format(before.sessions) : "—"}<PeriodChange value={row?.sessions} previous={before?.sessions} /></td>}
                    <td className="py-2 text-right tabular-nums">{row ? integer.format(row.views) : "—"}</td>
                  </tr>
                );
              })}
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
    `/api/admin/google-analytics?days=${days}`, readGoogleReport<AnalyticsReport>, { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const totals = data?.totals;
  const previous = data?.previousTotals;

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
      {data && (
        <>
          <p className="text-xs text-muted-foreground">Últimos {days} dias completos e os {days} dias anteriores. Medição nas páginas públicas após consentimento.</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: "Usuários ativos", value: totals?.users, previous: previous?.users, format: integer },
              { label: "Sessões", value: totals?.sessions, previous: previous?.sessions, format: integer },
              { label: "Visualizações", value: totals?.views, previous: previous?.views, format: integer },
              { label: "Engajamento", value: totals?.engagementRate, previous: previous?.engagementRate, format: percent, kind: "rate" as const },
            ].map(({ label, value, previous, format, kind }) => (
              <dl key={label} className={card}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums">{value == null ? "—" : format.format(value)}</dd>
                <dd className="mt-1"><PeriodChange value={value} previous={previous} kind={kind} /></dd>
              </dl>
            ))}
          </div>
          <section className={card}>
            <h2 className="mb-3 font-semibold">Sessões e visualizações por dia</h2>
            {data.daily.length ? (
              <div aria-label="Sessões e visualizações por dia" className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.daily}>
                    <CartesianGrid vertical={false} stroke="currentColor" opacity={0.12} />
                    <XAxis dataKey="label" tickFormatter={value => `${value.slice(6, 8)}/${value.slice(4, 6)}`} minTickGap={20} tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip labelFormatter={value => `${value.slice(6, 8)}/${value.slice(4, 6)}/${value.slice(0, 4)}`} contentStyle={{ color: "#172220" }} />
                    <Legend />
                    <Line dataKey="sessions" name="Sessões" stroke="#078371" strokeWidth={2} />
                    <Line dataKey="views" name="Visualizações" stroke="#4f7adb" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="text-sm text-muted-foreground">Sem dados no período.</p>}
          </section>
          <div className="grid gap-4 lg:grid-cols-2">
            <Breakdown title="Canais de aquisição" label="Canal" rows={data.channels} />
            <Breakdown title="Páginas públicas mais visitadas" label="Página" rows={data.pages} />
          </div>
          <Breakdown title="Acessos por domínio e período" label="Domínio" rows={data.hosts} previous={data.previousHosts} />
        </>
      )}
    </div>
  );
}
