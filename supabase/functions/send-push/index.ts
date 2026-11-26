import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { JWT } from "npm:google-auth-library@8.7.0";
import { activityUuid, describeActivity, pushPreferences } from "../_shared/notification-activity.ts";

const databaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const site = Deno.env.get("PUBLIC_SITE_URL") || "https://newfeconecta.vercel.app";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json" },
});

const datingPreferences: Record<string, string> = {
  dating_match: "notify_new_matches",
  dating_message: "notify_new_messages",
  dating_view: "notify_profile_views",
};

serve(async (request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const payload = await request.json().catch(() => null);
  const id = payload?.record?.id;
  if (typeof id !== "string" || !activityUuid.test(id)) return json({ error: "Invalid notification" }, 400);
  try {
    const supabase = createClient(databaseUrl, serviceKey);
    if (!serviceKey || request.headers.get("Authorization") !== `Bearer ${serviceKey}`) {
      const candidate = request.headers.get("x-feconecta-push-token");
      if (!candidate || candidate.length !== 64) return json({ error: "Unauthorized" }, 401);
      const { data: valid, error } = await supabase.rpc("check_push_webhook_token", { candidate });
      if (error || valid !== true) return json({ error: "Unauthorized" }, 401);
    }
    const { data: item, error: notificationError } = await supabase.from("notifications")
      .select("id, type, recipient_id, sender_id, story_id, post_id, content, title, metadata, delivered_at, is_read, sender:profiles!notifications_sender_id_fkey(full_name,username)")
      .eq("id", id).maybeSingle();
    if (notificationError) throw notificationError;
    if (!item || item.delivered_at || item.is_read) {
      return json({ status: "skipped" });
    }

    const setting = Object.hasOwn(pushPreferences, item.type) ? pushPreferences[item.type] : undefined;
    const datingSetting = Object.hasOwn(datingPreferences, item.type) ? datingPreferences[item.type] : undefined;
    const [profileResult, datingResult] = await Promise.all([
      supabase.from("profiles")
        .select(`fcm_token, push_notifications_enabled${setting ? `, ${setting}` : ""}`)
        .eq("id", item.recipient_id).maybeSingle<Record<string, unknown>>(),
      datingSetting
        ? supabase.from("dating_profiles").select(datingSetting).eq("id", item.recipient_id).maybeSingle<Record<string, unknown>>()
        : null,
    ]);
    if (profileResult.error) throw profileResult.error;
    const profile = profileResult.data;
    if (typeof profile?.fcm_token !== "string" || !profile.fcm_token || profile.push_notifications_enabled === false
      || (setting && profile[setting] === false) || (datingSetting && datingResult?.data?.[datingSetting] === false)) {
      return json({ status: "skipped" });
    }

    const { data: secret, error: secretError } = await supabase.rpc("get_firebase_secret");
    if (secretError || !secret) throw new Error("Firebase credentials unavailable");
    const account = JSON.parse(secret);
    const client = new JWT({
      email: account.client_email,
      key: account.private_key.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/cloud-platform"],
    });
    const { token } = await client.getAccessToken();
    if (!token) throw new Error("Firebase authorization unavailable");

    const sender = Array.isArray(item.sender) ? item.sender[0] : item.sender;
    const { title, excerpt } = describeActivity({
      ...item,
      sender_name: sender?.full_name,
      sender_username: sender?.username,
    });
    const link = new URL(`/notifications/open/${id}`, site).href;
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
      body: JSON.stringify({
        message: {
          token: profile.fcm_token,
          notification: { title, ...(excerpt && { body: excerpt }) },
          data: { notification_id: id, type: item.type || "", title, body: excerpt, link },
          android: { priority: "high", notification: { tag: id, channel_id: "default", sound: "default", visibility: "private" } },
          webpush: { fcm_options: { link }, notification: { tag: id, icon: "/icons/icon-192.png" } },
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      if (result?.error?.details?.some((detail: { errorCode?: string }) => detail.errorCode === "UNREGISTERED")) {
        await supabase.from("profiles").update({ fcm_token: null })
          .eq("id", item.recipient_id).eq("fcm_token", profile.fcm_token);
        return json({ status: "unregistered" });
      }
      console.error("FCM delivery failed", response.status);
      return json({ error: "Push delivery failed" }, 502);
    }
    const { error: deliveryError } = await supabase.from("notifications")
      .update({ delivered_at: new Date().toISOString() }).eq("id", id).is("delivered_at", null);
    if (deliveryError) console.error("Could not record push delivery", deliveryError.code);
    return json({ status: "delivered" });
  } catch {
    console.error("Push processing failed");
    return json({ error: "Push processing failed" }, 500);
  }
});
