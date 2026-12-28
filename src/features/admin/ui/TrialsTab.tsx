import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { onboardingProjectPath } from "@/shared/navigation/routes";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, LayoutDashboard, Loader2, RefreshCw, RotateCcw, Search, TimerReset, Trash2 } from "lucide-react";
import { TrialDetailSheet } from "@/features/admin/ui/TrialDetailSheet";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
    adminExtendOnboarding,
    adminAuthorizeTrialRegistrationByEmail,
    adminPurgeTrial,
    adminReactivateTrial,
    adminRetryTrialActivation,
    listTrials,
} from "@/infrastructure/supabase/AdminPortalClient";
import type { AdminTrialRow } from "@/domain/admin/types";

const STATUS_LABELS: Record<AdminTrialRow["status"], string> = {
    onboarding: "Onboarding",
    activation_pending: "Activación Simplia",
    trial_active: "Prueba activa",
    payment_due: "Pago pendiente",
    payment_review: "Pago en revisión",
    converted: "Convertida",
    expired: "Vencida",
    cleanup_pending: "Limpieza pendiente",
};

const formatDateTime = (value: string | null) =>
    value ? new Intl.DateTimeFormat("es-EC", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "—";

const progressFor = (row: AdminTrialRow) => {
    const now = Date.now();
    const start = row.trialStartedAt ?? row.onboardingStartedAt;
    const end = row.trialStartedAt ? row.trialEndsAt : row.onboardingDueAt;
    if (!start || !end) return 0;
    const total = new Date(end).getTime() - new Date(start).getTime();
    if (total <= 0) return 100;
    return Math.max(0, Math.min(100, ((now - new Date(start).getTime()) / total) * 100));
};

export const TrialsTab = () => {
    const queryClient = useQueryClient();
    const queryKey = ["admin", "trials"];
    const query = useQuery({ queryKey, queryFn: listTrials, refetchInterval: 60_000 });
    const [search, setSearch] = useState("");
    const [overrideEmail, setOverrideEmail] = useState("");
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const actionMutation = useMutation({
        mutationFn: async (input: { action: "extend" | "retry" | "reactivate" | "purge"; row: AdminTrialRow }) => {
            if (input.action === "extend") return adminExtendOnboarding(input.row.organizationId, 24);
            if (input.action === "retry") return adminRetryTrialActivation(input.row.organizationId);
            if (input.action === "reactivate") return adminReactivateTrial(input.row.organizationId);
            const confirmation = window.prompt(`Escribe exactamente “${input.row.organizationName}” para purgar esta prueba.`);
            if (confirmation !== input.row.organizationName) throw new Error("La confirmación no coincide.");
            return adminPurgeTrial(input.row.organizationId, confirmation);
        },
        onSuccess: () => {
            toast.success("Acción completada.");
            void queryClient.invalidateQueries({ queryKey });
            void queryClient.invalidateQueries({ queryKey: ["admin", "subscriptions"] });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo completar la acción."),
    });
    const overrideMutation = useMutation({
        mutationFn: () => adminAuthorizeTrialRegistrationByEmail(overrideEmail),
        onSuccess: () => {
            toast.success("El correo puede realizar una nueva alta una sola vez.");
            setOverrideEmail("");
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo autorizar el correo."),
    });

    const rows = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return (query.data ?? []).filter((row) =>
            !needle || `${row.organizationName} ${row.adminEmail} ${row.status}`.toLowerCase().includes(needle)
        );
    }, [query.data, search]);

    if (query.isLoading) {
        return <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando pruebas...</div>;
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="text-sm text-muted-foreground">Altas que todavía no son clientes contables: etapa, reloj, pago y riesgo de purga.</p>
                    <div className="relative mt-3 w-full sm:w-80">
                        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input className="pl-9" placeholder="Buscar negocio o correo..." value={search} onChange={(event) => setSearch(event.target.value)} />
                    </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
                    <RefreshCw className="mr-2 h-4 w-4" /> Actualizar
                </Button>
            </div>

            <Card>
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-end">
                    <div className="flex-1">
                        <p className="text-sm font-semibold">Excepción administrativa para un correo ya purgado</p>
                        <p className="text-xs text-muted-foreground">Autoriza una sola nueva solicitud; el correo no se guarda otra vez en el registro antifraude.</p>
                    </div>
                    <div className="w-full sm:w-56">
                        <Input
                            type="email"
                            placeholder="Correo del negocio"
                            value={overrideEmail}
                            onChange={(event) => setOverrideEmail(event.target.value.trim())}
                        />
                    </div>
                    <Button
                        variant="outline"
                        disabled={!overrideEmail.includes("@") || overrideMutation.isPending}
                        onClick={() => overrideMutation.mutate()}
                    >
                        {overrideMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Autorizar nueva alta
                    </Button>
                </CardContent>
            </Card>

            {query.error ? (
                <Card><CardContent className="py-8 text-sm text-destructive">{query.error instanceof Error ? query.error.message : String(query.error)}</CardContent></Card>
            ) : rows.length === 0 ? (
                <Card><CardContent className="py-10 text-center text-muted-foreground">No hay pruebas que coincidan con el filtro.</CardContent></Card>
            ) : (
                <Card>
                    <CardContent className="overflow-x-auto pt-6">
                        <Table>
                            <TableHeader><TableRow>
                                <TableHead>Negocio</TableHead>
                                <TableHead>Etapa</TableHead>
                                <TableHead>Progreso</TableHead>
                                <TableHead>Fecha límite</TableHead>
                                <TableHead>Pago</TableHead>
                                <TableHead>Riesgo</TableHead>
                                <TableHead className="text-right">Acciones</TableHead>
                            </TableRow></TableHeader>
                            <TableBody>
                                {rows.map((row) => {
                                    const due = row.trialStartedAt ? row.trialEndsAt : row.onboardingDueAt;
                                    const duePassed = Boolean(due && new Date(due).getTime() <= Date.now());
                                    const risky = duePassed || ["payment_due", "expired", "cleanup_pending"].includes(row.status);
                                    const paymentStatus = String(row.latestCheckout?.status ?? "Sin checkout");
                                    return (
                                        <TableRow key={row.organizationId} className="cursor-pointer" onClick={() => setSelectedId(row.organizationId)}>
                                            <TableCell><p className="font-medium">{row.organizationName}</p><p className="text-xs text-muted-foreground">{row.adminEmail}</p></TableCell>
                                            <TableCell><Badge variant={risky ? "destructive" : "secondary"}>{STATUS_LABELS[row.status]}</Badge></TableCell>
                                            <TableCell className="min-w-36"><Progress value={progressFor(row)} /><p className="mt-1 text-xs text-muted-foreground">{Math.round(progressFor(row))}% del reloj</p></TableCell>
                                            <TableCell className="whitespace-nowrap">{formatDateTime(due ?? row.paymentGraceEndsAt)}</TableCell>
                                            <TableCell className="text-xs">{paymentStatus}</TableCell>
                                            <TableCell>{risky ? <span className="flex items-center gap-1 text-xs font-semibold text-destructive"><AlertTriangle className="h-3.5 w-3.5" /> Riesgo de limpieza</span> : "—"}</TableCell>
                                            <TableCell>
                                                <div className="flex justify-end gap-1" onClick={(event) => event.stopPropagation()}>
                                                    {row.projectId ? (
                                                        <Button size="icon" variant="ghost" title="Ver onboarding" asChild>
                                                            <Link to={onboardingProjectPath(row.projectId)}>
                                                                <ExternalLink className="h-4 w-4" />
                                                            </Link>
                                                        </Button>
                                                    ) : (
                                                        <Button size="icon" variant="ghost" disabled title="Todavía no tiene configuración inicial">
                                                            <ExternalLink className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                    {row.chatwootConfigured ? (
                                                        <Button size="icon" variant="ghost" title="Entrar como administrador" asChild>
                                                            <Link to={`/admin/organizations/${row.organizationId}/dashboard`} state={{ organizationName: row.organizationName }}>
                                                                <LayoutDashboard className="h-4 w-4" />
                                                            </Link>
                                                        </Button>
                                                    ) : (
                                                        <Button size="icon" variant="ghost" disabled title="Activa Chatwoot primero para poder entrar como administrador">
                                                            <LayoutDashboard className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                    {row.status === "onboarding" && !duePassed && <Button size="sm" variant="outline" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ action: "extend", row })}><TimerReset className="mr-1 h-3.5 w-3.5" /> +24 h</Button>}
                                                    {row.status === "activation_pending" && <Button size="sm" variant="outline" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ action: "retry", row })}><RotateCcw className="mr-1 h-3.5 w-3.5" /> Reintentar</Button>}
                                                    {duePassed && !row.trialStartedAt && !["converted", "cleanup_pending"].includes(row.status) && <Button size="sm" variant="outline" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ action: "reactivate", row })}><RotateCcw className="mr-1 h-3.5 w-3.5" /> Reactivar</Button>}
                                                    {!["converted", "payment_review"].includes(row.status) && <Button size="icon" variant="ghost" className="text-destructive" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ action: "purge", row })} aria-label="Purgar prueba"><Trash2 className="h-4 w-4" /></Button>}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}
            {(() => {
                const selected = (query.data ?? []).find((item) => item.organizationId === selectedId) ?? null;
                return (
                    <TrialDetailSheet
                        row={selected}
                        statusLabel={selected ? STATUS_LABELS[selected.status] : ""}
                        onOpenChange={(open) => { if (!open) setSelectedId(null); }}
                        onChanged={() => void queryClient.invalidateQueries({ queryKey })}
                    />
                );
            })()}
        </div>
    );
};

export default TrialsTab;
