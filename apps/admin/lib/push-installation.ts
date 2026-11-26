import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { activityUuid } from './notification-activity';
import { supabase } from './supabase';

const key = 'fc_push_installation_v1';
let installationId: string | undefined;
let generation = 0;
let signingOut = false;

export function getPushInstallationId(create = true) {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored && activityUuid.test(stored)) return stored;
    if (!create) return installationId;
    installationId ||= crypto.randomUUID();
    window.localStorage.setItem(key, installationId);
  } catch {
    if (create) installationId ||= crypto.randomUUID();
  }
  return installationId;
}

export function pushRegistrationGeneration() {
  return generation;
}

export function canRegisterPush(expected: number) {
  return !signingOut && generation === expected;
}

async function disconnectProvider() {
  if (Capacitor.getPlatform() === 'android') {
    await PushNotifications.unregister();
  } else if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.getRegistration('/firebase-cloud-messaging-push-scope');
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
  }
}

export async function signOutCurrentInstallation() {
  if (signingOut) return;
  signingOut = true;
  generation++;
  try {
    const id = getPushInstallationId(false);
    let disconnected = false;
    if (id) {
      try {
        const { data, error } = await supabase.rpc('unregister_push_installation', { p_installation_id: id })
          .abortSignal(AbortSignal.timeout(5_000));
        disconnected = !error && data === true;
      } catch {
        // Revoking the session also detaches installations bound to it.
      }
    }
    if (!disconnected) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const deadline = new Promise<void>((resolve) => { timer = setTimeout(resolve, 3_000); });
        await Promise.race([disconnectProvider(), deadline]);
      } catch {
        // Continue signing out even if the push provider is unreachable.
      } finally {
        clearTimeout(timer);
      }
    }
    return await supabase.auth.signOut({ scope: 'local' });
  } finally {
    signingOut = false;
  }
}
