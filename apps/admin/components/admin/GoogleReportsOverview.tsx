"use client";

import Link from "next/link";
import useSWR from "swr";
import { PeriodChange } from "@/components/admin/PeriodChange";
import { readGoogleReport } from "@/lib/google-report-client";
import type { AnalyticsComparison } from "@/lib/google-analytics";
import type { SearchComparison } from "@/lib/google-search-console";

const integer = new Intl.NumberFormat("pt-BR");
const options = { revalidateOnFocus: false, shouldRetryOnError: false };
const tile = "min-w-0 rounded-xl border border-border bg-card p-4";

export function GoogleReportsOverview() {
  const search = useSWR<SearchComparison, Error>("/api/admin/google-search?view=overview&days=28", readGoogleReport<SearchComparison>, options);
  const analytics = useSWR<AnalyticsComparison, Error>("/api/admin/google-analytics?view=overview&days=28", readGoogleReport<AnalyticsComparison>, options);
  const searchMetrics = search.data?.totals;
  const channel = analytics.data?.channels[0];
  const growingPage = search.data?.movers.find(row => row.clicks > row.previousClicks);

  return (
    <section aria-labelledby="google-reports-overview">
      <div className="mb-3">
        <h2 id="google-reports-overview" className="font-semibold text-foreground">Visibilidade no Google e visitas</h2>
        <p className="text-xs text-muted-foreground">Últimos 28 dias disponíveis e comparação com o período anterior.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <article className={tile}>
          <h3 className="text-sm font-semibold">Como aparecemos no Google?</h3>
          {search.isLoading ? <p className="mt-2 text-sm text-muted-foreground">Carregando…</p> : searchMetrics ? (
            <>
              <p className="mt-2 text-sm">{integer.format(searchMetrics.impressions)} impressões · {integer.format(searchMetrics.clicks)} cliques</p>
              <p className="mt-1 text-xs text-muted-foreground">Variação de cliques</p>
              <PeriodChange value={searchMetrics.clicks} previous={search.data?.previousTotals?.clicks} />
            </>
          ) : <p className="mt-2 text-sm text-muted-foreground">{search.error ? "Relatório temporariamente indisponível." : "Sem dados consolidados para o domínio principal."}</p>}
          <Link href="/admin/google-search" className="mt-3 inline-block text-xs font-semibold underline underline-offset-4">Abrir Google Search</Link>
        </article>

        <article className={tile}>
          <h3 className="text-sm font-semibold">De onde vêm as visitas?</h3>
          {analytics.isLoading ? <p className="mt-2 text-sm text-muted-foreground">Carregando…</p> : channel ? (
            <>
              <p className="mt-2 text-sm">{channel.label} · {integer.format(channel.sessions)} sessões</p>
              <p className="mt-1 text-xs text-muted-foreground">Canal com mais sessões no período</p>
            </>
          ) : <p className="mt-2 text-sm text-muted-foreground">{analytics.error ? "Relatório temporariamente indisponível." : "Sem sessões atribuídas a canais no período."}</p>}
          <Link href="/admin/google-analytics" className="mt-3 inline-block text-xs font-semibold underline underline-offset-4">Abrir Google Analytics</Link>
        </article>

        <article className={tile}>
          <h3 className="text-sm font-semibold">Qual página está crescendo?</h3>
          {search.isLoading ? <p className="mt-2 text-sm text-muted-foreground">Carregando…</p> : growingPage ? (
            <>
              <p className="mt-2 break-all text-sm">{growingPage.url}</p>
              <p className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">+{integer.format(growingPage.clicks - growingPage.previousClicks)} cliques vs. período anterior</p>
            </>
          ) : <p className="mt-2 text-sm text-muted-foreground">{search.error ? "Relatório temporariamente indisponível." : "Sem ganho de cliques entre as páginas comparáveis."}</p>}
          <Link href="/admin/google-search" className="mt-3 inline-block text-xs font-semibold underline underline-offset-4">Ver ganhos e perdas</Link>
        </article>
      </div>
    </section>
  );
}
