import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability, type InternalCapability } from "@/domain/auth/internalPermissions";
import {
    BREAK_GLASS_ELIGIBLE_CAPABILITIES,
    listAllBreakGlassGrants,
    listMyBreakGlassGrants,
    requestBreakGlassAccess,
    reviewBreakGlassGrant,
    revokeBreakGlassGrant,
    type BreakGlassGrantAdminRow,
} from "@/infrastructure/supabase/InternalAdminClient";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";

const CAPABILITY_LABELS: Record<InternalCapability, string> = {
    manage_internal_staff: "Gestionar personal interno",
    view_audit_log: "Ver auditoría",
    manage_clients: "Gestionar clientes",
    edit_clients_commercial: "Editar condiciones comerciales",
    manage_finance: "Gestionar finanzas",
    manage_plans: "Gestionar planes",
    manage_discounts: "Gestionar descuentos",
    manage_operations: "Gestionar operaciones",
    manage_support: "Gestionar soporte",
    agent_support: "Atender tickets de soporte",
    manage_marketing: "Gestionar marketing",
    operate_marketing: "Operar marketing",
    approve_marketing_campaign: "Aprobar campañas de marketing",
    view_analytics: "Ver analítica",
    approve_critical_action: "Aprobar acciones críticas",
    manage_partners: "Gestionar partners",
    manage_legal_documents: "Editar los textos legales",
};

const formatDateTime = (value: string) => new Date(value).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" });

const grantStatus = (grant: { revoked_at: string | null; expires_at: string }): { label: string; variant: "default" | "secondary" | "destructive" | "outline" } => {
    if (grant.revoked_at) return { label: "Revocada", variant: "destructive" };
    if (new Date(grant.expires_at).getTime() < Date.now()) return { label: "Vencida", variant: "outline" };
    return { label: "Activa", variant: "default" };
};

const RequestAccessDialog = ({ open, onOpenChange, onRequested }: { open: boolean; onOpenChange: (open: boolean) => void; onRequested: () => void }) => {
    const [capability, setCapability] = useState<InternalCapability>(BREAK_GLASS_ELIGIBLE_CAPABILITIES[0]);
    const [reason, setReason] = useState("");
    const [durationMinutes, setDurationMinutes] = useState("30");
    const [awaitingStepUp, setAwaitingStepUp] = useState(false);

    const mutation = useMutation({
        mutationFn: (stepUpChallengeId: string) => requestBreakGlassAccess(capability, reason.trim(), stepUpChallengeId, Number(durationMinutes) || 30),
        onSuccess: (result) => {
            toast.success(`Acceso de emergencia activado hasta las ${formatDateTime(result.expiresAt)}. Se notificó de inmediato.`);
            setReason("");
            onOpenChange(false);
            onRequested();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo activar el acceso de emergencia."),
    });

    const canSubmit = reason.trim().length >= 10;

    return (
        <>
            <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Solicitar acceso de emergencia</DialogTitle>
                        <DialogDescription>
                            Se activa de inmediato, sin aprobación previa, por máximo 30 minutos. Se notifica al instante al propietario,
                            seguridad y auditoría, y queda pendiente de revisión posterior. Úsalo solo cuando de verdad no puedas esperar
                            una aprobación normal.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label>Capacidad</Label>
                            <Select value={capability} onValueChange={(value) => setCapability(value as InternalCapability)} disabled={mutation.isPending}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {BREAK_GLASS_ELIGIBLE_CAPABILITIES.map((cap) => (
                                        <SelectItem key={cap} value={cap}>{CAPABILITY_LABELS[cap]}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="bg-duration">Duración (minutos, máximo 30)</Label>
                            <Input
                                id="bg-duration"
                                type="number"
                                min="1"
                                max="30"
                                value={durationMinutes}
                                onChange={(event) => setDurationMinutes(event.target.value)}
                                disabled={mutation.isPending}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="bg-reason">Motivo de la emergencia</Label>
                            <Textarea
                                id="bg-reason"
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                placeholder="Qué pasó y por qué no puede esperar una aprobación normal (mínimo 10 caracteres)"
                                disabled={mutation.isPending}
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                        <Button variant="destructive" disabled={!canSubmit || mutation.isPending} onClick={() => setAwaitingStepUp(true)}>
                            {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldAlert className="mr-2 h-4 w-4" />}
                            Activar ahora
                        </Button>
                    </DialogFooter>
                </DialogContent>
                {awaitingStepUp && (
                    <StepUpDialog
                        open={awaitingStepUp}
                        onOpenChange={setAwaitingStepUp}
                        title="Confirmar acceso de emergencia"
                        description="Ingresa tu código 2FA para activar este acceso ahora mismo."
                        target={{ actionType: "request_break_glass_access", resourceType: "internal_staff", payload: { capability } }}
                        onVerified={(challengeId) => mutation.mutate(challengeId)}
                    />
                )}
            </Dialog>
        </>
    );
};

const ReviewDialog = ({ grant, onOpenChange, onReviewed }: { grant: BreakGlassGrantAdminRow | null; onOpenChange: (open: boolean) => void; onReviewed: () => void }) => {
    const [notes, setNotes] = useState("");
    const mutation = useMutation({
        mutationFn: () => reviewBreakGlassGrant((grant as BreakGlassGrantAdminRow).id, notes.trim()),
        onSuccess: () => {
            toast.success("Revisión registrada.");
            setNotes("");
            onOpenChange(false);
            onReviewed();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo registrar la revisión."),
    });
    if (!grant) return null;
    return (
        <Dialog open onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Revisar acceso de emergencia</DialogTitle>
                    <DialogDescription>
                        {grant.userEmail} — {CAPABILITY_LABELS[grant.capability]} — "{grant.reason}"
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-2">
                    <Label htmlFor="bg-review-notes">Notas de la revisión</Label>
                    <Textarea id="bg-review-notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Qué se verificó (mínimo 4 caracteres)" disabled={mutation.isPending} />
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button disabled={notes.trim().length < 4 || mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Registrar revisión
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

/**
 * "Seguridad → Acceso de emergencia" (Fase F, break-glass). Autoservicio
 * para cualquier platform_admin (activar acceso propio); listar TODAS las
 * concesiones y revisarlas exige view_audit_log; revocar anticipadamente
 * exige manage_internal_staff.
 */
export const BreakGlassPanel = () => {
    const { internalRoles } = useAuth();
    const canReview = hasInternalCapability(internalRoles, "view_audit_log");
    const canRevoke = hasInternalCapability(internalRoles, "manage_internal_staff");
    const queryClient = useQueryClient();
    const [requestOpen, setRequestOpen] = useState(false);
    const [reviewTarget, setReviewTarget] = useState<BreakGlassGrantAdminRow | null>(null);

    const myGrants = useQuery({ queryKey: ["admin", "break-glass", "mine"], queryFn: listMyBreakGlassGrants });
    const allGrants = useQuery({ queryKey: ["admin", "break-glass", "all"], queryFn: listAllBreakGlassGrants, enabled: canReview });

    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: ["admin", "break-glass"] });
    };

    const revokeMutation = useMutation({
        mutationFn: (grantId: string) => revokeBreakGlassGrant(grantId, "Revocada manualmente desde Seguridad."),
        onSuccess: () => { toast.success("Acceso revocado."); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo revocar."),
    });

    const activeMine = (myGrants.data?.grants ?? []).filter((g) => !g.revoked_at && new Date(g.expires_at).getTime() > Date.now());

    return (
        <div className="space-y-4">
            <Card>
                <CardHeader className="flex flex-row items-start justify-between gap-4">
                    <div>
                        <CardTitle className="text-lg">Acceso de emergencia (break-glass)</CardTitle>
                        <CardDescription>
                            Autoconcédete una capacidad puntual por hasta 30 minutos, sin esperar aprobación — solo para emergencias reales.
                            Nunca disponible para gestionar personal interno, aprobar acciones críticas ni ver auditoría.
                        </CardDescription>
                    </div>
                    <Button variant="destructive" onClick={() => setRequestOpen(true)}>
                        <ShieldAlert className="mr-2 h-4 w-4" /> Activar acceso
                    </Button>
                </CardHeader>
                <CardContent>
                    {activeMine.length > 0 && (
                        <Alert className="mb-4">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertDescription className="text-sm">
                                Tienes {activeMine.length} acceso(s) de emergencia activo(s) ahora mismo: {activeMine.map((g) => `${CAPABILITY_LABELS[g.capability]} (hasta ${formatDateTime(g.expires_at)})`).join(", ")}.
                            </AlertDescription>
                        </Alert>
                    )}
                    <p className="mb-2 text-sm font-medium">Mi historial</p>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Capacidad</TableHead>
                                <TableHead>Motivo</TableHead>
                                <TableHead>Vigencia</TableHead>
                                <TableHead>Estado</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {(myGrants.data?.grants.length ?? 0) === 0 && (
                                <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground">Nunca has usado acceso de emergencia.</TableCell></TableRow>
                            )}
                            {myGrants.data?.grants.map((grant) => {
                                const status = grantStatus(grant);
                                return (
                                    <TableRow key={grant.id}>
                                        <TableCell>{CAPABILITY_LABELS[grant.capability]}</TableCell>
                                        <TableCell className="max-w-xs text-sm">{grant.reason}</TableCell>
                                        <TableCell className="text-xs">{formatDateTime(grant.started_at)} – {formatDateTime(grant.expires_at)}</TableCell>
                                        <TableCell><Badge variant={status.variant} className="text-[10px]">{status.label}</Badge></TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            {canReview && (
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">Revisión de accesos de emergencia (todo el equipo)</CardTitle>
                        <CardDescription>Cada concesión de cualquier persona queda aquí hasta que alguien la marque revisada.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Quién</TableHead>
                                    <TableHead>Capacidad</TableHead>
                                    <TableHead>Motivo</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead>Revisión</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {(allGrants.data?.grants.length ?? 0) === 0 && (
                                    <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">No hay accesos de emergencia registrados.</TableCell></TableRow>
                                )}
                                {allGrants.data?.grants.map((grant) => {
                                    const status = grantStatus(grant);
                                    const isActive = status.label === "Activa";
                                    return (
                                        <TableRow key={grant.id}>
                                            <TableCell className="text-sm">{grant.userDisplayName || grant.userEmail}</TableCell>
                                            <TableCell>{CAPABILITY_LABELS[grant.capability]}</TableCell>
                                            <TableCell className="max-w-xs text-sm">{grant.reason}</TableCell>
                                            <TableCell><Badge variant={status.variant} className="text-[10px]">{status.label}</Badge></TableCell>
                                            <TableCell className="text-xs">
                                                {grant.reviewed_at ? `Revisada ${formatDateTime(grant.reviewed_at)}` : "Pendiente"}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex justify-end gap-1">
                                                    {isActive && canRevoke && (
                                                        <Button size="sm" variant="ghost" className="text-destructive" disabled={revokeMutation.isPending} onClick={() => revokeMutation.mutate(grant.id)}>
                                                            Revocar
                                                        </Button>
                                                    )}
                                                    {!grant.reviewed_at && (
                                                        <Button size="sm" variant="outline" onClick={() => setReviewTarget(grant)}>
                                                            Revisar
                                                        </Button>
                                                    )}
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

            <RequestAccessDialog open={requestOpen} onOpenChange={setRequestOpen} onRequested={refresh} />
            <ReviewDialog grant={reviewTarget} onOpenChange={(open) => { if (!open) setReviewTarget(null); }} onReviewed={refresh} />
        </div>
    );
};
