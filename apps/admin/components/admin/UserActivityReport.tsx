"use client";

import useSWR from "swr";
import { supabase } from "@/lib/supabase";
import { activityPageLabels, activitySectionLabels, type UserActivityReport, type UserActivitySignal, type UserNavigationSession } from "@/lib/user-activity";

const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" });
const dateTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const number = new Intl.NumberFormat("pt-BR");
const card = "rounded-xl border border-border bg-card p-4";

export function UserActivityOverview({ report, unavailable }: { report?: UserActivityReport; unavailable: boolean }) {
  if (!report) {
    return <p className={card}>{unavailable ? "A telemetria do FéConecta está indisponível." : "Carregando atividade do FéConecta…"}</p>;
  }

  return (
    <section aria-labelledby="user-activity-heading" className="space-y-3">
      <div>
        <h2 id="user-activity-heading" className="text-sm font-semibold">Uso e navegação no FéConecta</h2>
        <p className="mt-1 text-xs text-muted-foreground">Coleta iniciada em {date.format(new Date(report.startedAt))}. Os períodos anteriores a essa data estão fora da medição.</p>
        {unavailable && <p role="status" className="text-xs text-muted-foreground">Não foi possível atualizar os dados.</p>}
      </div>
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          ["Perfis ativos em 7 dias", report.active7d],
          ["Perfis ativos em 30 dias", report.active30d],
          ["Sessões registradas em 30 dias", report.sessions30d],
          ["Novos perfis que voltaram em outro dia", report.returned30d],
        ].map(([label, count]) => (
          <div key={label} className={card}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{number.format(Number(count))}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-2 sm:grid-cols-2">
        <section className={card}>
          <h3 className="text-sm font-semibold">Seções mais usadas em 30 dias</h3>
          {report.sections.length ? (
            <ul className="mt-2 space-y-1 text-xs">
              {report.sections.map(({ section, users }) => (
                <li key={section} className="flex justify-between gap-2">
                  <span>{activitySectionLabels[section]}</span><span className="text-muted-foreground">{number.format(users)} perfis</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-muted-foreground">Ainda sem atividade registrada.</p>}
        </section>
        <section className={card}>
          <h3 className="text-sm font-semibold">Transições mais comuns em 30 dias</h3>
          {report.flows.length ? (
            <ul className="mt-2 space-y-1 text-xs">
              {report.flows.map(({ from, to, transitions }) => (
                <li key={`${from}/${to}`} className="flex justify-between gap-2">
                  <span>{activityPageLabels[from]} → {activityPageLabels[to]}</span>
                  <span className="text-muted-foreground tabular-nums">{number.format(transitions)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-muted-foreground">Ainda sem transições registradas.</p>}
        </section>
      </div>
    </section>
  );
}

async function fetchNavigation([, profileId]: [string, string]) {
  const { data, error } = await supabase.rpc("admin_user_navigation", { p_profile: profileId });
  if (error) throw error;
  return data as UserNavigationSession[];
}

export function UserNavigationDetails({ profileId, signal }: { profileId: string; signal?: UserActivitySignal }) {
  const { data, error, isLoading } = useSWR(["admin-user-navigation", profileId], fetchNavigation, { refreshInterval: 45_000, shouldRetryOnError: false });
  return (
    <section aria-label="Telemetria e navegação" className="space-y-3 rounded-xl border border-border bg-muted/60 p-3 text-xs">
      <h3 className="font-semibold text-whatsapp-teal dark:text-whatsapp-green">Telemetria e navegação</h3>
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-border bg-card p-2">
          <dt className="text-muted-foreground">Página atual</dt>
          <dd className="mt-1 font-semibold">{signal?.recent ? activityPageLabels[signal.page] : "Sem atividade recente"}</dd>
        </div>
        <div className="rounded-lg border border-border bg-card p-2">
          <dt className="text-muted-foreground">Último sinal</dt>
          <dd className="mt-1 font-semibold">{signal ? dateTime.format(new Date(signal.lastSignalAt)) : "Sem registro"}</dd>
        </div>
      </dl>
      <div className="space-y-2">
        <h4 className="font-semibold">Últimas sessões em 30 dias</h4>
        <p className="text-muted-foreground">Um intervalo de 30 minutos sem sinal inicia uma nova sessão.</p>
        {isLoading && <p className="text-muted-foreground">Carregando sessões…</p>}
        {error && <p role="status" className="text-muted-foreground">Não foi possível atualizar as sessões.</p>}
        {data?.length === 0 && <p className="text-muted-foreground">Ainda sem sessões registradas para este perfil.</p>}
        {data?.map(session => (
          <details key={session.id} className="rounded-lg border border-border bg-card p-2">
            <summary className="cursor-pointer font-medium">
              {dateTime.format(new Date(session.startedAt))} · {session.visitCount} {session.visitCount === 1 ? "página" : "páginas"}
            </summary>
            <p className="mt-1 text-muted-foreground">Último sinal em {dateTime.format(new Date(session.lastSignalAt))}</p>
            {session.visitCount > session.visits.length && <p className="mt-1 text-muted-foreground">Mostrando as últimas {session.visits.length} páginas.</p>}
            <ol className="mt-2 space-y-1">
              {session.visits.map(visit => (
                <li key={visit.id} className="flex justify-between gap-2">
                  <span>{activityPageLabels[visit.page]}</span><time dateTime={visit.enteredAt} className="text-muted-foreground">{dateTime.format(new Date(visit.enteredAt))}</time>
                </li>
              ))}
            </ol>
          </details>
        ))}
      </div>
    </section>
  );
}
