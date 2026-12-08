"use client";

import { Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import { cloneElement, createContext, useContext, type ReactElement } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const GuestContext = createContext(false);

/** Marks the panel as opened by the shared guest account. */
export function GuestProvider({ guest, children }: { guest: boolean; children: React.ReactNode }) {
  return <GuestContext.Provider value={guest}>{children}</GuestContext.Provider>;
}

export const useIsGuest = () => useContext(GuestContext);

/**
 * Wraps a button a guest may not use: for the guest it is disabled and explains why in a tooltip.
 * The server rejects the action anyway (`requireAdmin`), this only shows it in advance.
 */
export function GuestGate({ children }: { children: ReactElement<{ disabled?: boolean }> }) {
  const guest = useIsGuest();
  const t = useTranslations("panel.guest");
  if (!guest) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* A disabled button gets no pointer events, so the wrapper carries the tooltip. */}
        <span tabIndex={0} className="inline-flex cursor-not-allowed rounded-[10px] outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {cloneElement(children, { disabled: true })}
        </span>
      </TooltipTrigger>
      <TooltipContent>{t("unavailable")}</TooltipContent>
    </Tooltip>
  );
}

/** Strip at the top of the panel in guest mode. */
export function GuestBanner() {
  const guest = useIsGuest();
  const t = useTranslations("panel.guest");
  if (!guest) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 border-b border-glow/25 bg-glow/10 px-4 py-2 text-center text-sm text-ice">
      <Eye aria-hidden className="size-4 shrink-0" />
      {t("banner")}
    </div>
  );
}
