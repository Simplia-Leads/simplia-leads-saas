import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BrandPattern, BrandWordmark } from "@/shared/ui/brand";

type PublicAccessHeaderProps = {
    children?: ReactNode;
    eyebrow?: string;
    homeTo?: string;
};

export const publicWideContainerClass =
    "mx-auto w-full max-w-[1680px] px-5 sm:px-8 lg:px-10 xl:px-12 2xl:px-14";

export const publicContentContainerClass =
    "mx-auto w-full max-w-[1500px] px-5 sm:px-8 lg:px-10 xl:px-12";

export const PublicAccessBrand = ({ compact = false }: { compact?: boolean }) => (
    <BrandWordmark compact={compact} showTagline={!compact} />
);

export const PublicAccessHeader = ({ children, eyebrow, homeTo = "/login" }: PublicAccessHeaderProps) => (
    <header className="relative z-10 border-b border-white/70 bg-white/65 backdrop-blur-xl">
        <div className={`${publicWideContainerClass} flex flex-wrap items-center justify-between gap-3 py-4`}>
            <Link to={homeTo} aria-label="Ir al inicio de SimpliaLeads">
                <PublicAccessBrand compact />
            </Link>
            <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                {eyebrow && <span className="hidden uppercase tracking-[0.18em] sm:inline">{eyebrow}</span>}
                {children}
            </div>
        </div>
    </header>
);

type PublicAccessPageProps = {
    children: ReactNode;
    className?: string;
    header?: ReactNode;
    variant?: "centered" | "wide";
};

export const PublicAccessPage = ({ children, className = "", header, variant = "centered" }: PublicAccessPageProps) => (
    <div className="public-access-theme relative min-h-screen overflow-hidden bg-background text-foreground">
        <div aria-hidden className="public-access-orb public-access-orb-left" />
        <div aria-hidden className="public-access-orb public-access-orb-right" />
        <BrandPattern className="right-4 top-24 hidden lg:block" />
        {header}
        <main
            className={`relative z-[1] ${
                variant === "wide"
                    ? `${publicWideContainerClass} py-10 sm:py-14`
                    : "mx-auto flex w-full max-w-[1280px] items-center justify-center px-5 py-14 sm:px-8 sm:py-20 lg:px-10"
            } ${className}`}
        >
            {children}
        </main>
    </div>
);

export const publicCardClass = "public-access-card border-border bg-white/90";
export const publicPrimaryButtonClass = "public-access-primary h-12 font-semibold text-white";
export const publicInputClass = "h-12 border-border bg-white/90 focus-visible:ring-primary/25";
