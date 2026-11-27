"use client";

import { BarChart3, Inbox, LogOut, Settings, Users } from "lucide-react";
import { useTranslations } from "next-intl";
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
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { Wordmark } from "@/components/wordmark";
import { authClient } from "@/lib/auth-client";

const navItems = [
  { href: "/admin/inbox", key: "inbox", icon: Inbox },
  { href: "/admin/customers", key: "customers", icon: Users },
  { href: "/admin/analytics", key: "analytics", icon: BarChart3 },
  { href: "/admin/settings", key: "settings", icon: Settings },
] as const;

export function AppSidebar({ user }: { user: { name: string; email: string } }) {
  const t = useTranslations("panel");
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, startSignOut] = useTransition();

  function signOut() {
    startSignOut(async () => {
      await authClient.signOut();
      router.replace("/admin/login");
      router.refresh();
    });
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-12 justify-center border-b px-3">
        <Link href="/admin/inbox" className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Wordmark className="text-sm group-data-[collapsible=icon]:[&>span:not(:first-child)]:hidden" suffix="Support" />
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
