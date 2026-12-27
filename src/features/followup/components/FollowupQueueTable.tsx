import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
    CheckCircle2,
    ListTodo,
    MessageSquareText,
    Search,
    UserCircle,
} from "lucide-react";
import { describeLeadChannel } from "@/domain/channels/leadChannel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
    formatDateTime,
    getChatwootUrl,
    getLeadExternalUrl,
    getLeadName,
    getLeadPhone,
    getMessagePreview,
    getMessageTimestamp,
    getAttrs,
} from "@/lib/leadDisplay";
import { LeadChannelCell, LeadHistoryCell, LeadNameCell, LeadUrlCell } from "@/shared/ui/lead-table/LeadTableCells";
import {
    buildWindowedListState,
    WINDOWED_TABLE_MAX_HEIGHT_PX,
} from "@/lib/windowedList";
import { TablePaginationControls } from "@/shared/ui/dashboard/TablePaginationControls";
import { formatBusinessLabel } from "@/lib/displayCopy";
import { getEmptyQueueMessage } from "../model/leadActionQueueModel";
import { FOLLOWUP_QUEUE_COLUMNS, followupLeadCampaign } from "../model/followupActionsModel";

type DisplayLead = Parameters<typeof getLeadName>[0];

export type FollowupQueueTableLead = DisplayLead & {
    id: number;
    owner?: string;
};

type FollowupQueueTableProps<TLead extends FollowupQueueTableLead> = {
    title: string;
    description: string;
    configuredTags: string[];
    leads: TLead[];
    /**
     * Los botones de la fila (fase 6, 2026-12-15): cada tabla pinta los suyos según el rol. La tabla solo pone al
     * final «Abrir conversación», que es de las dos.
     */
    renderRowActions: (lead: TLead) => ReactNode;
    onOpenHistory: (lead: TLead) => void;
    getChannelName: (lead: TLead) => string;
    searchValue: string;
    onSearchChange: (value: string) => void;
};

export const FollowupQueueTable = <TLead extends FollowupQueueTableLead>({
    title,
    description,
    configuredTags,
    leads,
    renderRowActions,
    onOpenHistory,
    getChannelName,
    searchValue,
    onSearchChange,
}: FollowupQueueTableProps<TLead>) => {
    const [page, setPage] = useState(1);
    const configuredTagsKey = configuredTags.join("|");
    const orderedLeads = useMemo(
        () => [...leads].sort((a, b) => Number(b.timestamp || b.created_at || 0) - Number(a.timestamp || a.created_at || 0)),
        [leads]
    );
    const windowedLeads = buildWindowedListState(orderedLeads, page);
    const filteredLabel = `${windowedLeads.total} lead${windowedLeads.total === 1 ? "" : "s"} filtrado${windowedLeads.total === 1 ? "" : "s"}`;
    const summaryLabel = windowedLeads.total > 0
        ? `${filteredLabel} · página ${windowedLeads.page} de ${windowedLeads.pageCount}`
        : filteredLabel;

    useEffect(() => {
        setPage(1);
    }, [searchValue, configuredTagsKey]);

    useEffect(() => {
        if (page !== windowedLeads.page) setPage(windowedLeads.page);
    }, [page, windowedLeads.page]);

    return (
        <Card className="border-primary/20 shadow-sm">
            <CardHeader className="pb-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                        <CardTitle className="flex items-center gap-2 text-xl">
                            <ListTodo className="h-6 w-6 text-primary" />
                            {title}
                        </CardTitle>
                        <CardDescription className="mt-2 space-y-2">
                            <span className="block">{description}</span>
                            <span className="flex flex-wrap items-center gap-2">
                                {configuredTags.length > 0 ? (
                                    configuredTags.map((label) => (
                                        <Badge key={`${title}-${label}`} variant="outline">
                                            {formatBusinessLabel(label)}
                                        </Badge>
                                    ))
                                ) : (
                                    <Badge variant="outline">Sin estados configurados</Badge>
                                )}
                            </span>
                        </CardDescription>
                    </div>
                    <div className="flex w-full flex-col items-end gap-3 lg:w-auto">
                        <div className="w-fit rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                            {summaryLabel}
                        </div>
                        <div className="relative w-full sm:w-64 lg:w-80">
                            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                className="h-9 pl-9 text-sm"
                                placeholder={`Buscar en ${title.toLowerCase()}...`}
                                value={searchValue}
                                onChange={(event) => {
                                    setPage(1);
                                    onSearchChange(event.target.value);
                                }}
                            />
                        </div>
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                <div className="relative overflow-hidden rounded-xl border bg-background">
                    <div
                        className={windowedLeads.hasVerticalScroll ? "overflow-auto overscroll-contain" : "overflow-x-auto"}
                        style={windowedLeads.hasVerticalScroll ? { maxHeight: `${WINDOWED_TABLE_MAX_HEIGHT_PX}px` } : undefined}
                    >
                        <table className="w-full min-w-[1280px] text-left text-sm">
                            <thead className="sticky top-0 z-10 border-b bg-muted/95 text-[10px] font-bold uppercase tracking-wider text-muted-foreground backdrop-blur supports-[backdrop-filter]:bg-muted/80">
                                <tr>
                                    {FOLLOWUP_QUEUE_COLUMNS.map((column) => (
                                        <th key={column} className={`px-6 py-4${column === "Acciones" ? " text-right" : ""}`}>
                                            {column}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-muted/20">
                                {windowedLeads.visibleItems.map((lead) => {
                                    const displayName = getLeadName(lead);
                                    const channelDisplay = getChannelName(lead);
                                    const phoneDisplay = getLeadPhone({ ...lead, channel: channelDisplay }, channelDisplay);
                                    const chatwootUrl = getChatwootUrl(lead);
                                    const campaign = followupLeadCampaign(getAttrs(lead));

                                    return (
                                        <tr key={`${title}-${lead.id}`} className="bg-background transition-colors hover:bg-muted/10">
                                            <td className="px-6 py-4">
                                                <LeadNameCell
                                                    name={displayName}
                                                    conversationId={lead.id}
                                                    contact={phoneDisplay}
                                                    extra={lead.owner ? (
                                                        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                                                            <UserCircle className="h-3 w-3" />
                                                            {lead.owner}
                                                        </span>
                                                    ) : null}
                                                />
                                            </td>
                                            <td className="px-6 py-4">
                                                <LeadChannelCell channel={describeLeadChannel(channelDisplay)} />
                                            </td>
                                            <td className="px-6 py-4 text-xs font-medium text-foreground">{campaign}</td>
                                            <td className="px-6 py-4 text-xs font-medium text-foreground">
                                                {String(getAttrs(lead).producto || "-")}
                                            </td>
                                            <td className="px-6 py-4">
                                                <LeadHistoryCell
                                                    onOpen={() => onOpenHistory(lead)}
                                                    preview={getMessagePreview(lead)}
                                                    previewAt={formatDateTime(getMessageTimestamp(lead))}
                                                />
                                            </td>
                                            <td className="px-6 py-4">
                                                <LeadUrlCell url={getLeadExternalUrl(lead, channelDisplay)} />
                                            </td>
                                            <td className="whitespace-nowrap px-6 py-4 text-xs text-muted-foreground">{formatDateTime(lead.created_at || lead.timestamp)}</td>
                                            <td className="whitespace-nowrap px-6 py-4 text-xs text-muted-foreground">{formatDateTime(lead.timestamp || lead.created_at)}</td>
                                            <td className="px-6 py-4 text-right">
                                                <div className="flex flex-wrap justify-end gap-2">
                                                    {renderRowActions(lead)}
                                                    {chatwootUrl ? (
                                                        <Link to={`/?tab=chats&conversation=${lead.id}`}>
                                                            <Button size="sm" variant="ghost" className="h-8 gap-2 px-2 text-xs text-muted-foreground hover:text-primary">
                                                                <MessageSquareText className="h-4 w-4" />
                                                                {"Abrir conversación"}
                                                            </Button>
                                                        </Link>
                                                    ) : (
                                                        <Button size="sm" variant="ghost" className="h-8 gap-2 px-2 text-xs text-muted-foreground" disabled>
                                                            <MessageSquareText className="h-4 w-4" />
                                                            {"Sin conversación"}
                                                        </Button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                                {windowedLeads.visibleItems.length === 0 && (
                                    <tr>
                                        <td colSpan={FOLLOWUP_QUEUE_COLUMNS.length} className="px-6 py-20 text-center">
                                            <div className="flex flex-col items-center gap-2 opacity-40">
                                                <CheckCircle2 className="h-12 w-12 text-muted-foreground" />
                                                <span className="text-sm font-medium italic">{getEmptyQueueMessage(title, configuredTags)}</span>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                    <TablePaginationControls pageState={windowedLeads} onPageChange={setPage} />
                </div>
            </CardContent>
        </Card>
    );
};
