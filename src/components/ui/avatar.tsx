import { cn, initials } from "@/lib/utils";

export type Presence = "online" | "in_meeting" | "on_leave" | "offline";

export const PRESENCE: Record<Presence, { label: string; dot: string }> = {
  online: { label: "Online", dot: "bg-[#1f9d55]" },
  in_meeting: { label: "In a meeting", dot: "bg-marigold" },
  on_leave: { label: "On leave", dot: "bg-[#8a87a0]" },
  offline: { label: "Offline", dot: "bg-transparent" },
};

const SIZES = { xs: "size-6 text-[10px]", sm: "size-8 text-[11px]", md: "size-10 text-xs", lg: "size-16 text-base", xl: "size-20 text-lg" };

/** Round profile photo with a 2px ink ring. Initials only while no photo exists. */
export function Avatar({
  name,
  src,
  size = "sm",
  presence,
  className,
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof SIZES;
  presence?: Presence;
  className?: string;
}) {
  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- small local/signed avatars; next/image adds nothing here
        <img src={src} alt={name} className={cn("rounded-full border-2 border-outline bg-tint object-cover", SIZES[size])} />
      ) : (
        <span
          role="img"
          aria-label={name}
          className={cn(
            "inline-flex items-center justify-center rounded-full border-2 border-outline bg-tint font-semibold text-text",
            SIZES[size],
          )}
        >
          {initials(name)}
        </span>
      )}
      {presence && presence !== "offline" && (
        <span
          title={PRESENCE[presence].label}
          className={cn("absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface", PRESENCE[presence].dot)}
        />
      )}
    </span>
  );
}
