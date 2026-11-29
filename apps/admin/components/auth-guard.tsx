"use client";

import { createContext, useContext, useEffect, useState, useRef, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase as supabaseClient } from "@/lib/supabase";
import { toast } from "sonner";
import type { Session } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { clearStoredProfile, getStoredProfile, setStoredProfile } from "@/lib/profile-cache";

const SessionUserContext = createContext<string | null>(null);
export const useSessionUserId = () => useContext(SessionUserContext);

const ENTRY_ROUTES = ["/login", "/register"];
const PUBLIC_INFO_ROUTES = ["/terms", "/privacy", "/cookies"];
const hasCompleteProfile = (profile: { username?: string | null; full_name?: string | null; accepted_terms?: boolean | null } | null | undefined) =>
  Boolean(profile?.username || (profile?.full_name && profile.accepted_terms));

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [isSyncingProfile, setIsSyncingProfile] = useState(true);
  const [isProfileComplete, setIsProfileComplete] = useState(false);
  const authorized = Boolean(userId);
  const activeUser = useRef<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const { requestPermission, listenToForegroundMessages, listenToInternalNotifications } = usePushNotifications();

  // 1. Reatividade: ouve alterações de perfil sem conflitos
  useEffect(() => {
    const handleHydrated = (e: any) => {
      const p = e.detail;
      if (p?.id === activeUser.current) {
        setIsProfileComplete(hasCompleteProfile(p));
        setIsSyncingProfile(false);
      }
    };
    window.addEventListener('profile-hydrated', handleHydrated);
    return () => window.removeEventListener('profile-hydrated', handleHydrated);
  }, []);

  const requestPermissionRef = useRef(requestPermission);
  const listenForegroundRef = useRef(listenToForegroundMessages);
  const listenInternalRef = useRef(listenToInternalNotifications);
  useEffect(() => { requestPermissionRef.current = requestPermission; }, [requestPermission]);
  useEffect(() => { listenForegroundRef.current = listenToForegroundMessages; }, [listenToForegroundMessages]);
  useEffect(() => { listenInternalRef.current = listenToInternalNotifications; }, [listenToInternalNotifications]);

  // 2. Ativação de Serviços e Busca do Perfil
  const activateServices = useCallback(async (userId: string) => {
    try {
      const { data: profile, error: profileError } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .abortSignal(AbortSignal.timeout(8000))
        .single();

      if (activeUser.current !== userId) return;

      if (profile) {
        setStoredProfile(profile);
        setIsProfileComplete(hasCompleteProfile(profile));

        // 🔒 LGPD Art. 14 — Bloqueio de menores sem aprovação parental
        // guardian_approved = false significa que o responsável ainda não autorizou
        if (profile.is_minor === true && profile.guardian_approved === false) {
          const guardianEmail = profile.guardian_email
            ? encodeURIComponent(profile.guardian_email)
            : '';
          router.replace(`/guardian/pending?email=${guardianEmail}`);
          return;
        }
        // Disparo/Garantia de e-mail de boas-vindas em background (idempotente)
        if (profile.email) {
          void supabaseClient.auth.getSession().then(({ data: { session } }) => {
            if (!session?.access_token || session.user.id !== userId) return;
            return fetch('/api/emails/welcome', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
              body: JSON.stringify({
                user_id: profile.id,
                email: profile.email,
                name: profile.full_name || profile.username || 'Membro'
              })
            });
          }).catch(() => {});
        }
      } else if (profileError) {
        console.warn("[AuthGuard] Erro ao carregar perfil:", profileError.message);
        const cached = getStoredProfile();
        setIsProfileComplete(cached?.id === userId && hasCompleteProfile(cached));
      }

      // Serviços em background
      void requestPermissionRef.current(userId).catch(() => {});
      listenForegroundRef.current();
      listenInternalRef.current(userId);
      
    } catch (e: any) {
      console.warn("[AuthGuard] Falha na ativação de serviços:", e.message || e);
    } finally {
      if (activeUser.current === userId) setIsSyncingProfile(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 4000);
    let mounted = true;
    let receivedAuthEvent = false;
    const syncSession = (session: Session | null) => {
      clearTimeout(timer);
      const nextUserId = session?.user.id ?? null;
      if (activeUser.current !== nextUserId) {
        activeUser.current = nextUserId;
        setIsSyncingProfile(Boolean(nextUserId));
        setIsProfileComplete(false);
        setUserId(nextUserId);
      }
      const cached = getStoredProfile();
      if (cached && cached.id !== nextUserId) clearStoredProfile();
      setLoading(false);
    };
    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((_event, session) => {
      receivedAuthEvent = true;
      syncSession(session);
    });
    void supabaseClient.auth.getSession().then(({ data, error }) => {
      if (mounted && !receivedAuthEvent && !error) syncSession(data.session);
    }).catch(() => {});
    return () => {
      mounted = false;
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    if (![url.searchParams, hash].some(params => params.has("error_description") || params.has("error_code"))) return;
    toast.error("Não foi possível concluir o acesso. Volte para Entrar e tente novamente.");
    for (const params of [url.searchParams, hash]) {
      params.delete("error");
      params.delete("error_code");
      params.delete("error_description");
    }
    url.hash = hash.toString();
    window.history.replaceState(window.history.state, "", url.href);
  }, []);

  useEffect(() => {
    if (userId) void activateServices(userId);
  }, [userId, activateServices]);

  // 4. Sentinela de Rota
  useEffect(() => {
    if (loading) return;

    const isPostRoute = pathname.startsWith("/post/");
    const isHomeRoute = pathname === "/";
    const isGuardianRoute = pathname.startsWith("/guardian/");
    const isEntryRoute = ENTRY_ROUTES.includes(pathname);
    const isPublic = isEntryRoute || isPostRoute || isGuardianRoute || isHomeRoute || PUBLIC_INFO_ROUTES.includes(pathname);

    if (!authorized && !isPublic) {
      router.replace("/login");
      return;
    }

    if (pathname === "/register") return;

    const isCompleteProfileRoute = pathname === '/complete-profile';
    if (authorized && !isSyncingProfile && !isProfileComplete && !isCompleteProfileRoute && !isGuardianRoute && !isPostRoute) {
      router.replace('/complete-profile');
      return;
    }

    if (authorized && isCompleteProfileRoute && !isSyncingProfile && isProfileComplete) {
      router.replace('/');
      return;
    }
    
    if (authorized && isEntryRoute) {
      router.replace("/");
    }
  }, [pathname, authorized, loading, isProfileComplete, isSyncingProfile, router]);


  // 5. Batimento Cardíaco (Presença Real)
  useEffect(() => {
    if (!authorized || !userId) return;

    const updatePresence = async () => {
      if (typeof window !== 'undefined' && !window.navigator.onLine) return;
      try {
        await supabaseClient
          .from('profiles')
          .update({ last_seen: new Date().toISOString() })
          .eq('id', userId);
      } catch (_) {}
    };

    updatePresence();
    const interval = setInterval(updatePresence, 1000 * 60 * 4);
    
    return () => clearInterval(interval);
  }, [authorized, userId]);

  // 6. Capacitor Hardware Back Button Interceptor
  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    let listener: any = null;
    
    const initBackButton = async () => {
      try {
        const { App } = await import('@capacitor/app');
        listener = await App.addListener('backButton', () => {
          router.back();
        });
      } catch (_) {}
    };
    
    initBackButton();
    
    return () => {
      if (listener && typeof listener.remove === 'function') {
        listener.remove().catch(() => {});
      }
    };
  }, [router]);

  const isPostRoute = pathname.startsWith("/post/");
  const isHomeRoute = pathname === "/";
  const isGuardianRoute = pathname.startsWith("/guardian/");
  const isEntryRoute = ENTRY_ROUTES.includes(pathname);
  const isPublicRoute = isEntryRoute || isPostRoute || isGuardianRoute || isHomeRoute || PUBLIC_INFO_ROUTES.includes(pathname);

  let shouldRenderChildren = true;
  if (loading && !isPublicRoute) shouldRenderChildren = false;
  else if (authorized && pathname === "/login") shouldRenderChildren = false;
  else if (!authorized && !isPublicRoute) shouldRenderChildren = false;

  return (
    <SessionUserContext.Provider value={userId}>
    <div className="min-h-screen bg-white dark:bg-black transition-colors duration-300" suppressHydrationWarning>
      {loading && !isPublicRoute && (
        <div suppressHydrationWarning className="fixed inset-0 bg-white dark:bg-black flex flex-col items-center justify-center z-[9999] transition-colors duration-300">
          <div className="w-16 h-16 rounded-full bg-whatsapp-teal/10 flex items-center justify-center mb-4 text-whatsapp-teal">
            <Loader2 className="w-8 h-8 animate-spin" aria-hidden="true" />
          </div>
          <span className="text-[10px] font-black text-gray-500 dark:text-gray-400 uppercase tracking-[0.5em] animate-pulse">Sincronizando Fé...</span>
        </div>
      )}
      {shouldRenderChildren ? children : null}
    </div>
    </SessionUserContext.Provider>
  );
}
