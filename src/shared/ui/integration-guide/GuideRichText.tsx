import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { config } from "@/config";

/**
 * Renders the guides' tiny markup subset — **bold**, `code`, [text](url) —
 * as React nodes, never through dangerouslySetInnerHTML.
 *
 * Links pointing back into the app itself are shown as emphasized text, not
 * links: the reader is already inside the app, and from the onboarding those
 * routes are not reachable yet.
 *
 * OJO: `APP_HOST` tiene que cubrir TODOS los dominios por los que se sirve la
 * app, no solo el actual. Si una guía apunta a un host que falta aquí, el
 * enlace deja de reconocerse como interno y se renderiza como enlace externo
 * que abre pestaña nueva — sin ningún error. `leads.simpliaconsulting.com` y
 * el `.workers.dev` siguen vivos como alias, así que siguen en la lista.
 */
const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[(?:\*\*[^*]+\*\*|[^\]])+\]\([^)\s]+\))/g;
const APP_HOST = /^https?:\/\/(?:www\.)?(?:simplialeads\.com|leads\.simpliaconsulting\.com|simplia-leads-saas\.gerencia-49f\.workers\.dev)/i;

/**
 * `{{SUPABASE_HOST}}` es el host del Supabase del entorno en el que corre la app.
 * No se escribe a mano en las guías: el build de pruebas se niega a publicar un
 * JavaScript que lleve el host de producción.
 */
const SUPABASE_HOST = (() => {
    try {
        return new URL(config.supabase.url).host;
    } catch {
        return "";
    }
})();

const fillPlaceholders = (text: string): string => text.replaceAll("{{SUPABASE_HOST}}", SUPABASE_HOST);

const renderInline = (text: string, keyPrefix: string): ReactNode[] =>
    fillPlaceholders(text).split(TOKEN).filter(Boolean).map((part, index) => {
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
