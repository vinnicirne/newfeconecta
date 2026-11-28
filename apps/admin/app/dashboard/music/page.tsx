import { redirect } from "next/navigation";

export default function DashboardMusicRedirect() {
  redirect("/admin/music");
}
