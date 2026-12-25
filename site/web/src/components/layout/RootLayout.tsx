import type { ReactNode } from "react";
import { ScrollManager } from "./ScrollManager";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

export function RootLayout({ children, visit }: { children: ReactNode; visit: number }) {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background text-on-background">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <ScrollManager visit={visit} />
    </div>
  );
}
