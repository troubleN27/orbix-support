import { OrbixMark } from "@/components/orbix-mark";
import { cn } from "@/lib/utils";

/** Logo: the Orbix aperture mark with the store name and an optional caption. */
export function Wordmark({ className, suffix }: { className?: string; suffix?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <OrbixMark className="size-[1.35em]" />
      <span>Orbix</span>
      {suffix ? <span className="font-sans font-normal text-muted-foreground">{suffix}</span> : null}
    </span>
  );
}
