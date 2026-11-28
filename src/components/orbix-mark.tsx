import { cn } from "@/lib/utils";

/**
 * Orbix mark: a camera aperture — six blades around a hexagonal opening with the
 * light brand-blue point in the centre. Pure paths (no masks), so it scales and repeats safely.
 * Blades take `currentColor`; the centre point uses the glow color.
 */
const BLADES =
  "M31.82 42.92L18.31 56.43A28 28 0 0 1 4.22 35.52Z" +
  "M22.45 37.3L4 32.36A28 28 0 0 1 15.06 9.71Z" +
  "M22.63 26.38L17.69 7.93A28 28 0 0 1 42.84 6.18Z" +
  "M32.18 21.08L45.69 7.57A28 28 0 0 1 59.78 28.48Z" +
  "M41.55 26.7L60 31.64A28 28 0 0 1 48.94 54.29Z" +
  "M41.37 37.62L46.31 56.07A28 28 0 0 1 21.16 57.82Z";

export function OrbixMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn("size-5 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      <path d={BLADES} fill="currentColor" />
      <circle cx="32" cy="32" r="3.6" className="fill-glow" />
    </svg>
  );
}
