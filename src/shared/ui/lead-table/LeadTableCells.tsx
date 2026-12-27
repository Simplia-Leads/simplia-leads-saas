import type { ReactNode } from "react";
import { Clock, ExternalLink, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getInitials } from "@/lib/leadDisplay";
import { ChannelLogo, type ChannelLogoSlug } from "@/shared/ui/channel/ChannelLogo";

/**
 * The cells every lead table shares (2026-12-26): the Listado, «Leads por atender», the Historial and the two tables of
 * Seguimiento show a lead the same way, so it reads the same wherever it appears (owner's decision).
 */

/**
 * What the dashboard snapshot knows about a conversation, for tables whose rows come from another source
 * («Leads por atender» and the Historial come from SQL functions). Null when the snapshot does not have it yet.
 */
export type LeadRowDetails = {
    channelName: string;
    campaign: string;
    externalUrl: string;
    /** Already formatted for display. */
    createdAt: string;
    lastInteractionAt: string;
    phone: string;
};

type LeadNameCellProps = {
    name: string;
    conversationId: string | number;
    /** Shown after the ID, in small type: the phone or the contact. */
    contact?: string | null;
    /** A second line under the name (e.g. «Agendó/confirmó datos como: …»). */
    hint?: string | null;
    /** Anything else under the ID (e.g. the owner in Seguimiento). */
    extra?: ReactNode;
    /**
     * Messages from the customer this person has not read (2026-12-26, «Leads por atender»): a green dot on the
     * avatar and «2 nuevos» next to the name, like a chat app's notification.
     */
    unread?: number;
};

export const LeadNameCell = ({ name, conversationId, contact, hint, extra, unread = 0 }: LeadNameCellProps) => (
    <div className="flex items-center gap-3">
        <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold uppercase text-primary shadow-sm">
            {getInitials(name)}
            {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white" aria-hidden="true" />
            )}
        </div>
        <div className="min-w-0">
            <div className="flex items-center gap-2">
                <span className="truncate font-semibold text-foreground">{name}</span>
                {unread > 0 && (
                    <span className="shrink-0 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                        {unread === 1 ? "1 nuevo" : `${unread > 99 ? "99+" : unread} nuevos`}
                    </span>
                )}
            </div>
            {hint && <div className="truncate text-[10px] text-muted-foreground">{hint}</div>}
            {/* «ID 115 · 0991234567»: two conversations of the same person are told apart by their ID. */}
            <div className="truncate font-mono text-[10px] text-muted-foreground">
                ID {conversationId}{contact ? ` · ${contact}` : ""}
            </div>
            {extra}
        </div>
    </div>
);

/** The channel, already resolved by the screen (`describeLeadChannel`): the logo and its name. */
export type LeadChannelCellValue = { slug: ChannelLogoSlug; label: string };

/** The channel as its logo; the name stays as the tooltip and for screen readers. */
export const LeadChannelCell = ({ channel }: { channel: LeadChannelCellValue }) => (
    <ChannelLogo slug={channel.slug} label={channel.label} className="h-7 w-7" />
);

type LeadHistoryCellProps = {
    onOpen: () => void;
    /** The last message and when it arrived, if the table has them. */
    preview?: string | null;
    previewAt?: string | null;
};

export const LeadHistoryCell = ({ onOpen, preview, previewAt }: LeadHistoryCellProps) => (
    <button type="button" onClick={onOpen} className="flex max-w-[320px] flex-col text-left hover:text-primary">
        {preview && <span className="truncate text-xs font-medium text-foreground">{preview}</span>}
        {previewAt && (
            <span className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                <Clock className="h-3 w-3" />
                {previewAt}
            </span>
        )}
        <span className={`${preview || previewAt ? "mt-1.5 " : ""}inline-flex items-center gap-1 self-start whitespace-nowrap rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary`}>
            <MessageSquareText className="h-3.5 w-3.5" />
            Ver historial de conversación
        </span>
    </button>
);

/** How to open this person on their channel (`getLeadExternalUrl`). The website has no profile: «Sin URL». */
export const LeadUrlCell = ({ url }: { url: string | null | undefined }) => (
    url ? (
        <a href={url} target="_blank" rel="noreferrer">
            <Button type="button" size="sm" variant="outline" className="h-8 gap-2 text-xs">
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir URL
            </Button>
        </a>
    ) : (
        <span className="text-xs text-muted-foreground">Sin URL</span>
    )
);
