"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PeriodChange } from "@/components/admin/PeriodChange";
import { readGoogleReport } from "@/lib/google-report-client";
import {
  searchConsoleLink,
  searchPeriods,
  searchProperties,
  type SearchInspection,
  type SearchMetrics,
  type SearchProperty,
  type SearchReport,
} from "@/lib/google-search-console";

const integer = new Intl.NumberFormat("pt-BR");
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });
const panel = "rounded-2xl border border-border bg-card p-4 sm:p-5";
const field = "rounded-lg border border-border bg-background px-3 py-2 text-sm";

function readReport<T>(query: URLSearchParams | string) {
  return readGoogleReport<T>(`/api/admin/google-search?${query}`);
}

function formatDate(value: string) {
  return value.slice(0, 10).split("-").reverse().join("/");
}

function TopResults({ title, label, rows, description }: { title: string; label: string; rows: SearchMetrics[]; description?: string }) {
  return (
    <section className={panel}>
      <h2 className="mb-3 text-base font-semibold">{title}</h2>
      {description && <p className="mb-3 text-xs text-muted-foreground">{description}</p>}
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">Sem dados no período.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground">
              <tr className="border-b border-border">
                <th className="pb-2 text-left font-medium">{label}</th>
                <th className="px-2 pb-2 text-right font-medium">Cliques</th>
                <th className="pb-2 text-right font-medium">Impressões</th>
                {description && <th className="pl-2 pb-2 text-right font-medium">CTR</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.keys?.[0]} className="border-b border-border last:border-0">
                  <td className="max-w-64 break-all py-2">{row.keys?.[0]}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{integer.format(row.clicks)}</td>
                  <td className="py-2 text-right tabular-nums">{integer.format(row.impressions)}</td>
                  {description && <td className="pl-2 py-2 text-right tabular-nums">{percent.format(row.ctr)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function SearchMovers({ rows }: { rows: SearchReport["movers"] }) {
  const signed = new Intl.NumberFormat("pt-BR", { signDisplay: "exceptZero" });
  return (
    <section className={panel}>
      <h2 className="mb-1 font-semibold">Páginas que ganharam ou perderam cliques</h2>
      <p className="mb-3 text-xs text-muted-foreground">Comparação de páginas presentes entre as 100 primeiras retornadas em ambos os períodos.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {[
          { label: "Maiores ganhos", rows: rows.filter(row => row.clicks > row.previousClicks).slice(0, 5) },
          { label: "Maiores perdas", rows: rows.filter(row => row.clicks < row.previousClicks).reverse().slice(0, 5) },
        ].map(group => (
          <div key={group.label}>
            <h3 className="mb-2 text-sm font-semibold">{group.label}</h3>
            {group.rows.length ? (
              <ul className="divide-y divide-border text-sm">
                {group.rows.map(row => (
                  <li key={row.url} className="flex items-start justify-between gap-3 py-2">
                    <span className="min-w-0 break-all">{row.url}</span>
                    <span className="shrink-0 tabular-nums">{signed.format(row.clicks - row.previousClicks)} cliques</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Sem variações comparáveis.</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

function SearchTargets({ report }: { report: SearchReport }) {
  const [selected, setSelected] = useState(0);
  const target = report.targets[selected];
  if (!target) return null;
  const byDate = new Map(target.daily.map(row => [row.keys?.[0], row.impressions ? row.position : null]));
  const points = [];
  for (let time = Date.parse(report.startDate); time <= Date.parse(report.endDate); time += 86400000) {
    const date = new Date(time).toISOString().slice(0, 10);
    points.push({ date, position: byDate.get(date) ?? null });
  }
  return (
    <section className={panel}>
      <h2 className="mb-3 font-semibold">Posição das buscas-alvo</h2>
      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Busca para mostrar no gráfico">
        {report.targets.map((item, index) => (
          <button key={item.label} type="button" aria-pressed={index === selected} onClick={() => setSelected(index)}
            className={`rounded-lg border px-3 py-2 text-left text-sm ${index === selected ? "border-whatsapp-teal bg-whatsapp-teal/10" : "border-border"}`}>
            <span className="block font-semibold">{item.label}</span>
            <span className="block text-muted-foreground">
              {item.totals?.impressions ? `Posição média ${decimal.format(item.totals.position)} · ${integer.format(item.totals.impressions)} impressões` : "Sem impressões para medir a posição."}
            </span>
            <PeriodChange
              value={item.totals?.impressions ? item.totals.position : null}
              previous={item.previousTotals?.impressions ? item.previousTotals.position : null}
              kind="position"
            />
          </button>
        ))}
      </div>
      {target.totals?.impressions ? (
        <div aria-label={`Posição diária para ${target.label}`} className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points}>
              <CartesianGrid vertical={false} stroke="currentColor" opacity={0.12} />
              <XAxis dataKey="date" tickFormatter={value => formatDate(value).slice(0, 5)} minTickGap={20} tick={{ fontSize: 11 }} />
              <YAxis domain={[1, "auto"]} reversed allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip labelFormatter={formatDate} contentStyle={{ color: "#172220" }} />
              <Line dataKey="position" name="Posição média" stroke="#078371" strokeWidth={2} dot={{ r: 2 }} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : null}
      <p className="mt-2 text-xs text-muted-foreground">O número 1 é a melhor posição. O gráfico deixa em branco os dias sem impressões.</p>
    </section>
  );
}

function UrlInspection({ property }: { property: SearchProperty }) {
  const [url, setUrl] = useState<string>(searchProperties[property].homepage);
  const [result, setResult] = useState<SearchInspection | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setResult(null);
    setError("");
    try {
      setResult(await readReport<SearchInspection>(new URLSearchParams({ property, inspect: url.trim() })));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível inspecionar a URL.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className={panel}>
      <h2 className="mb-3 text-base font-semibold">Inspeção de URL</h2>
      <form onSubmit={inspect} className="flex flex-col gap-2 sm:flex-row">
        <input aria-label="URL para inspecionar" type="url" maxLength={2048} required value={url} onChange={event => setUrl(event.target.value)} className={`${field} w-full`} />
        <button disabled={loading} className="shrink-0 rounded-lg bg-whatsapp-teal px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {loading ? "Inspecionando…" : "Inspecionar"}
        </button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {result && (
        <dl className="mt-4 space-y-2 text-sm">
          <div><dt className="font-semibold">Status no índice</dt><dd>{result.coverageState || "Indisponível"}</dd></div>
          {result.lastCrawlTime && <div><dt className="font-semibold">Último rastreamento</dt><dd>{formatDate(result.lastCrawlTime)}</dd></div>}
          {result.googleCanonical && <div><dt className="font-semibold">URL canônica do Google</dt><dd className="break-all">{result.googleCanonical}</dd></div>}
        </dl>
      )}
    </section>
  );
}

export default function GoogleSearchAdminPage() {
  const [property, setProperty] = useState<SearchProperty>("web");
  const [days, setDays] = useState(28);
  const [metric, setMetric] = useState<"impressions" | "clicks">("impressions");
  const key = new URLSearchParams({ property, days: String(days) }).toString();
  const { data, error, isLoading, isValidating, mutate } = useSWR<SearchReport, Error>(
    key, readReport<SearchReport>, { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const totals = data?.totals;
  const previous = data?.previousTotals;
  const metricLabel = metric === "impressions" ? "Impressões" : "Cliques";

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 text-foreground sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Google Search</h1>
          <p className="text-sm text-muted-foreground">Desempenho nos resultados orgânicos do Google.</p>
        </div>
        <a href={searchConsoleLink(property)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4">
          Abrir Search Console <ExternalLink className="size-4" />
        </a>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-48 text-sm font-medium">
          Propriedade
          <select className={`${field} mt-1 block w-full`} value={property} onChange={event => setProperty(event.target.value as SearchProperty)}>
            {Object.entries(searchProperties).map(([key, site]) => <option key={key} value={key}>{site.label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Período
          <select className={`${field} mt-1 block w-full`} value={days} onChange={event => setDays(Number(event.target.value))}>
            {searchPeriods.map(period => <option key={period} value={period}>Últimos {period} dias</option>)}
          </select>
        </label>
        <button type="button" onClick={() => void mutate()} disabled={isValidating} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-60">
          <RefreshCw className={`size-4 ${isValidating ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      {isLoading && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Carregando relatório…</p>}
      {error && <p role="alert" className={`${panel} text-sm`}>{error.message}</p>}
      {data && (
        <>
          <p className="text-xs text-muted-foreground">Dados consolidados de {formatDate(data.startDate)} a {formatDate(data.endDate)}. Comparação com {formatDate(data.previousStartDate)} a {formatDate(data.previousEndDate)}.</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: "Cliques", value: totals?.clicks, previous: previous?.clicks, format: integer, kind: "count" as const },
              { label: "Impressões", value: totals?.impressions, previous: previous?.impressions, format: integer, kind: "count" as const },
              { label: "CTR", value: totals?.impressions ? totals.ctr : null, previous: previous?.impressions ? previous.ctr : null, format: percent, kind: "rate" as const },
              { label: "Posição média", value: totals?.impressions ? totals.position : null, previous: previous?.impressions ? previous.position : null, format: decimal, kind: "position" as const },
            ].map(({ label, value, previous, format, kind }) => (
              <dl key={label} className={panel}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums">{value == null ? "—" : format.format(value)}</dd>
                <dd className="mt-1"><PeriodChange value={value} previous={previous} kind={kind} /></dd>
              </dl>
            ))}
          </div>
          <SearchTargets report={data} />

          <section className={panel}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold">Evolução diária</h2>
                <p className="text-xs text-muted-foreground">{formatDate(data.startDate)} a {formatDate(data.endDate)}</p>
              </div>
              <select aria-label="Métrica do gráfico" className={field} value={metric} onChange={event => setMetric(event.target.value as "impressions" | "clicks")}>
                <option value="impressions">Impressões</option>
                <option value="clicks">Cliques</option>
              </select>
            </div>
            {data.daily.length === 0 ? <p className="text-sm text-muted-foreground">Sem dados no período.</p> : (
              <div aria-label={metricLabel} className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.daily.map(row => ({ ...row, day: formatDate(row.keys?.[0] || "").slice(0, 5) }))}>
                    <CartesianGrid vertical={false} stroke="currentColor" opacity={0.12} />
                    <XAxis dataKey="day" tick={{ fontSize: 12 }} minTickGap={16} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} width={44} />
                    <Tooltip contentStyle={{ color: "#172220" }} />
                    <Bar dataKey={metric} name={metricLabel} fill="#078371" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <TopResults title="Principais buscas" label="Busca" rows={data.queries} />
            <TopResults title="Principais páginas" label="URL" rows={data.pages} />
          </div>
          <SearchMovers rows={data.movers} />
          <TopResults title="Buscas com oportunidade de melhorar cliques" label="Busca" rows={data.opportunities}
            description="Consultas retornadas pelo Google com pelo menos 20 impressões e CTR abaixo de 3%." />

          <section className={panel}>
            <h2 className="mb-3 font-semibold">Sitemaps</h2>
            {data.sitemaps.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum sitemap enviado nesta propriedade.</p> : (
              <ul className="divide-y divide-border text-sm">
                {data.sitemaps.map(sitemap => (
                  <li key={sitemap.path} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="break-all">{sitemap.path}</span>
                    <span className="text-muted-foreground">
                      {Number(sitemap.errors) > 0 ? `${sitemap.errors} erro(s)`
                        : sitemap.isPending ? "Em processamento"
                        : sitemap.lastDownloaded ? `Lido em ${formatDate(sitemap.lastDownloaded)}` : "Aguardando leitura"}
                      {Number(sitemap.warnings) > 0 && ` · ${sitemap.warnings} aviso(s)`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <UrlInspection key={property} property={property} />
      <div className="flex flex-wrap gap-4 text-sm underline underline-offset-4">
        <a href={searchConsoleLink(property, "/https")} target="_blank" rel="noopener noreferrer">Relatório HTTPS</a>
        <a href={searchConsoleLink(property, "/core-web-vitals")} target="_blank" rel="noopener noreferrer">Core Web Vitals</a>
      </div>
    </div>
  );
}
