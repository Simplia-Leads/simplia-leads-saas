import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Renders the guides' tiny markup subset — **bold**, `code`, [text](url) —
 * as React nodes, never through dangerouslySetInnerHTML.
 *
 * Links pointing back into the app itself (leads.simpliaconsulting.com) are
 * shown as emphasized text, not links: the reader is already inside the app,
 * and from the onboarding those routes are not reachable yet.
 */
const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[(?:\*\*[^*]+\*\*|[^\]])+\]\([^)\s]+\))/g;
const APP_HOST = /^https?:\/\/leads\.simpliaconsulting\.com/i;

const renderInline = (text: string, keyPrefix: string): ReactNode[] =>
    text.split(TOKEN).filter(Boolean).map((part, index) => {
        const key = `${keyPrefix}-${index}`;
        if (part.startsWith("**") && part.endsWith("**")) {
            return <strong key={key} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith("`") && part.endsWith("`")) {
            return <code key={key} className="rounded bg-muted px-1.5 py-0.5 text-[0.9em]">{part.slice(1, -1)}</code>;
        }
        const link = /^\[(.+)\]\(([^)\s]+)\)$/.exec(part);
        if (link) {
            const [, label, href] = link;
            if (APP_HOST.test(href)) {
                return <Fragment key={key}>{renderInline(label.includes("**") ? label : `**${label}**`, key)}</Fragment>;
            }
            return (
                <a key={key} href={href} target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-2">
                    {renderInline(label, key)}
                </a>
            );
        }
        return <Fragment key={key}>{part}</Fragment>;
    });

export const GuideRichText = ({ text, className }: { text: string; className?: string }) => (
    <>
        {text.split(/\n{2,}/).map((paragraph, index) => (
            <p key={index} className={cn("leading-relaxed", className)}>
                {renderInline(paragraph, String(index))}
            </p>
        ))}
    </>
);
