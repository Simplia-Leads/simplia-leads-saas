import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { ObjectiveOptionCards } from '@/shared/ui/onboarding/ObjectiveOptions';
import { onboardingProjectPath } from '@/shared/navigation/routes';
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
}

// Cambiar el objetivo operativo de un negocio YA activo estuvo, hasta ahora,
// documentado como "inmutable por diseño" — pero la infraestructura para
// hacerlo (invalidación en cascada de sedes/agenda/prompt/matcher + re-apunte
// del webhook de Chatwoot entre citas y reuniones; desde 2026-10-26 los datos
// del lead se conservan, ver invalidateFromAgenda)
// ya existe y ya corre en producción dentro de save_operational_objective;
// solo faltaba exponerla de forma segura y guiada en vez de dejarla
// alcanzable en silencio por la URL vieja del wizard de onboarding.
export const ObjectiveSwitchCard = ({ projectId, objective }: ObjectiveSwitchCardProps) => {
    const navigate = useNavigate();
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
                `Objetivo cambiado a ${OBJECTIVE_LABEL[nextObjective]}. Te llevamos a la configuración inicial para completar los datos del nuevo objetivo y generar la versión nueva.`,
            );
            setOpen(false);
            setConfirmText('');
            // Hay que salir de esta página, no refrescarla: el cambio de objetivo
            // deja `bre.projects.operational_completed_at` en null (cadena
            // invalidateFromObjective -> ... -> invalidateGeneratedArtifacts), y el
            // guard de TODAS las acciones de ajustes exige ese campo — así que
            // Asistente de Ventas queda en 409 ("el bot aún no ha sido generado")
            // hasta que se vuelva a generar. El wizard es el único flujo que pide
            // los datos que faltan según el objetivo nuevo y regenera el prompt, y
            // save_operational_objective ya dejó el proyecto posicionado en el paso
            // correcto (`current_step` = locations para citas, agenda para reuniones).
            navigate(onboardingProjectPath(projectId));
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
                    Cambiarlo borra Sedes, Agenda y el prompt publicado — Catálogo, Preguntas filtro, Datos del
                    lead, Estilo, Tus números de venta y el análisis de tu negocio NO se tocan. El asistente se apaga
                    y te llevamos a la configuración inicial para completar los datos del nuevo objetivo y generar la
                    versión nueva; esta pantalla vuelve a estar disponible cuando el asistente esté generado otra vez.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {/* Las mismas tarjetas que «Qué quieres lograr» del onboarding: elegir la otra abre la confirmación. */}
                <ObjectiveOptionCards value={objective} onSelect={(next) => { if (next !== objective) setOpen(true); }} />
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
                                        <li>Borrar Sedes y Agenda configuradas para {OBJECTIVE_LABEL[objective]}. Los datos del lead y el estilo se conservan{nextObjective === 'meetings' ? ' (correo y ciudad pasan a ser obligatorios para enviar la invitación)' : ''}.</li>
                                        <li>Borrar el prompt publicado — el asistente no tendrá una versión válida hasta que generes y publiques una nueva.</li>
                                        <li><span className="font-medium text-foreground">Apagar el asistente</span> de inmediato; no volverá a responder hasta que lo reactives a mano.</li>
                                        <li>Conectar la bandeja de conversaciones al flujo de {OBJECTIVE_LABEL[nextObjective].toLowerCase()}.</li>
                                        <li><span className="font-medium text-foreground">Llevarte a la configuración inicial</span>, que te irá pidiendo los datos que faltan para {OBJECTIVE_LABEL[nextObjective].toLowerCase()} y termina en el paso de generar la versión nueva.</li>
                                    </ul>
                                    <p>Catálogo, Preguntas filtro, Datos del lead, Estilo, Tus números de venta y el análisis de tu negocio no se borran.</p>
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
