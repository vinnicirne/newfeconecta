import { activityUuid } from "@/lib/notification-activity";
import { supabase } from "@/lib/supabase";

export async function readPublicRoom(id: string) {
  if (!activityUuid.test(id)) return null;

  const { data, error } = await supabase
    .from("rooms")
    .select("name, cover_path, profiles:creator_id(full_name, avatar_url)")
    .eq("id", id)
    .eq("visibility", "public")
    .maybeSingle();
  if (error || !data) return null;

  const profile = Array.isArray(data.profiles) ? data.profiles[0] : data.profiles;
  return { name: data.name, coverPath: data.cover_path, profile };
}
