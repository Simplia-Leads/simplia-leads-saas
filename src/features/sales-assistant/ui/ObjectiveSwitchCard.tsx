import { useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { onboardingBreApiClient } from '@/features/onboarding-bre/infrastructure/OnboardingBreApiClient';

type OperationalObjective = 'appointments' | 'meetings';

const OBJECTIVE_LABEL: Record<OperationalObjective, string> = {
    appointments: 'Citas',
    meetings: 'Reuniones',
};

const CONFIRM_WORD = 'CAMBIAR';

export interface ObjectiveSwitchCardProps {
    projectId: string;
    objective: OperationalObjective;
    onChanged: () => void;
}

// Cambiar el objetivo operativo de un negocio YA activo estuvo, hasta ahora,
// documentado como "inmutable por diseño" — pero la infraestructura para
// hacerlo (invalidación en cascada de sedes/agenda/campos del lead/estilo/
// prompt/matcher + re-apunte del webhook de Chatwoot entre citas y reuniones)
// ya existe y ya corre en producción dentro de save_operational_objective;
// solo faltaba exponerla de forma segura y guiada en vez de dejarla
// alcanzable en silencio por la URL vieja del wizard de onboarding.
export const ObjectiveSwitchCard = ({ projectId, objective, onChanged }: ObjectiveSwitchCardProps) => {
    const [open, setOpen] = useState(false);
    const [confirmText, setConfirmText] = useState('');
    const [saving, setSaving] = useState(false);

    const nextObjective: OperationalObjective = objective === 'appointments' ? 'meetings' : 'appointments';
    const canConfirm = confirmText.trim().toUpperCase() === CONFIRM_WORD;

    const handleConfirm = async () => {
        setSaving(true);
        try {
            await onboardingBreApiClient.saveOperationalObjective({ projectId, objective: nextObjective });
            toast.success(
                `Objetivo cambiado a ${OBJECTIVE_LABEL[nextObjective]}. El asistente quedó desactivado — completa Sedes/Agenda/Campos del lead/Estilo para el nuevo objetivo en las demás pestañas y publica de nuevo antes de reactivarlo.`,
            );
            setOpen(false);
            setConfirmText('');
            onChanged();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'No se pudo cambiar el objetivo operativo.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="border-destructive/40">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <RefreshCw className="h-5 w-5" />
                    Objetivo operativo
                </CardTitle>
                <CardDescription>
                    Tu asistente está configurado para <span className="font-medium">{OBJECTIVE_LABEL[objective]}</span>.
                    Cambiarlo borra Sedes, Agenda, Campos del lead, Estilo y el prompt/matcher publicados — Catálogo,
                    Preguntas filtro, Datos internos y el contexto analizado del negocio NO se tocan. El asistente se
                    apaga automáticamente hasta que completes la configuración del nuevo objetivo y publiques de nuevo.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <AlertDialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setConfirmText(''); }}>
                    <AlertDialogTrigger asChild>
                        <Button variant="outline" className="border-destructive text-destructive hover:bg-destructive/10">
                            Cambiar a {OBJECTIVE_LABEL[nextObjective]}
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle className="flex items-center gap-2">
                                <AlertTriangle className="h-5 w-5 text-destructive" />
                                Cambiar objetivo a {OBJECTIVE_LABEL[nextObjective]}
                            </AlertDialogTitle>
                            <AlertDialogDescription asChild>
                                <div className="space-y-3 text-sm">
                                    <p>Esto va a:</p>
                                    <ul className="list-disc space-y-1 pl-5">
                                        <li>Borrar Sedes, Agenda, Campos del lead y Estilo configurados para {OBJECTIVE_LABEL[objective]}.</li>
                                        <li>Borrar el prompt y el matcher publicados — el asistente no tendrá una versión válida hasta que generes y publiques una nueva.</li>
                                        <li><span className="font-medium text-foreground">Apagar el asistente</span> de inmediato; no volverá a responder hasta que lo reactives a mano.</li>
                                        <li>Re-apuntar la conexión con Chatwoot al flujo de {OBJECTIVE_LABEL[nextObjective].toLowerCase()}.</li>
                                    </ul>
                                    <p>Catálogo, Preguntas filtro, Datos internos y el contexto analizado del negocio no se borran.</p>
                                    <div className="space-y-2 pt-2">
                                        <Label htmlFor="objective-confirm-word">
                                            Escribe <span className="font-mono font-semibold">{CONFIRM_WORD}</span> para confirmar
                                        </Label>
                                        <Input
                                            id="objective-confirm-word"
                                            value={confirmText}
                                            onChange={(event) => setConfirmText(event.target.value)}
                                            disabled={saving}
                                            autoComplete="off"
                                        />
                                    </div>
                                </div>
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
                            <AlertDialogAction
                                disabled={!canConfirm || saving}
                                onClick={(event) => {
                                    event.preventDefault();
                                    void handleConfirm();
                                }}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Cambiar objetivo
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </CardContent>
        </Card>
    );
};
