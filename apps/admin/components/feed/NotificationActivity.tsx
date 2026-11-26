"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, ChevronRight, CirclePlay, Heart, MessageCircle, Mic, Repeat, Trash2, UserPlus } from "lucide-react";
import { formatDistanceToNow, isToday, subDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useNotifications, withActivitySender } from "@/hooks/useNotifications";
import { activityLink, describeActivity } from "@/lib/notification-activity";
import { SITE_URL } from "@/lib/seo";
import { cn } from "@/lib/utils";

const icons = {
  like: Heart, comment: MessageCircle, message: MessageCircle, follow: UserPlus,
  repost: Repeat, new_room: Mic, room_invite: Mic, story_reaction: CirclePlay,
};

export default function NotificationActivity({ userId, compact = false, onOpen }: {
  userId: string | null;
  compact?: boolean;
  onOpen?: () => void;
}) {
  const [limit, setLimit] = useState(compact ? 30 : 50);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const { notifications, isLoading, isValidating, error, refresh, markAsRead, markAllAsRead, deleteNotification, clearHistory } =
    useNotifications(userId, limit, onlyUnread);
  const unread = notifications.filter(item => !item.is_read);
  const items = notifications;
  const weekAgo = subDays(new Date(), 7);
  const sections = [
    { title: 'Hoje', items: items.filter(item => isToday(new Date(item.created_at))) },
    { title: 'Últimos sete dias', items: items.filter(item => !isToday(new Date(item.created_at)) && new Date(item.created_at) >= weekAgo) },
    { title: 'Anteriores', items: items.filter(item => !(new Date(item.created_at) >= weekAgo)) },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-4 py-3 dark:border-white/10">
        <div className="flex gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-white/10" aria-label="Filtrar atividade">
          {[false, true].map(filter => (
            <button key={String(filter)} type="button" aria-pressed={onlyUnread === filter}
              onClick={() => { setOnlyUnread(filter); setLimit(compact ? 30 : 50); }}
              className={cn("min-h-9 rounded-lg px-3 text-xs font-semibold", onlyUnread === filter && "bg-white shadow-sm dark:bg-zinc-800")}>
              {filter ? 'Não lidas' : 'Todas'}
            </button>
          ))}
        </div>
        {unread.length > 0 && (
          <button type="button" onClick={() => void markAllAsRead()}
            className="ml-auto rounded-lg px-2 py-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300">
            Marcar todas como lidas
          </button>
        )}
      </div>
      {isLoading ? <p role="status" className="p-10 text-center text-sm text-zinc-500">Carregando atividade…</p> : error && !notifications.length ? (
        <div role="alert" className="space-y-3 p-10 text-center text-sm">
          <p>Não foi possível carregar as notificações.</p>
          <button type="button" className="font-semibold underline" onClick={() => void refresh()}>Tentar novamente</button>
        </div>
      ) : !items.length && (
        <div className="grid justify-items-center gap-3 px-5 py-14 text-center">
          <Bell className="size-8 text-zinc-400" aria-hidden="true" />
          <p className="text-sm font-semibold">{onlyUnread ? 'Você está em dia.' : 'Nenhuma atividade por enquanto.'}</p>
          {!onlyUnread && <p className="text-sm text-zinc-500">Curtidas, respostas, novos seguidores e convites aparecem aqui.</p>}
        </div>
      )}

      {sections.filter(section => section.items.length).map(section => (
        <section key={section.title} className="border-b border-zinc-100 pb-2 dark:border-white/5">
          <h2 className="px-4 pb-1 pt-4 text-sm font-bold">{section.title}</h2>
          <ul>
            {section.items.map(item => {
              const activity = withActivitySender(item);
              const { title, excerpt } = describeActivity(activity);
              const href = activityLink(activity, SITE_URL) || `/notifications/open/${item.id}`;
              const Icon = item.story_id ? CirclePlay : Object.hasOwn(icons, item.type || '') ? icons[item.type as keyof typeof icons] : Bell;
              const date = new Date(item.created_at);
              const open = () => {
                if (!item.is_read) void markAsRead(item.id);
                onOpen?.();
              };
              const body = (
                <>
                  <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-zinc-100 dark:bg-white/10">
                    {item.sender?.avatar_url ? (
                      <img src={item.sender.avatar_url} alt="" className="size-full rounded-full object-cover" loading="lazy" />
                    ) : <Icon className="size-5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />}
                    {item.sender?.avatar_url && <span className="absolute -bottom-1 -right-1 rounded-full bg-emerald-700 p-1 text-white">
                      <Icon className="size-3" aria-hidden="true" />
                    </span>}
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className={cn("block break-words text-sm leading-snug", !item.is_read && "font-semibold")}>{title}</span>
                    {excerpt && <span className="line-clamp-2 break-words text-xs text-zinc-600 dark:text-zinc-400">{excerpt}</span>}
                    {Number.isFinite(date.getTime()) && <time dateTime={item.created_at} className="block text-xs text-zinc-500 dark:text-zinc-400">
                      {formatDistanceToNow(date, { addSuffix: true, locale: ptBR })}
                    </time>}
                  </span>
                  {!item.is_read && <span className="size-2 shrink-0 rounded-full bg-emerald-600"><span className="sr-only">Não lida</span></span>}
                  <ChevronRight className="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
                </>
              );
              const row = "flex min-h-16 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600 dark:hover:bg-white/10";
              return (
                <li key={item.id} className={cn("mx-2 flex items-center rounded-xl", !item.is_read && "bg-emerald-50/80 dark:bg-emerald-500/10")}>
                  <Link href={href} prefetch={false} onClick={open} className={row}>{body}</Link>
                  {!compact && (
                    <button type="button" title="Excluir notificação" aria-label={`Excluir notificação: ${title}`}
                      onClick={() => void deleteNotification(item.id)}
                      className="mr-1 grid size-10 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950">
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!compact && notifications.length >= limit && (
        <button type="button" disabled={isValidating} onClick={() => setLimit(size => size + 50)}
          className="mx-auto my-4 block rounded-xl border px-4 py-2 text-sm font-semibold">
          {isValidating ? 'Carregando…' : 'Carregar mais'}
        </button>
      )}
      {!compact && !onlyUnread && items.length > 0 && (
        <button type="button" className="mx-auto my-5 block rounded-lg px-3 py-2 text-xs text-zinc-500 hover:text-red-600"
          onClick={() => { if (window.confirm('Excluir todas as notificações do histórico?')) void clearHistory(); }}>
          Limpar histórico
        </button>
      )}
    </>
  );
}
