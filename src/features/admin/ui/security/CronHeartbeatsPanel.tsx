import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listCronHeartbeats } from "@/infrastructure/supabase/InternalAdminClient";
import { computeCronHeartbeatStatus, type CronHeartbeatStatus } from "@/domain/ops/cronHeartbeatStatus";

const STATUS_LABEL: Record<CronHeartbeatStatus, string> = {
    ok: "OK",
    stale: "Sin latido reciente",
    failing: "Fallando",
    never_run: "Nunca corrió",
};

const STATUS_VARIANT: Record<CronHeartbeatStatus, "default" | "secondary" | "destructive" | "outline"> = {
    ok: "secondary",
    stale: "default",
    failing: "destructive",
    never_run: "outline",
};

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString("es-EC") : "—");

/**
 * Solo lectura del dead man's switch (docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md).
 * Antes de este panel, `cron_job_heartbeats` solo se podía consultar por SQL.
 */
export const CronHeartbeatsPanel = () => {
    const query = useQuery({
        queryKey: ["admin", "cron-heartbeats"],
        queryFn: () => listCronHeartbeats(),
        refetchInterval: 60_000,
    });

    const jobs = query.data?.jobs ?? [];
    const now = Date.now();

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg">Cron jobs</CardTitle>
                <CardDescription>
                    Estado del dead man&apos;s switch — un job se marca &quot;Sin latido reciente&quot; si no registró
                    éxito en más de 3× su intervalo esperado, y &quot;Fallando&quot; con 3 o más fallos consecutivos
                    (mismo criterio que dispara la alerta por correo).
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
                        {query.error instanceof Error ? query.error.message : "No se pudo cargar el estado de los crons."}
                    </p>
                )}
                {!query.isLoading && !query.isError && (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Job</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead>Último éxito</TableHead>
                                <TableHead>Fallos seguidos</TableHead>
                                <TableHead>Último error</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {jobs.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                                        Todavía no hay heartbeats registrados.
                                    </TableCell>
                                </TableRow>
                            )}
                            {jobs.map((job) => {
                                const status = computeCronHeartbeatStatus(job, now);
                                return (
                                    <TableRow key={job.job_name}>
                                        <TableCell className="font-mono text-xs">{job.job_name}</TableCell>
                                        <TableCell>
                                            <Badge variant={STATUS_VARIANT[status]} className="text-[10px]">
                                                {STATUS_LABEL[status]}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                            {formatDate(job.last_success_at)}
                                        </TableCell>
                                        <TableCell className="text-xs">{job.consecutive_failures}</TableCell>
                                        <TableCell className="max-w-xs truncate text-xs text-muted-foreground" title={job.last_error ?? undefined}>
                                            {job.last_error ?? "—"}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}
            </CardContent>
        </Card>
    );
};
