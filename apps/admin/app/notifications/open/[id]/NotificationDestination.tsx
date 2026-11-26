"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { activityLink, activityUuid, describeActivity } from "@/lib/notification-activity";
import { SITE_URL } from "@/lib/seo";
import { markNotificationRead, readNotification, withActivitySender } from "@/hooks/useNotifications";

export default function NotificationDestination({ id }: { id: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [excerpt, setExcerpt] = useState("");

  useEffect(() => {
    let active = true;
    async function open() {
      if (!activityUuid.test(id)) { setMessage("Notificação indisponível."); return; }
      const { data: { session } } = await supabase.auth.getSession();
      if (!active) return;
      const user = session?.user;
      if (!user) { setMessage("Entre na sua conta para abrir a notificação."); return; }
      const item = await readNotification(id, user.id);
      if (!active) return;
      if (!item) { setMessage("Esta notificação não está mais disponível."); return; }
      if (!item.is_read) void markNotificationRead(id, user.id).catch(() => toast.error("Não foi possível marcar a atividade como lida."));
      const activity = withActivitySender(item);
      const href = activityLink(activity, SITE_URL);
      if (href && href !== '/notifications' && !href.startsWith('/notifications/open/')) {
        router.replace(href);
      } else {
        const summary = describeActivity(activity);
        setMessage(summary.title);
        setExcerpt(summary.excerpt);
      }
    }
    void open().catch(() => { if (active) setMessage("Não foi possível abrir a notificação."); });
    return () => { active = false; };
  }, [id, router]);

  return (
    <main className="mx-auto grid min-h-[65dvh] max-w-md content-center justify-items-center gap-4 px-6 text-center">
      {message ? (
        <>
          <h1 className="text-lg font-semibold">{message}</h1>
          {excerpt && <p className="text-sm text-zinc-500">{excerpt}</p>}
        </>
      ) : <p role="status">Abrindo atividade…</p>}
      <Link href="/notifications" className="rounded-xl border px-4 py-2 text-sm font-semibold">Ver notificações</Link>
    </main>
  );
}
