"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type Summary = {
  template_key: string;
  sent: number;
  tracked: number;
  opened: number;
  legacy_opened: number;
  failed: number;
};

type Delivery = {
  id: string;
  email: string;
  subject: string | null;
  template_key: string;
  status: string;
  sent_at: string;
  opened_at: string | null;
  open_tracking_enabled: boolean;
  error_message: string | null;
};

type Template = { id: string; key?: string; slug?: string; name?: string; subject: string };

const sentStatuses = ["success", "sent", "delivered"];
const pageSize = 25;
const number = new Intl.NumberFormat("pt-BR");
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});
const fieldClass = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus-visible:ring-2";
const actionClass = "rounded-lg border border-border px-3 py-2 text-xs hover:bg-muted focus-visible:ring-2 disabled:opacity-40";

function openingLabel(row: Delivery): string {
  if (row.status === "sending") return "Envio pendente";
  if (!sentStatuses.includes(row.status)) return "Falha de envio";
  if (row.opened_at) return "Abertura detectada";
  return row.open_tracking_enabled ? "Sem abertura detectada" : "Sem dado de abertura";
}

export function EmailEngagement({ templates, refreshVersion }: { templates: Template[]; refreshVersion: number }) {
  const [summary, setSummary] = useState<Summary[] | null>(null);
  const [summaryError, setSummaryError] = useState(false);
  const [rows, setRows] = useState<Delivery[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [templateKey, setTemplateKey] = useState("");
  const [page, setPage] = useState(0);
  const since = useMemo(() => new Date(Date.now() - 30 * 86400_000).toISOString(), []);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchSummary() {
      setSummaryError(false);
      try {
        const { data, error } = await supabase.rpc("email_open_summary", { p_since: since })
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) throw error;
        setSummary(data ?? []);
      } catch {
        if (!controller.signal.aborted) {
          setSummary(null);
          setSummaryError(true);
        }
      }
    }
    void fetchSummary();
    return () => controller.abort();
  }, [refreshVersion, since]);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchDeliveries() {
      setLoading(true);
      setFailed(false);
      try {
        let query = supabase.from("email_logs")
          .select("id,email,subject,template_key,status,sent_at,opened_at,open_tracking_enabled,error_message", { count: "exact" })
          .gte("sent_at", since);

        if (search) query = query.ilike("email", `%${search.replace(/[\%_*]/g, "\$&")}%`);
        if (templateKey) query = query.eq("template_key", templateKey);
        if (filter === "opened") query = query.in("status", sentStatuses).not("opened_at", "is", null);
        if (filter === "unopened") query = query.in("status", sentStatuses).eq("open_tracking_enabled", true).is("opened_at", null);
        if (filter === "failed") query = query.in("status", ["error", "failed"]);

        const { data, count, error } = await query.order("sent_at", { ascending: false })
          .order("id", { ascending: false }).range(page * pageSize, (page + 1) * pageSize - 1)
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) throw error;

        const resultCount = count ?? 0;
        const lastPage = Math.max(0, Math.ceil(resultCount / pageSize) - 1);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setRows(data ?? []);
        setTotal(resultCount);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void fetchDeliveries();
    return () => controller.abort();
  }, [filter, page, refreshVersion, search, since, templateKey]);

  const labels = new Map(templates.map(template => [template.key || template.slug || template.id, template.name || template.subject]));
  const comparisons = (summary ?? []).slice().sort((a, b) => b.sent - a.sent || a.template_key.localeCompare(b.template_key));
  const totals = summary?.reduce((total, item) => ({
    sent: total.sent + item.sent,
    tracked: total.tracked + item.tracked,
    opened: total.opened + item.opened,
    legacy: total.legacy + item.legacy_opened,
    failed: total.failed + item.failed,
  }), { sent: 0, tracked: 0, opened: 0, legacy: 0, failed: 0 });

  return (
    <div className="space-y-6 p-4 sm:p-5">
      <section aria-labelledby="email-metrics" className="space-y-3">
        <h3 id="email-metrics" className="font-semibold">Resumo de aberturas</h3>
        {summaryError && <p role="alert" className="text-sm text-red-500">Não foi possível carregar o resumo. Use Atualizar para tentar novamente.</p>}
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Envios aceitos", totals ? number.format(totals.sent) : "—"],
            ["Aberturas detectadas", totals ? number.format(totals.opened + totals.legacy) : "—"],
            ["Taxa nos rastreados", totals?.tracked ? percent.format(totals.opened / totals.tracked) : "—"],
            ["Falhas de envio", totals ? number.format(totals.failed) : "—"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-border bg-background p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">
          {totals && `${number.format(totals.tracked)} dos ${number.format(totals.sent)} envios aceitos têm rastreamento confirmado. `}
          O carregamento da imagem sinaliza uma abertura. Bloqueios e pré-carregamentos automáticos podem afetar a medição.
        </p>
      </section>

      {comparisons.length > 0 && (
        <section aria-labelledby="email-template-comparison" className="space-y-2">
          <h3 id="email-template-comparison" className="font-semibold">Desempenho por template</h3>
          <p className="text-xs text-muted-foreground">Compare modelos com volumes semelhantes para decidir quais assuntos testar.</p>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40">
                <tr>{["Template", "Aceitos", "Rastreados", "Aberturas rastreadas", "Taxa"].map(label => (
                  <th key={label} scope="col" className="px-3 py-2">{label}</th>
                ))}</tr>
              </thead>
              <tbody>
                {comparisons.map(item => (
                  <tr key={item.template_key} className="border-t border-border tabular-nums">
                    <th scope="row" className="px-3 py-2 font-medium">
                      <button className="break-words text-left text-whatsapp-teal hover:underline focus-visible:ring-2"
                        onClick={() => { setTemplateKey(item.template_key); setPage(0); }}>
                        {labels.get(item.template_key) || item.template_key}
                      </button>
                    </th>
                    <td className="px-3 py-2">{number.format(item.sent)}</td>
                    <td className="px-3 py-2">{number.format(item.tracked)}</td>
                    <td className="px-3 py-2">{number.format(item.opened)}</td>
                    <td className="px-3 py-2">{item.tracked ? percent.format(item.opened / item.tracked) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section aria-labelledby="email-recipients" className="space-y-3">
        <h3 id="email-recipients" className="font-semibold">Histórico por destinatário</h3>
        <div className="grid gap-3 lg:grid-cols-3">
          <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); setSearch(recipient.trim()); setPage(0); }}>
            <label className="min-w-0 flex-1 space-y-1 text-xs">
              <span>E-mail do destinatário</span>
              <input className={fieldClass} type="search" value={recipient} onChange={event => {
                setRecipient(event.target.value);
                if (!event.target.value) { setSearch(""); setPage(0); }
              }} />
            </label>
            <button className={actionClass} type="submit">Buscar</button>
          </form>
          <label className="space-y-1 text-xs">
            <span>Status</span>
            <select className={fieldClass} value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}>
              <option value="all">Todos</option>
              <option value="opened">Abertura detectada</option>
              <option value="unopened">Sem abertura detectada</option>
              <option value="failed">Falha de envio</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span>Template</span>
            <select className={fieldClass} value={templateKey} onChange={event => { setTemplateKey(event.target.value); setPage(0); }}>
              <option value="">Todos</option>
              {comparisons.map(item => (
                <option key={item.template_key} value={item.template_key}>{labels.get(item.template_key) || item.template_key}</option>
              ))}
            </select>
          </label>
        </div>

        {loading || failed || rows.length === 0 ? (
          <p role={failed ? "alert" : "status"} className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
            {loading ? "Carregando histórico…" : failed ? "Não foi possível carregar o histórico. Use Atualizar para tentar novamente." : "Nenhum envio corresponde aos filtros."}
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {rows.map(row => (
              <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 p-3 text-xs">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">{row.subject || labels.get(row.template_key) || row.template_key}</p>
                  <p className="break-all text-muted-foreground">{row.email}</p>
                  <p className="text-muted-foreground">Registro em {date.format(new Date(row.sent_at))}</p>
                  {row.error_message && <p className="break-words text-red-500">{row.error_message}</p>}
                </div>
                <div className="text-muted-foreground">
                  <p className={row.opened_at && sentStatuses.includes(row.status) ? "font-medium text-whatsapp-teal dark:text-whatsapp-green" : "font-medium"}>
                    {openingLabel(row)}
                  </p>
                  {row.opened_at && sentStatuses.includes(row.status) && <p>Primeira detecção em {date.format(new Date(row.opened_at))}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {!loading && !failed && total > pageSize && (
          <nav aria-label="Páginas do histórico de e-mails" className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button className={actionClass} disabled={page === 0} onClick={() => setPage(value => value - 1)}>Anterior</button>
            <span>{number.format(page * pageSize + 1)}–{number.format(Math.min(total, (page + 1) * pageSize))} de {number.format(total)}</span>
            <button className={actionClass} disabled={(page + 1) * pageSize >= total} onClick={() => setPage(value => value + 1)}>Próxima</button>
          </nav>
        )}
      </section>
    </div>
  );
}
