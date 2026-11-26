"use client";

import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import NotificationActivity from "@/components/feed/NotificationActivity";
import { supabase } from "@/lib/supabase";
import { usePushNotifications } from "@/hooks/usePushNotifications";

export default function NotificationsPage() {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [registering, setRegistering] = useState(false);
  const { requestPermission } = usePushNotifications();
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  return (
    <main className="mx-auto min-h-screen max-w-2xl border-x border-zinc-100 pb-24 dark:border-white/5">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-white/95 px-4 py-2 backdrop-blur dark:border-white/10 dark:bg-whatsapp-dark/95">
        <Link href="/" aria-label="Voltar ao Feed" className="grid size-11 place-items-center rounded-full hover:bg-zinc-100 dark:hover:bg-white/10">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
        <h1 className="text-xl font-bold">Notificações</h1>
        {userId && <button type="button" disabled={registering}
          className="ml-auto rounded-lg px-2 py-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
          onClick={() => {
            setRegistering(true);
            void requestPermission(userId, true).finally(() => setRegistering(false));
          }}>
          {registering ? 'Ativando…' : 'Ativar push'}
        </button>}
      </header>
      {userId === undefined ? <p role="status" className="p-10 text-center text-sm text-zinc-500">Carregando atividade…</p>
        : userId ? <NotificationActivity userId={userId} />
          : <div className="p-10 text-center text-sm">
            <Link href="/login" className="font-semibold underline">Entre para ver suas notificações</Link>
          </div>}
    </main>
  );
}
