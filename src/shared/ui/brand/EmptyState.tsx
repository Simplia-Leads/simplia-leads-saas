import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { BrandPattern } from "./BrandPattern";

type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
};

export const EmptyState = ({ icon: Icon, title, description, action, className }: EmptyStateProps) => (
  <section className={cn("brand-surface relative isolate overflow-hidden px-6 py-12 text-center", className)}>
    <BrandPattern className="-right-6 -top-5 -z-10" />
    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
      <Icon className="h-6 w-6" />
    </span>
    <h3 className="mt-5 text-lg font-bold text-[#071D4F]">{title}</h3>
    <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted-foreground">{description}</p>
    {action && <div className="mt-6 flex justify-center">{action}</div>}
  </section>
);
