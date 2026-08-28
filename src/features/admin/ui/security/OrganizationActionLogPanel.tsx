import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listOrganizationActionLog, type OrganizationActionLogRow } from "@/infrastructure/supabase/InternalAdminClient";
import { actionLabel } from "@/domain/audit/organizationActionLabels";
import { buildActionDiff } from "@/domain/audit/actionDiff";

const PAGE_SIZE = 50;

const RESULT_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
    success: "secondary",
    failure: "destructive",
    denied: "outline",
};

interface Filters {
    organizationId: string;
    actorUserId: string;
    action: string;
    resourceType: string;
    result: string;
    dateFrom: string;
    dateTo: string;
}

const EMPTY_FILTERS: Filters = {
    organizationId: "",
    actorUserId: "",
    action: "",
    resourceType: "",
    result: "",
    dateFrom: "",
    dateTo: "",
};

const DiffCell = ({ event }: { event: OrganizationActionLogRow }) => {
    const diff = buildActionDiff(event.previous_value, event.new_value);
    if (!diff.length) return <span className="text-muted-foreground">—</span>;
    return (
        <div className="space-y-0.5 font-mono text-[11px]">
            {diff.map((entry) => (
                <div key={entry.key} className={entry.changed ? "text-foreground" : "text-muted-foreground"}>
                    <span className="text-muted-foreground">{entry.key}:</span>{" "}
                    {entry.previous !== undefined && <span className="line-through">{JSON.stringify(entry.previous)}</span>}
                    {entry.previous !== undefined && entry.next !== undefined && " → "}
                    {entry.next !== undefined && <span>{JSON.stringify(entry.next)}</span>}
                </div>
            ))}
        </div>
    );
};

/** Portal detallado ("Negocios") — auditoría de acciones de autoservicio de cualquier organización. */
export const OrganizationActionLogPanel = () => {
    const [offset, setOffset] = useState(0);
    const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
    const [appliedFilters, setAppliedFilters] = useState<Filters>(EMPTY_FILTERS);

    const query = useQuery({
        queryKey: ["admin", "organization-action-log", appliedFilters, offset],
        queryFn: () => listOrganizationActionLog({
            limit: PAGE_SIZE,
            offset,
            organizationId: appliedFilters.organizationId || undefined,
            actorUserId: appliedFilters.actorUserId || undefined,
            action: appliedFilters.action || undefined,
            resourceType: appliedFilters.resourceType || undefined,
            result: appliedFilters.result || undefined,
            dateFrom: appliedFilters.dateFrom || undefined,
            dateTo: appliedFilters.dateTo || undefined,
        }),
    });

    const events = query.data?.events ?? [];
    const total = query.data?.total ?? 0;

    const applyFilters = () => {
        setOffset(0);
        setAppliedFilters(filters);
    };

    const clearFilters = () => {
        setFilters(EMPTY_FILTERS);
        setAppliedFilters(EMPTY_FILTERS);
        setOffset(0);
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg">Auditoría de negocios</CardTitle>
                <CardDescription>
                    Acciones de autoservicio ejecutadas por usuarios de cualquier organización (public.organization_action_log).
                    No confundir con la pestaña "Staff" — esta cubre acciones de los NEGOCIOS, no del personal interno de Simplia.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1">
                        <Label htmlFor="oal-org">ID de organización</Label>
                        <Input id="oal-org" placeholder="uuid" value={filters.organizationId}
                            onChange={(e) => setFilters((prev) => ({ ...prev, organizationId: e.target.value }))} />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="oal-actor">ID de actor</Label>
                        <Input id="oal-actor" placeholder="uuid" value={filters.actorUserId}
                            onChange={(e) => setFilters((prev) => ({ ...prev, actorUserId: e.target.value }))} />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="oal-action">Acción</Label>
                        <Input id="oal-action" placeholder="save_chatwoot_credentials" value={filters.action}
                            onChange={(e) => setFilters((prev) => ({ ...prev, action: e.target.value }))} />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="oal-resource">Tipo de recurso</Label>
                        <Input id="oal-resource" placeholder="channel" value={filters.resourceType}
                            onChange={(e) => setFilters((prev) => ({ ...prev, resourceType: e.target.value }))} />
                    </div>
                    <div className="space-y-1">
                        <Label>Resultado</Label>
                        <Select value={filters.result || "all"} onValueChange={(v) => setFilters((prev) => ({ ...prev, result: v === "all" ? "" : v }))}>
                            <SelectTrigger><SelectValue placeholder="Todos" /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todos</SelectItem>
                                <SelectItem value="success">Correcto</SelectItem>
                                <SelectItem value="failure">Falló</SelectItem>
                                <SelectItem value="denied">Denegado</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="oal-from">Desde</Label>
                        <Input id="oal-from" type="date" value={filters.dateFrom}
                            onChange={(e) => setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))} />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="oal-to">Hasta</Label>
                        <Input id="oal-to" type="date" value={filters.dateTo}
                            onChange={(e) => setFilters((prev) => ({ ...prev, dateTo: e.target.value }))} />
                    </div>
                    <div className="flex items-end gap-2">
                        <Button size="sm" onClick={applyFilters}>Filtrar</Button>
                        <Button size="sm" variant="outline" onClick={clearFilters}>Limpiar</Button>
                    </div>
                </div>

                {query.isLoading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
                    </div>
                )}
                {query.isError && (
                    <p className="text-sm text-destructive">
                        {query.error instanceof Error ? query.error.message : "No se pudo cargar la auditoría."}
                    </p>
                )}
                {!query.isLoading && !query.isError && (
                    <>
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Organización</TableHead>
                                        <TableHead>Acción</TableHead>
                                        <TableHead>Recurso</TableHead>
                                        <TableHead>Cambios</TableHead>
                                        <TableHead>Resultado</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {events.length === 0 && (
                                        <TableRow>
                                            <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                                                No hay eventos con estos filtros.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                    {events.map((event) => (
                                        <TableRow key={event.id}>
                                            <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                                {new Date(event.created_at).toLocaleString("es-EC")}
                                            </TableCell>
                                            <TableCell className="font-mono text-[11px]">{event.organization_id}</TableCell>
                                            <TableCell className="text-xs">{actionLabel(event.action)}</TableCell>
                                            <TableCell className="text-xs text-muted-foreground">
                                                {event.resource_type ? `${event.resource_type}${event.resource_id ? ` · ${event.resource_id}` : ""}` : "—"}
                                            </TableCell>
                                            <TableCell><DiffCell event={event} /></TableCell>
                                            <TableCell>
                                                <Badge variant={RESULT_VARIANT[event.result] ?? "outline"} className="text-[10px]">
                                                    {event.result}
                                                </Badge>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>{total} eventos en total</span>
                            <div className="flex gap-2">
                                <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                                    Anterior
                                </Button>
                                <Button size="sm" variant="outline" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>
                                    Siguiente
                                </Button>
                            </div>
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
};
