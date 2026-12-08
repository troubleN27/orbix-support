import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AppSidebar } from "@/components/panel/app-sidebar";
import { GuestBanner, GuestProvider } from "@/components/panel/guest";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { getSession, isGuest } from "@/lib/auth";
import { getCounters } from "@/lib/panel/thread";

export default async function PanelLayout({ children }: LayoutProps<"/admin">) {
  const session = await getSession();
  if (!session) redirect("/admin/login");

  const t = await getTranslations("panel");
  const sidebarOpen = (await cookies()).get("sidebar_state")?.value !== "false";
  const counters = await getCounters();

  return (
    <GuestProvider guest={isGuest(session.user)}>
    <SidebarProvider defaultOpen={sidebarOpen}>
      <AppSidebar user={{ name: session.user.name, email: session.user.email }} counters={counters} />
      <SidebarInset className="min-w-0">
        <GuestBanner />
        <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-sidebar/80 px-3 backdrop-blur md:hidden">
          <SidebarTrigger aria-label={t("toggleSidebar")} />
        </header>
        <div className="min-w-0 flex-1 px-4 py-6 sm:px-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
    </GuestProvider>
  );
}
