"use client";

import { BarChart3, Inbox, LogOut, Settings, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

import { LocaleSwitcher } from "@/components/locale-switcher";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { Wordmark } from "@/components/wordmark";
import { isLocale } from "@/i18n/config";
import { authClient } from "@/lib/auth-client";
import { rememberPanelLocale } from "@/lib/panel-locale-cookie";

const navItems = [
  { href: "/admin/inbox", key: "inbox", icon: Inbox },
  { href: "/admin/customers", key: "customers", icon: Users },
  { href: "/admin/analytics", key: "analytics", icon: BarChart3 },
  { href: "/admin/settings", key: "settings", icon: Settings },
] as const;

export function AppSidebar({
  user,
  counters,
}: {
  user: { name: string; email: string };
  counters: { newCount: number; urgentCount: number };
}) {
  const t = useTranslations("panel");
  const tCommon = useTranslations("common");
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, startSignOut] = useTransition();
  const locale = useLocale();

  function signOut() {
    startSignOut(async () => {
      if (isLocale(locale)) rememberPanelLocale(locale);
      await authClient.signOut();
      router.replace("/admin/login");
      router.refresh();
    });
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-12 justify-center border-b px-3">
        <Link href="/admin/inbox" className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Wordmark className="font-heading text-[15px] text-foreground group-data-[collapsible=icon]:[&>span:not(:first-child)]:hidden" suffix={tCommon("productSuffix")} />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{t("nav.section")}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map(({ href, key, icon: Icon }) => (
                <SidebarMenuItem key={key}>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname === href || pathname.startsWith(`${href}/`)}
                    tooltip={t(`nav.${key}`)}
                  >
                    <Link href={href}>
                      <Icon />
                      <span>{t(`nav.${key}`)}</span>
                    </Link>
                  </SidebarMenuButton>
                  {key === "inbox" && (counters.newCount > 0 || counters.urgentCount > 0) ? (
                    <SidebarMenuBadge className="gap-1">
                      {counters.newCount > 0 ? (
                        <span
                          title={t("counters.new")}
                          aria-label={`${t("counters.new")}: ${counters.newCount}`}
                          className="rounded-md bg-primary px-1.5 font-semibold text-primary-foreground tabular-nums"
                        >
                          {counters.newCount}
                        </span>
                      ) : null}
                      {counters.urgentCount > 0 ? (
                        <span
                          title={t("counters.urgent")}
                          aria-label={`${t("counters.urgent")}: ${counters.urgentCount}`}
                          className="rounded-md bg-red-400/20 px-1.5 font-semibold text-red-400 tabular-nums"
                        >
                          {counters.urgentCount}
                        </span>
                      ) : null}
                    </SidebarMenuBadge>
                  ) : null}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-3 border-t">
        <div className="flex items-center justify-between gap-2 px-1 group-data-[collapsible=icon]:hidden">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
          <LocaleSwitcher persist="user" className="shrink-0" />
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={signOut} disabled={signingOut} tooltip={t("signOut")}>
              <LogOut />
              <span>{t("signOut")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
