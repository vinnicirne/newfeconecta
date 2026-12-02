import { cache } from "react";
import { activityUuid } from "@/lib/notification-activity";
import { supabase } from "@/lib/supabase";

export const readPublicPost = cache(async (id: string) => {
  if (!activityUuid.test(id)) return null;
  const { data, error } = await supabase.from("posts").select("*").eq("id", id).maybeSingle();
  return error ? null : data;
});

export const readPostAuthor = cache(async (id: string | null | undefined) => {
  if (!id) return null;
  const { data } = await supabase
    .from("profiles")
    .select("full_name, avatar_url, username, is_verified, verification_label")
    .eq("id", id)
    .maybeSingle();
  return data;
});
