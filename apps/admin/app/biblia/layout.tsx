import type { ReactNode } from "react";
import { PublicBibleShell } from "@/components/bible/PublicBibleShell";

export default function BibliaLayout({ children }: { children: ReactNode }) {
  return <PublicBibleShell>{children}</PublicBibleShell>;
}
