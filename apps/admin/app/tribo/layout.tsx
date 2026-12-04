import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  alternates: { canonical: "/tribo" },
};

export default function TriboLayout({ children }: { children: ReactNode }) {
  return children;
}
