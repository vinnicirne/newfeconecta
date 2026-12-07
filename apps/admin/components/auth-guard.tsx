"use client";

import { createContext, useContext, useEffect, useState, useRef, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase as supabaseClient } from "@/lib/supabase";
import { Loader2 } from "lucide-react";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import type { Session } from "@supabase/supabase-js";
import { clearStoredProfile, getStoredProfile, setStoredProfile } from "@/lib/profile-cache";
import { isAwaitingGuardian, isGoogleRegistrationComplete, readRegistrationProfile, usesGoogleAccount, type RegistrationProfile } from "@/lib/google-registration";
import { VIDEO_LIVE_LAB_PATH } from "@/lib/video-live-lab";

const SessionUserIdContext = createContext<string | null>(null);
export const useSessionUserId = () => useContext(SessionUserIdContext);

const PUBLIC_ROUTES = ["/login", "/register"];
const PUBLIC_INFO_ROUTES = ["/about", "/terms", "/privacy", "/bible", "/bible/search", "/biblia", "/versiculo"];

function isPublicInfoRoute(pathname: string) {
  return PUBLIC_INFO_ROUTES.includes(pathname) || pathname.startsWith("/biblia/");
}

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (process.env.NODE_ENV === "development" && pathname === VIDEO_LIVE_LAB_PATH) return <>{children}</>;
  return <AuthenticatedApp>{children}</AuthenticatedApp>;
}

function AuthenticatedApp({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [googleAccount, setGoogleAccount] = useState(false);
  const [registration, setRegistration] = useState<{ userId: string; profile: RegistrationProfile | null; failed?: boolean } | null>(null);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const googleRegistration = registration?.userId === userId ? registration : null;
  const authorized = Boolean(userId);
  const pathname = usePathname();
  const router = useRouter();
  const { requestPermission, listenToForegroundMessages, listenToInternalNotifications } = usePushNotifications();

  const requestPermissionRef = useRef(requestPermission);
  useEffect(() => { requestPermissionRef.current = requestPermission; }, [requestPermission]);
  useEffect(() => {
    if (!userId) return;
    const stopForeground = listenToForegroundMessages();
    const stopInternal = listenToInternalNotifications(userId);
    return () => { stopForeground(); stopInternal(); };
  }, [userId, listenToForegroundMessages, listenToInternalNotifications]);

  // 2. Ativação de Serviços e Busca do Perfil
  const activateServices = useCallback(async (userId: string, googleAccount: boolean, signal: AbortSignal) => {
    try {
      const { profile, details } = await readRegistrationProfile(supabaseClient, userId, googleAccount, signal);
      if (signal.aborted) return;
      if (googleAccount) {
        const merged = profile ? { ...profile, ...details } : null;
        if (merged && isAwaitingGuardian(merged) && !details) merged.guardian_email = null;
        setRegistration({ userId, profile: merged });
        if (!isGoogleRegistrationComplete(merged) || isAwaitingGuardian(merged)) return;
      }
      if (profile) {
        setStoredProfile(profile);

        // 🔒 LGPD Art. 14 — Bloqueio de menores sem aprovação parental
        // guardian_approved = false significa que o responsável ainda não autorizou
        if (!googleAccount && profile.is_minor === true && profile.guardian_approved === false) {
          const guardianEmail = profile.guardian_email
            ? encodeURIComponent(profile.guardian_email)
            : '';
          router.replace(`/guardian/pending?email=${guardianEmail}`);
          return;
        }
        // Disparo/Garantia de e-mail de boas-vindas em background (idempotente)
        if (profile.email) {
          fetch('/api/emails/welcome', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              user_id: profile.id,
              email: profile.email,
              name: profile.full_name || profile.username || 'Membro'
            })
          }).catch(() => {});
        }
      }

      // Serviços em background
      if (profile) void requestPermissionRef.current(userId).catch(() => {});
      
    } catch (e: any) {
      if (!signal.aborted) {
        if (googleAccount) setRegistration({ userId, profile: null, failed: true });
        console.warn("[AuthGuard] Falha na ativação de serviços:", e.message || e);
      }
    }
  }, [router]);

  useEffect(() => {
    let mounted = true;
    let receivedAuthEvent = false;
    const timeout = setTimeout(() => setLoading(false), 4000);
    const syncSession = (session: Session | null) => {
      if (!mounted) return;
      clearTimeout(timeout);
      const nextUserId = session?.user.id ?? null;
      const cached = getStoredProfile();
      if (cached && cached.id !== nextUserId) clearStoredProfile();
      setUserId(nextUserId);
      setGoogleAccount(usesGoogleAccount(session?.user));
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
      clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      if (googleAccount) setRegistration({ userId, profile: null, failed: true });
    }, 10000);
    void activateServices(userId, googleAccount, controller.signal).finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [userId, googleAccount, profileAttempt, activateServices]);

  const isEntryRoute = PUBLIC_ROUTES.includes(pathname);
  const isPublicContent = pathname.startsWith("/post/") || isPublicInfoRoute(pathname);
  const isGuardianRoute = pathname.startsWith("/guardian/");
  const isPublicRoute = isEntryRoute || isPublicContent || isGuardianRoute;
  const registrationApplies = googleAccount && !isPublicContent && !isGuardianRoute && pathname !== "/complete-profile";
  const registrationError = registrationApplies && googleRegistration?.failed;
  const showLoading = (loading && !isPublicContent) || (registrationApplies && !googleRegistration);
  const registeredProfile = googleRegistration?.profile ?? null;
  const registrationDestination = !registrationApplies || !googleRegistration || registrationError
    ? null
    : !isGoogleRegistrationComplete(registeredProfile)
      ? "/complete-profile"
      : isAwaitingGuardian(registeredProfile)
        ? "/guardian/pending"
        : null;

  useEffect(() => {
    if (showLoading || registrationError) return;

    if (!authorized && !isPublicRoute) {
      router.replace("/login");
      return;
    }
    if (registrationDestination) {
      router.replace(registrationDestination);
      return;
    }

    if (authorized && isEntryRoute) {
      router.replace("/");
    }
  }, [authorized, isEntryRoute, isPublicRoute, showLoading, registrationDestination, registrationError, router]);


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

  const shouldRenderChildren = !showLoading && !registrationError && !registrationDestination
    && !(authorized && isEntryRoute) && (authorized || isPublicRoute);

  return (
    <div className="min-h-screen bg-white dark:bg-black transition-colors duration-300" suppressHydrationWarning>
      {showLoading && (
        <div suppressHydrationWarning className="fixed inset-0 bg-white dark:bg-black flex flex-col items-center justify-center z-[9999] transition-colors duration-300">
          <div className="w-16 h-16 rounded-full bg-whatsapp-teal/10 flex items-center justify-center mb-4 text-whatsapp-teal">
            <Loader2 className="w-8 h-8 animate-spin" aria-hidden="true" />
          </div>
          <span className="text-[10px] font-black text-gray-500 dark:text-gray-400 uppercase tracking-[0.5em] animate-pulse">Sincronizando Fé...</span>
        </div>
      )}
      {registrationError && (
        <div className="min-h-screen grid place-content-center gap-4 p-6 text-center">
          <p role="alert">Não foi possível verificar seu cadastro.</p>
          <button className="font-semibold text-whatsapp-teal" onClick={() => {
            setRegistration(null);
            setProfileAttempt(attempt => attempt + 1);
          }}>Tentar novamente</button>
        </div>
      )}
      {shouldRenderChildren ? (
        <SessionUserIdContext.Provider value={userId}>{children}</SessionUserIdContext.Provider>
      ) : null}
    </div>
  );
}
