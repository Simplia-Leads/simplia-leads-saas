import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listAuditEvents } from "@/infrastructure/supabase/InternalAdminClient";

const PAGE_SIZE = 50;

const RISK_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
    N0: "outline",
    N1: "secondary",
    N2: "default",
    N3: "destructive",
};

/** Rastro de auditoría de acciones administrativas — solo lectura (Fase A). */
export const AuditLogPanel = () => {
    const [offset, setOffset] = useState(0);

    const query = useQuery({
        queryKey: ["admin", "audit-events", offset],
        queryFn: () => listAuditEvents({ limit: PAGE_SIZE, offset }),
    });

    const events = query.data?.events ?? [];
    const total = query.data?.total ?? 0;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg">Auditoría</CardTitle>
                <CardDescription>
                    Registro inmutable de acciones administrativas del staff interno de Simplia. Visible solo para
                    propietario de plataforma, seguridad y auditoría.
                </CardDescription>
            </CardHeader>
            <CardContent>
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
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Acción</TableHead>
                                    <TableHead>Recurso</TableHead>
                                    <TableHead>Riesgo</TableHead>
                                    <TableHead>Resultado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {events.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                                            Todavía no hay eventos registrados.
                                        </TableCell>
                                    </TableRow>
                                )}
                                {events.map((event) => (
                                    <TableRow key={event.id}>
                                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                            {new Date(event.created_at).toLocaleString("es-EC")}
                                        </TableCell>
                                        <TableCell className="font-mono text-xs">{event.action}</TableCell>
                                        <TableCell className="text-xs text-muted-foreground">
                                            {event.resource_type ? `${event.resource_type}${event.resource_id ? ` · ${event.resource_id}` : ""}` : "—"}
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant={RISK_VARIANT[event.risk_level] ?? "outline"} className="text-[10px]">
                                                {event.risk_level}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-xs">{event.result}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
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
