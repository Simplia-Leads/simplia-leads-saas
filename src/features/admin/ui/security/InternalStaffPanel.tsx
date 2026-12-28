import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, ShieldOff, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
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
    DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability, type InternalRoleCode } from "@/domain/auth/internalPermissions";
import {
    assignInternalRole,
    createInternalStaff,
    deactivateInternalStaff,
    listInternalStaff,
    revokeInternalRole,
    type InternalStaffRow,
} from "@/infrastructure/supabase/InternalAdminClient";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";

const QUERY_KEY = ["admin", "internal-staff"];

interface RoleActionTarget {
    kind: "assign" | "revoke";
    userId: string;
    roleCode: InternalRoleCode;
}

/**
 * Gestión de personal interno de Simplia (Fases A-C del RBAC interno).
 *
 * Asignar/revocar un rol ya NO ejecuta directamente (Fase C): crea una
 * solicitud de aprobación que otra persona con capacidad
 * `approve_critical_action` (hoy solo platform_owner) debe aprobar desde
 * "Aprobaciones" — nunca el mismo solicitante. Por eso el gate aquí es la
 * capacidad `manage_internal_staff` (que `security_admin` también tiene,
 * como pide el documento), no `platform_owner` en exclusiva como en la Fase
 * A/B. Ver el comentario homólogo en supabase/functions/internal-admin-api/index.ts.
 */
export const InternalStaffPanel = () => {
    const { user, internalRoles } = useAuth();
    const canManageStaff = hasInternalCapability(internalRoles, "manage_internal_staff");
    const queryClient = useQueryClient();
    const [createOpen, setCreateOpen] = useState(false);
    const [email, setEmail] = useState("");
    const [displayName, setDisplayName] = useState("");
    const [roleToAssign, setRoleToAssign] = useState<Record<string, InternalRoleCode | "">>({});
    const [pendingRoleAction, setPendingRoleAction] = useState<RoleActionTarget | null>(null);
    const [pendingReason, setPendingReason] = useState("");
    const [stepUpOpen, setStepUpOpen] = useState(false);

    const query = useQuery({ queryKey: QUERY_KEY, queryFn: listInternalStaff });
    const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

    const create = useMutation({
        mutationFn: () => createInternalStaff(email.trim(), displayName.trim()),
        onSuccess: () => {
            toast.success("Usuario interno creado. Se le envió un correo para definir su contraseña.");
            setEmail("");
            setDisplayName("");
            setCreateOpen(false);
            void refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo crear el usuario."),
    });

    const deactivate = useMutation({
        mutationFn: (userId: string) => deactivateInternalStaff(userId),
        onSuccess: () => {
            toast.success("Usuario desactivado.");
            void refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo desactivar."),
    });

    const assign = useMutation({
        mutationFn: ({ userId, roleCode, stepUpChallengeId, reason }: RoleActionTarget & { stepUpChallengeId: string; reason: string }) =>
            assignInternalRole(userId, roleCode, stepUpChallengeId, reason),
        onSuccess: () => {
            toast.success("Solicitud enviada. Queda pendiente de aprobación por otra persona.");
            void refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo enviar la solicitud."),
    });

    const revoke = useMutation({
        mutationFn: ({ userId, roleCode, stepUpChallengeId, reason }: RoleActionTarget & { stepUpChallengeId: string; reason: string }) =>
            revokeInternalRole(userId, roleCode, stepUpChallengeId, reason),
        onSuccess: () => {
            toast.success("Solicitud enviada. Queda pendiente de aprobación por otra persona.");
            void refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo enviar la solicitud."),
    });

    const resetPendingAction = () => {
        setPendingRoleAction(null);
        setPendingReason("");
        setStepUpOpen(false);
    };

    const handleStepUpVerified = (challengeId: string) => {
        if (!pendingRoleAction) return;
        const { kind, userId, roleCode } = pendingRoleAction;
        if (kind === "assign") assign.mutate({ kind, userId, roleCode, stepUpChallengeId: challengeId, reason: pendingReason });
        else revoke.mutate({ kind, userId, roleCode, stepUpChallengeId: challengeId, reason: pendingReason });
        resetPendingAction();
    };

    const staff: InternalStaffRow[] = query.data?.staff ?? [];
    const roleCatalog = query.data?.roleCatalog ?? [];
    const roleLabel = (code: string) => roleCatalog.find((entry) => entry.code === code)?.label ?? code;

    return (
        <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                    <CardTitle className="text-lg">Usuarios internos</CardTitle>
                    <CardDescription>
                        Staff de Simplia con acceso a /admin y los roles finos que tiene asignados.
                    </CardDescription>
                </div>
                <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                    <DialogTrigger asChild>
                        <Button size="sm">
                            <UserPlus className="mr-2 h-4 w-4" /> Crear usuario
                        </Button>
                    </DialogTrigger>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Crear usuario interno</DialogTitle>
                            <DialogDescription>
                                Se crea la cuenta y se le envía un correo para que defina su propia contraseña.
                                Todavía sin roles: asígnalos después desde la tabla.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-3">
                            <div className="space-y-1">
                                <Label htmlFor="staff-email">Correo</Label>
                                <Input id="staff-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="persona@simpliaconsulting.com" />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="staff-name">Nombre (opcional)</Label>
                                <Input id="staff-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button disabled={create.isPending || !email.trim()} onClick={() => create.mutate()}>
                                {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Crear
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </CardHeader>
            <CardContent>
                {query.isLoading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
                    </div>
                )}
                {query.isError && (
                    <p className="text-sm text-destructive">
                        {query.error instanceof Error ? query.error.message : "No se pudo cargar el personal interno."}
                    </p>
                )}
                {!query.isLoading && !query.isError && (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Usuario</TableHead>
                                <TableHead>Roles</TableHead>
                                {canManageStaff && <TableHead>Asignar rol</TableHead>}
                                <TableHead className="text-right">Acciones</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {staff.map((row) => (
                                <TableRow key={row.userId}>
                                    <TableCell>
                                        <p className="font-medium">{row.displayName || row.email}</p>
                                        <p className="text-xs text-muted-foreground">{row.email}</p>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex flex-wrap gap-1">
                                            {row.roleCodes.length === 0 && (
                                                <span className="text-xs text-muted-foreground">Sin roles asignados</span>
                                            )}
                                            {row.roleCodes.map((code) => (
                                                <Badge key={code} variant="secondary" className="gap-1 text-[11px]">
                                                    {roleLabel(code)}
                                                    {canManageStaff && (
                                                        <button
                                                            type="button"
                                                            aria-label={`Revocar ${roleLabel(code)}`}
                                                            disabled={revoke.isPending}
                                                            onClick={() => setPendingRoleAction({ kind: "revoke", userId: row.userId, roleCode: code })}
                                                        >
                                                            <X className="h-3 w-3" />
                                                        </button>
                                                    )}
                                                </Badge>
                                            ))}
                                        </div>
                                    </TableCell>
                                    {canManageStaff && (
                                        <TableCell>
                                            <div className="flex items-center gap-2">
                                                <Select
                                                    value={roleToAssign[row.userId] ?? ""}
                                                    onValueChange={(value) => setRoleToAssign((prev) => ({ ...prev, [row.userId]: value as InternalRoleCode }))}
                                                >
                                                    <SelectTrigger className="h-8 w-[220px]">
                                                        <SelectValue placeholder="Elegir rol" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {roleCatalog
                                                            .filter((entry) => !row.roleCodes.includes(entry.code))
                                                            .map((entry) => (
                                                                <SelectItem key={entry.code} value={entry.code}>{entry.label}</SelectItem>
                                                            ))}
                                                    </SelectContent>
                                                </Select>
                                                <Button
                                                    size="icon"
                                                    variant="outline"
                                                    className="h-8 w-8 shrink-0"
                                                    disabled={!roleToAssign[row.userId] || assign.isPending}
                                                    onClick={() => {
                                                        const roleCode = roleToAssign[row.userId];
                                                        if (!roleCode) return;
                                                        setPendingRoleAction({ kind: "assign", userId: row.userId, roleCode });
                                                        setRoleToAssign((prev) => ({ ...prev, [row.userId]: "" }));
                                                    }}
                                                    aria-label="Asignar rol"
                                                >
                                                    <Plus className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </TableCell>
                                    )}
                                    <TableCell className="text-right">
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="text-destructive"
                                            disabled={deactivate.isPending || row.userId === user?.id}
                                            onClick={() => deactivate.mutate(row.userId)}
                                        >
                                            <ShieldOff className="mr-2 h-4 w-4" /> Desactivar
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
                {!canManageStaff && (
                    <p className="mt-4 text-xs text-muted-foreground">
                        Tu rol interno no puede solicitar cambios de rol para el personal interno.
                    </p>
                )}
            </CardContent>
            {pendingRoleAction && !stepUpOpen && (
                <Dialog open onOpenChange={(open) => { if (!open) resetPendingAction(); }}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>
                                {pendingRoleAction.kind === "assign" ? "Solicitar asignación de rol" : "Solicitar revocación de rol"}
                            </DialogTitle>
                            <DialogDescription>
                                {`Vas a solicitar ${pendingRoleAction.kind === "assign" ? "asignar" : "revocar"} el rol "${roleLabel(pendingRoleAction.roleCode)}". `}
                                Otra persona con permiso de aprobación deberá confirmarlo — nunca puedes aprobar tu propia solicitud.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-1">
                            <Label htmlFor="role-action-reason">Motivo (obligatorio)</Label>
                            <Textarea
                                id="role-action-reason"
                                value={pendingReason}
                                onChange={(event) => setPendingReason(event.target.value)}
                                placeholder="Explica por qué se necesita este cambio de rol."
                            />
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={resetPendingAction}>Cancelar</Button>
                            <Button disabled={pendingReason.trim().length < 4} onClick={() => setStepUpOpen(true)}>
                                Continuar
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
            {pendingRoleAction && stepUpOpen && (
                <StepUpDialog
                    open={stepUpOpen}
                    onOpenChange={(open) => { if (!open) resetPendingAction(); }}
                    title={pendingRoleAction.kind === "assign" ? "Confirmar solicitud de asignación" : "Confirmar solicitud de revocación"}
                    description={`Ingresa tu código 2FA para enviar la solicitud de ${pendingRoleAction.kind === "assign" ? "asignar" : "revocar"} el rol "${roleLabel(pendingRoleAction.roleCode)}".`}
                    target={{
                        actionType: pendingRoleAction.kind === "assign" ? "assign_internal_role" : "revoke_internal_role",
                        resourceType: "internal_staff",
                        resourceId: pendingRoleAction.userId,
                        payload: { roleCode: pendingRoleAction.roleCode },
                    }}
                    onVerified={handleStepUpVerified}
                />
            )}
        </Card>
    );
};
