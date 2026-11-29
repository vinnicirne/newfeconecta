"use client";

import { createContext, useContext, useState, type FormEvent } from "react";
import { Capacitor } from "@capacitor/core";
import { Flame } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { rememberGoogleDestination, safeAuthDestination, takeGoogleDestination } from "@/lib/auth-destination";
import { supabase } from "@/lib/supabase";

export const AccountAccessContext = createContext<(destination?: string) => void>(() => {});
export const useAccountAccess = () => useContext(AccountAccessContext);

export function AccountAccessDialog({ destination, onClose, restoreFocus }: {
  destination: string | null;
  onClose: () => void;
  restoreFocus: () => void;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState("");
  const [submitting, setSubmitting] = useState<"password" | "google" | null>(null);
  const returnTo = safeAuthDestination(destination);
  const query = new URLSearchParams({ redirect: returnTo }).toString();

  function close() {
    setEmail("");
    setPassword("");
    setProblem("");
    onClose();
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting("password");
    setProblem("");
    takeGoogleDestination();

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error?.code === "invalid_credentials") {
        setProblem("E-mail ou senha incorretos. Confira os dados e tente novamente.");
        return;
      }
      if (error || !data.session) throw error ?? new Error("Sessão indisponível");
      close();
      if (returnTo !== window.location.pathname + window.location.search + window.location.hash) router.replace(returnTo);
    } catch {
      setProblem("Não foi possível entrar agora. Tente novamente.");
    } finally {
      setSubmitting(null);
    }
  }

  async function signInWithGoogle() {
    if (submitting) return;
    setSubmitting("google");
    setProblem("");
    rememberGoogleDestination(returnTo);

    try {
      const redirectTo = Capacitor.isNativePlatform() ? "feconecta://login-callback" : window.location.origin;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) throw error;
    } catch {
      takeGoogleDestination();
      setProblem("Não foi possível abrir o login com Google. Tente novamente.");
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <Dialog open={destination !== null} onOpenChange={open => { if (!open && !submitting) close(); }}>
      <DialogContent
        onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}
        overlayClassName="z-[10000] bg-black/55"
        className="z-[10001] max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md gap-5 overflow-y-auto rounded-3xl border-border bg-background p-6 text-foreground sm:p-8"
      >
        <header className="grid justify-items-center gap-2 text-center">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-2xl bg-whatsapp-teal/15 text-whatsapp-teal dark:text-whatsapp-green">
            <Flame className="size-7" />
          </span>
          <DialogTitle className="mt-1 text-xl text-foreground">Entre para continuar</DialogTitle>
          <DialogDescription>Conecte-se à comunidade FéConecta.</DialogDescription>
        </header>

        <form onSubmit={signIn} className="grid gap-3">
          <label className="grid gap-1.5 text-sm font-medium">
            E-mail
            <input name="email" type="email" autoComplete="username" spellCheck={false} required
              value={email} onChange={event => setEmail(event.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/40 px-3 text-sm focus-visible:ring-2" />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Senha
            <input name="password" type="password" autoComplete="current-password" required
              value={password} onChange={event => setPassword(event.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/40 px-3 text-sm focus-visible:ring-2" />
          </label>
          {problem && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{problem}</p>}
          <button type="submit" disabled={Boolean(submitting)}
            className="h-11 rounded-lg bg-whatsapp-teal text-sm font-semibold text-white hover:bg-whatsapp-tealLight focus-visible:ring-2 disabled:opacity-50">
            {submitting === "password" ? "Entrando…" : "Entrar"}
          </button>
        </form>

        <div className="grid gap-3 border-t border-border pt-4">
          <button type="button" onClick={signInWithGoogle} disabled={Boolean(submitting)}
            className="h-11 rounded-lg border border-border text-sm font-semibold hover:bg-muted focus-visible:ring-2 disabled:opacity-50">
            {submitting === "google" ? "Abrindo Google…" : "Continuar com o Google"}
          </button>
          <Link href={`/register?${query}`} onClick={close}
            className="justify-self-center rounded-lg px-3 py-2 text-center text-sm font-semibold text-whatsapp-teal hover:underline focus-visible:ring-2 dark:text-whatsapp-green">
            Criar conta
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
