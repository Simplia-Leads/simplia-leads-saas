import { cn } from "@/lib/utils";

type BrandPatternProps = {
  className?: string;
  variant?: "dots" | "arc" | "corner";
};

export const BrandPattern = ({ className, variant = "dots" }: BrandPatternProps) => {
  if (variant === "arc") {
    return (
      <div aria-hidden className={cn("pointer-events-none absolute overflow-hidden", className)}>
        {[0, 1, 2, 3].map((ring) => (
          <span
            key={ring}
            className="absolute rounded-full border border-[#773AFB]/10"
            style={{ inset: `${ring * 22}px` }}
          />
        ))}
      </div>
    );
  }

  if (variant === "corner") {
    return (
      <svg aria-hidden viewBox="0 0 220 150" className={cn("pointer-events-none absolute text-[#773AFB]", className)} fill="none">
        <path d="M12 145V42C12 24 26 10 44 10H186" stroke="currentColor" strokeWidth="2" opacity=".7" />
        <circle cx="190" cy="10" r="6" fill="currentColor" opacity=".8" />
      </svg>
    );
  }

  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute h-28 w-44 opacity-45", className)}
      style={{ backgroundImage: "radial-gradient(circle, #773AFB 1.6px, transparent 1.8px)", backgroundSize: "18px 18px" }}
    />
  );
};
