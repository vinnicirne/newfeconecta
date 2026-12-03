import { useCallback, useRef } from "react";
import { getToken, onMessage } from "firebase/messaging";
import { messaging } from "@/lib/firebase";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";

function roomInvitePath(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const path = new URL(value, window.location.origin).pathname;
    return /^\/room\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i.test(path)
      ? path.replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

export const usePushNotifications = () => {
  const router = useRouter();
  const displayedRoomInvites = useRef(new Set<string>());

  const showRoomInvite = useCallback((target: unknown, description?: string) => {
    const path = roomInvitePath(target);
    if (!path || displayedRoomInvites.current.has(path)) return;
    const invites = displayedRoomInvites.current;
    if (invites.size >= 50) {
      const oldest = invites.values().next().value;
      if (oldest) invites.delete(oldest);
    }
    invites.add(path);
    toast("Convite para a Sala de Guerra", {
      description,
      action: { label: "Abrir sala", onClick: () => router.push(path) },
    });
  }, [router]);

  const requestPermission = useCallback(async (userId: string, showToast = false) => {
    if (typeof window === 'undefined') return;

    // --- LÓGICA NATIVA (CAPACITOR) ---
    if (Capacitor.isNativePlatform()) {
      try {
        let permStatus = await PushNotifications.checkPermissions();

        if (permStatus.receive === 'prompt') {
          permStatus = await PushNotifications.requestPermissions();
        }

        if (permStatus.receive !== 'granted') {
          console.warn("Permissão de Push negada no Mobile");
          return;
        }

        if (Capacitor.getPlatform() === "android") {
          await PushNotifications.createChannel({ id: "default", name: "Notificações do FéConecta", importance: 4 })
            .catch(error => console.warn("Não foi possível criar o canal de notificações:", error));
        }

        // Listener para capturar o token nativo do Firebase
        const registration = await PushNotifications.addListener('registration', async (token) => {
          await Promise.all([registration.remove(), registrationError.remove()]);
          const fcmToken = token.value;
          if (fcmToken) {
            const { error } = await supabase
              .from('profiles')
              .update({
                fcm_token: fcmToken,
                push_notifications_enabled: true
              })
              .eq('id', userId);

            if (!error && showToast) {
              toast.success("Notificações integradas ao dispositivo! 📲");
            }
          }
        });

        const registrationError = await PushNotifications.addListener('registrationError', async (err) => {
          await Promise.all([registration.remove(), registrationError.remove()]);
          console.error("Erro no registro nativo de Push:", err);
        });
        await PushNotifications.register().catch(async error => {
          await Promise.all([registration.remove(), registrationError.remove()]);
          throw error;
        });

      } catch (err) {
        console.error("Falha no Push Nativo (não crítico):", err);
        // Não lança erro para não quebrar a app
      }
      return;
    }

    // --- LÓGICA WEB (BROWSER NATIVO + FIREBASE OPCIONAL) ---

    // 1. Verificar suporte básico de notificações
    if (!('Notification' in window)) {
      console.warn("FéConecta: API de Notificações não suportada neste navegador.");
      return;
    }

    try {
      // 2. Pedir permissão nativa do browser SEMPRE (independente do Firebase)
      const permission = await Notification.requestPermission();
      
      if (permission !== 'granted') {
        console.warn("FéConecta: Permissão de notificações negada pelo usuário.");
        return;
      }

      // 3. Tentar registrar no Firebase (opcional — falha silenciosa se indisponível)
      if (messaging && 'serviceWorker' in navigator && window.indexedDB) {
        try {
          const vapidKey = (process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || "").trim();

          const token = await getToken(messaging, { vapidKey });
          if (token) {
            const { error } = await supabase
              .from('profiles')
              .update({
                fcm_token: token,
                push_notifications_enabled: true
              })
              .eq('id', userId);

            if (!error && showToast) {
              toast.success("Notificações Push configuradas! 🔔");
            }
            return token;
          }
        } catch (error) {
          if (!(error instanceof Error && (error.name === 'AbortError' || error.message.includes('lock')))) {
            console.warn("FéConecta: Firebase Push não disponível:", error);
          }
        }
      }

      // 4. Mesmo sem Firebase, salvar que o usuário concedeu permissão
      if (userId) {
        supabase
          .from('profiles')
          .update({ push_notifications_enabled: true })
          .eq('id', userId)
          .then(() => {}); // silencioso — sem bloquear

        if (showToast) {
          toast.success("Notificações ativadas! 🔔");
        }
      }

    } catch (err: any) {
      console.error("Erro ao solicitar permissão de notificação:", err);
    }
  }, []);


  const listenToForegroundMessages = useCallback(() => {
    // Escuta Nativa
    if (Capacitor.isNativePlatform()) {
      PushNotifications.addListener('pushNotificationReceived', (notification) => {
        if (notification.data?.type === 'room_invite') {
          showRoomInvite(notification.data.link || notification.data.url, notification.body || notification.data.body);
        }
      });

      // ✅ Handler de TOQUE na notificação (background / app fechado)
      PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        const data = action.notification?.data;
        console.log("🔔 Notificação tocada:", data);

        const url = data?.url || data?.link;
        if (url) {
          try {
            // Remove a origem para obter só o pathname
            const path = url.startsWith('http') ? new URL(url).pathname + new URL(url).search : url;
            router.push(path);
          } catch {
            router.push(url);
          }
        }
      });
      return;
    }

    // Escuta Web
    if (!messaging) return;
    onMessage(messaging, (payload) => {
      if (payload.data?.type === 'room_invite') {
        showRoomInvite(payload.data.link || payload.data.url, payload.notification?.body || payload.data.body);
      }
    });

    // ✅ Handler de TOQUE para notificações Web (via service worker postMessage)
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'PUSH_CLICK') {
          const url = event.data?.url || event.data?.link;
          if (url) {
            try {
              const path = url.startsWith('http') ? new URL(url).pathname + new URL(url).search : url;
              router.push(path);
            } catch {
              router.push(url);
            }
          }
        }
      });
    }
  }, [router, showRoomInvite]);

  const listenToInternalNotifications = useCallback(async (userId: string) => {
    const channelName = `internal-notifications-${userId}`;
    
    // Remove canal existente para evitar erro "after subscribe" em re-renderizações
    const existingChannel = supabase.getChannels().find((ch: any) => ch.topic === `realtime:${channelName}` || ch.topic === channelName);
    if (existingChannel) {
      await supabase.removeChannel(existingChannel);
    }

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`
        },
        async (payload) => {
          if (payload.new.type === 'room_invite') {
            const meta = payload.new.metadata;
            const path = roomInvitePath(payload.new.link) ?? roomInvitePath(meta?.link)
              ?? (meta?.room_id ? `/room/${meta.room_id}` : null);
            showRoomInvite(path, payload.new.content);
            return;
          }
          console.log("🔔 Notificação interna recebida:", payload);
          
          const { data: sender } = await supabase
            .from('profiles')
            .select('full_name, avatar_url')
            .eq('id', payload.new.sender_id)
            .single();

          const titleMap: Record<string, string> = {
            'like': 'Curtiu seu post',
            'comment': 'Comentou no seu post',
            'follow': 'Começou a te seguir',
            'mention': 'Mencionou você',
            'repost': 'Republicou seu post',
            'new_room': 'Abriu uma nova Sala de Guerra 🙏',
            'new_post': 'Fez uma nova publicação',
            'story_reaction': 'Reagiu ao seu Status',
            'message': 'Enviou uma mensagem',
            'broadcast': 'Aviso Oficial',
            'verse_day': 'Palavra de Hoje 📖',
            'church_join_request': 'Solicitou entrada na igreja',
            'church_approved': 'Aprovou sua entrada na igreja ✅',
            'church_rejected': 'Sua solicitação foi recusada',
            'church_group_request': 'Solicitou entrada no grupo',
          };

          const isGlobal = ['broadcast', 'verse_day'].includes(payload.new.type);
          const title = isGlobal 
            ? (payload.new.title || titleMap[payload.new.type]) 
            : (sender?.full_name || "Alguém");
            
          const actionText = isGlobal ? "" : (titleMap[payload.new.type] || "enviou uma notificação");
          
          toast(isGlobal ? title : `${title} ${actionText}`, {
            description: payload.new.content || "",
            action: {
              label: "Ver",
              onClick: () => {
                const meta = payload.new.metadata;
                const churchSlug = meta?.church_slug;

                if (payload.new.type === 'message') {
                   router.push(`/messages?userId=${payload.new.sender_id}`);
                } else if (payload.new.type === 'church_join_request' && churchSlug) {
                   router.push(`/igreja/${churchSlug}/admin/membros`);
                } else if (payload.new.type === 'church_approved' && churchSlug) {
                   router.push(`/igreja/${churchSlug}`);
                } else if (payload.new.type === 'church_rejected') {
                   router.push(`/igreja`);
                } else if (payload.new.type === 'church_group_request' && churchSlug) {
                   const groupId = meta?.group_id || '';
                   router.push(`/igreja/${churchSlug}/celula/${groupId}`);
                } else if (payload.new.link) {
                   router.push(payload.new.link);
                } else if (payload.new.post_id) {
                   router.push(`/feed?post=${payload.new.post_id}`);
                } else if (payload.new.type === 'follow') {
                   router.push(`/profile/${sender?.full_name}`);
                }
              }
            },
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [router, showRoomInvite]);

  return { requestPermission, listenToForegroundMessages, listenToInternalNotifications };
};
