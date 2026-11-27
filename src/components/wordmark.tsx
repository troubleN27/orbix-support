import { cn } from "@/lib/utils";

/** Text logo: "Orbix" with a small orbit mark. */
export function Wordmark({ className, suffix }: { className?: string; suffix?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <span aria-hidden className="relative inline-flex size-5 items-center justify-center">
        <span className="absolute inset-0 rounded-full border-2 border-primary" />
        <span className="absolute -top-0.5 right-0 size-1.5 rounded-full bg-primary ring-2 ring-background" />
      </span>
      <span>Orbix</span>
      {suffix ? <span className="font-normal text-muted-foreground">{suffix}</span> : null}
    </span>
  );
}
