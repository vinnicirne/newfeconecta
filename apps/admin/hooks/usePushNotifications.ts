import { useCallback } from "react";
import { getToken, onMessage } from "firebase/messaging";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { messagingReady } from "@/lib/firebase";
import { supabase } from "@/lib/supabase";
import { SITE_URL } from "@/lib/seo";
import { activityLink, activityUuid, describeActivity, type Activity } from "@/lib/notification-activity";
import { markNotificationRead, readNotification, withActivitySender } from "./useNotifications";
import { canRegisterPush, getPushInstallationId, pushRegistrationGeneration } from "@/lib/push-installation";

const pendingRegistration = new Map<string, Promise<void>>();
const shown = new Map<string, number>();

function showActivity(id: string | undefined, title: string, body: string, open: () => void) {
  const now = Date.now();
  shown.forEach((time, key) => { if (now - time > 60_000) shown.delete(key); });
  if (id && shown.has(id)) return;
  if (id) shown.set(id, now);
  toast(title, { id, description: body || undefined, action: { label: 'Ver', onClick: open } });
}

async function saveToken(userId: string, token: string, platform: 'web' | 'android', enable: boolean, generation: number) {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user.id !== userId || !canRegisterPush(generation)) return false;
  const { data, error } = await supabase.rpc('register_push_installation', {
    p_installation_id: getPushInstallationId(),
    p_token: token,
    p_platform: platform,
    p_enable: enable,
  });
  if (error) throw error;
  return data === true;
}

async function waitForWorker(registration: ServiceWorkerRegistration) {
  const worker = registration.installing || registration.waiting;
  if (registration.active || !worker) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('Service worker activation timed out')), 10_000);
    function finish(error?: Error) {
      clearTimeout(timer);
      worker?.removeEventListener('statechange', onChange);
      if (error) reject(error);
      else resolve();
    }
    function onChange() {
      if (worker?.state === 'activated') finish();
      if (worker?.state === 'redundant') finish(new Error('Service worker activation failed'));
    }
    worker.addEventListener('statechange', onChange);
    onChange();
  });
}

async function registerPush(userId: string, prompt: boolean, generation: number) {
  if (Capacitor.isNativePlatform()) {
    if (Capacitor.getPlatform() !== 'android') return false;
    let permission = await PushNotifications.checkPermissions();
    if (permission.receive === 'prompt' && prompt) permission = await PushNotifications.requestPermissions();
    if (permission.receive !== 'granted' || !canRegisterPush(generation)) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let resolveToken: (token: string) => void = () => {};
    let rejectToken: (error: Error) => void = () => {};
    const pendingToken = new Promise<string>((resolve, reject) => {
      resolveToken = resolve;
      rejectToken = reject;
    });
    // Register the listeners first, including for platforms that immediately return a cached token.
    const [registration, failure] = await Promise.all([
      PushNotifications.addListener('registration', token => resolveToken(token.value)),
      PushNotifications.addListener('registrationError', () => rejectToken(new Error('Falha no registro do dispositivo'))),
    ]);
    try {
      timer = setTimeout(() => rejectToken(new Error('Registro do dispositivo expirou')), 15_000);
      const [, token] = await Promise.all([PushNotifications.register(), pendingToken]);
      return token ? await saveToken(userId, token, 'android', prompt, generation) : false;
    } finally {
      clearTimeout(timer);
      await Promise.allSettled([registration.remove(), failure.remove()]);
    }
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return false;
  const permission = Notification.permission === 'default' && prompt
    ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted' || !canRegisterPush(generation)) return false;
  const messaging = await messagingReady;
  if (!messaging) return false;
  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
    scope: '/firebase-cloud-messaging-push-scope',
  });
  // navigator.serviceWorker.ready refers to the current page's scope, not the Firebase scope.
  await waitForWorker(registration);
  const token = await getToken(messaging, {
    vapidKey: (process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || '').trim(),
    serviceWorkerRegistration: registration,
  });
  return token ? await saveToken(userId, token, 'web', prompt, generation) : false;
}

interface PushData extends Activity {
  notification_id?: string;
  body?: string;
}

export function usePushNotifications() {
  const router = useRouter();

  const requestPermission = useCallback(async (userId: string, showToast = false) => {
    const generation = pushRegistrationGeneration();
    if (typeof window === 'undefined' || !canRegisterPush(generation)) return;
    const key = `${generation}:${userId}:${showToast}`;
    const existing = pendingRegistration.get(key);
    if (existing) return existing;
    const registration = registerPush(userId, showToast, generation).then(registered => {
      if (showToast && canRegisterPush(generation)) {
        if (registered) toast.success('Notificações ativadas neste dispositivo.');
        else toast.error('Permita notificações nas configurações do dispositivo para ativar o push.');
      }
    }).catch(() => {
      if (showToast && canRegisterPush(generation)) toast.error('Não foi possível ativar as notificações neste dispositivo.');
    }).finally(() => pendingRegistration.delete(key));
    pendingRegistration.set(key, registration);
    return registration;
  }, []);

  const listenToForegroundMessages = useCallback(() => {
    const open = (data: PushData) => {
      const id = data.notification_id;
      const href = id && activityUuid.test(id) ? `/notifications/open/${id}` : activityLink(data, SITE_URL);
      router.push(href || '/notifications');
    };
    const display = (data: PushData) => showActivity(
      data.notification_id, data.title || 'FéConecta', data.body || '', () => open(data),
    );

    if (Capacitor.isNativePlatform()) {
      const handles = [
        PushNotifications.addListener('pushNotificationReceived', notification =>
          display({ ...notification.data, title: notification.title, body: notification.body })),
        PushNotifications.addListener('pushNotificationActionPerformed', event => open(event.notification.data || {})),
      ];
      return () => { void Promise.allSettled(handles.map(async handle => (await handle).remove())); };
    }
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void messagingReady.then(messaging => {
      if (!active || !messaging) return;
      unsubscribe = onMessage(messaging, payload => display({
        ...payload.data, title: payload.notification?.title || payload.data?.title,
        body: payload.notification?.body || payload.data?.body,
      }));
    });
    return () => { active = false; unsubscribe?.(); };
  }, [router]);

  const listenToInternalNotifications = useCallback((userId: string) => {
    let active = true;
    const channel = supabase.channel(`internal-notifications-${userId}`).on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}`,
    }, ({ new: row }) => {
      if (row.sender_id === userId || typeof row.id !== 'string') return;
      void readNotification(row.id, userId).then((item) => {
        if (!active || !item || item.is_read) return;
        const activity = withActivitySender(item);
        const { title, excerpt } = describeActivity(activity);
        showActivity(item.id, title, excerpt, () => {
          void markNotificationRead(item.id, userId).catch(() => {});
          router.push(activityLink(activity, SITE_URL) || '/notifications');
        });
      }).catch(() => {});
    }).subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [router]);

  return { requestPermission, listenToForegroundMessages, listenToInternalNotifications };
}
