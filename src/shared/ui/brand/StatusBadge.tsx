import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const toneClasses = {
  neutral: "border-[#DFDDED] bg-[#F5F5F8] text-[#5F6F8C]",
  brand: "border-[#773AFB]/20 bg-[#773AFB]/10 text-[#5D25DB]",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  danger: "border-red-200 bg-red-50 text-red-800",
  info: "border-blue-200 bg-blue-50 text-blue-800",
};

export const StatusBadge = ({ children, tone = "neutral", className }: { children: ReactNode; tone?: keyof typeof toneClasses; className?: string }) => (
  <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", toneClasses[tone], className)}>{children}</span>
);
