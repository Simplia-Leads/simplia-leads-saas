import { cn } from "@/lib/utils";

type BrandWordmarkProps = {
  className?: string;
  compact?: boolean;
  inverse?: boolean;
  showTagline?: boolean;
};

export const BrandWordmark = ({
  className,
  compact = false,
  inverse = false,
  showTagline = false,
}: BrandWordmarkProps) => (
  <span className={cn("inline-flex min-w-0 flex-col", className)}>
    <span
      className={cn(
        "whitespace-nowrap font-wordmark font-extrabold uppercase leading-none tracking-[-0.045em]",
        compact ? "text-[1.35rem]" : "text-[1.8rem]",
        inverse ? "text-white" : "text-[#071D4F]",
      )}
      aria-label="SimpliaLeads"
    >
      Simplia<span className="text-[#773AFB]">Leads</span>
    </span>
    {showTagline && (
      <span className={cn("mt-1 font-sans text-xs font-medium tracking-normal", inverse ? "text-white/70" : "text-[#5F6F8C]")}>Agentes IA para empresas</span>
    )}
  </span>
);

export const BrandMonogram = ({ className, inverse = false }: { className?: string; inverse?: boolean }) => (
  <span
    className={cn(
      "inline-flex h-10 w-10 items-center justify-center rounded-xl border font-wordmark text-lg font-extrabold tracking-[-0.04em] shadow-sm",
      inverse ? "border-white/20 bg-white/10 text-white" : "border-[#DFDDED] bg-white text-[#071D4F]",
      className,
    )}
    aria-label="SimpliaLeads"
  >
    S<span className="text-[#773AFB]">L</span>
  </span>
);
