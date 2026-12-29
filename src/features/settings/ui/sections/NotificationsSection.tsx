import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/context/useAuth';
import {
    fetchNotificationSettings,
    saveNotificationSettings,
} from '@/infrastructure/supabase/OrganizationSettingsClient';
import { AttendReminderCard } from './AttendReminderCard';
import { AdvisorAssignmentNoticeCard } from './AdvisorAssignmentNoticeCard';
import { SectionModuleContent, SectionModules } from '@/shared/ui/navigation/SectionModules';
import { useModuleParam } from '@/shared/navigation/useModuleParam';
import { moduleIds, NOTIFICATION_MODULES } from '../../model/settingsModules';

export const NotificationsSection = () => {
    const { organizationId } = useAuth();
    // Un módulo por aviso (2026-12-28): cada uno se guarda por su cuenta, así que verlos de a uno no pierde nada.
    const [activeModule, setActiveModule] = useModuleParam(moduleIds(NOTIFICATION_MODULES));
    const [errorEmail, setErrorEmail] = useState('');
    const [doubtsEmail, setDoubtsEmail] = useState('');
    const [cancellationEmail, setCancellationEmail] = useState('');
    const [copyBusinessOnHandoff, setCopyBusinessOnHandoff] = useState(true);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const load = useCallback(async () => {
        if (!organizationId) return;
        setLoading(true);
        setMessage(null);
        try {
            const saved = await fetchNotificationSettings(organizationId);
            if (saved) {
                setErrorEmail(saved.errorEmail ?? '');
                setDoubtsEmail(saved.doubtsEmail ?? '');
                setCancellationEmail(saved.cancellationEmail ?? '');
                setCopyBusinessOnHandoff(saved.copyBusinessOnHandoff !== false);
            }
        } catch (err) {
            setMessage({
                type: 'error',
                text: err instanceof Error ? err.message : 'No se pudo cargar la configuración de notificaciones.',
            });
        } finally {
            setLoading(false);
        }
    }, [organizationId]);

    useEffect(() => {
        void load();
    }, [load]);

    const handleSave = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!organizationId) return;
        setMessage(null);
        setSaving(true);
        try {
            await saveNotificationSettings(organizationId, {
                errorEmail: errorEmail.trim() || null,
                doubtsEmail: doubtsEmail.trim() || null,
                cancellationEmail: cancellationEmail.trim() || null,
                copyBusinessOnHandoff,
            });
            setMessage({ type: 'success', text: 'Notificaciones guardadas.' });
        } catch (err) {
            setMessage({
                type: 'error',
                text: err instanceof Error ? err.message : 'No se pudo guardar la configuración.',
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <SectionModules
            title="Notificaciones"
            description="A quién le llega cada aviso del asistente y del equipo. Cada tema se guarda por separado."
            modules={NOTIFICATION_MODULES}
            value={activeModule}
            onValueChange={setActiveModule}
        >
            <SectionModuleContent value="avisos">
                <Card>
                    <CardHeader>
                        <CardTitle>Avisos del asistente</CardTitle>
                        <CardDescription>
                            Define a qué correo del negocio llega cada aviso del asistente. Puedes usar el mismo
                            correo para los tres. Si el lead tiene un asesor asignado, el aviso le llega también a él,
                            y a ningún otro asesor del equipo.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {loading ? (
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Cargando...
                            </div>
                        ) : (
                            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
                                <div className="space-y-1">
                                    <Label htmlFor="notif-doubts">Leads con dudas / piden asesor</Label>
                                    <Input
                                        id="notif-doubts"
                                        type="email"
                                        placeholder="ventas@tunegocio.com"
                                        value={doubtsEmail}
                                        onChange={(e) => setDoubtsEmail(e.target.value)}
                                    />
                                    <p className="text-xs text-muted-foreground">Cuando un lead necesita atención humana o pide un asesor.</p>
                                </div>
                                <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                                    <div className="space-y-1">
                                        <Label htmlFor="notif-copy-business">Enviar copia al negocio</Label>
                                        <p className="text-xs text-muted-foreground">
                                            Apagado, el aviso de un lead que pide una persona le llega solo a su asesor. Si el
                                            lead todavía no tiene asesor, le llega igual al negocio: nunca se queda sin avisar
                                            a nadie.
                                        </p>
                                    </div>
                                    <Switch
                                        id="notif-copy-business"
                                        checked={copyBusinessOnHandoff}
                                        onCheckedChange={setCopyBusinessOnHandoff}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="notif-error">Errores del asistente</Label>
                                    <Input
                                        id="notif-error"
                                        type="email"
                                        placeholder="soporte@tunegocio.com"
                                        value={errorEmail}
                                        onChange={(e) => setErrorEmail(e.target.value)}
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        Cuando el asistente no pudo responder a un cliente, o no pudo guardar una reserva. Le
                                        llega también al asesor del lead, porque alguien tiene que contestarle.
                                    </p>
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="notif-cancellation">Cancelaciones de cita/reunión</Label>
                                    <Input
                                        id="notif-cancellation"
                                        type="email"
                                        placeholder="agenda@tunegocio.com"
                                        value={cancellationEmail}
                                        onChange={(e) => setCancellationEmail(e.target.value)}
                                    />
                                    <p className="text-xs text-muted-foreground">Cuando un cliente cancela una cita o reunión.</p>
                                </div>
                                {message && (
                                    <p className={`text-sm ${message.type === 'success' ? 'text-green-600' : 'text-destructive'}`}>
                                        {message.text}
                                    </p>
                                )}
                                <Button type="submit" disabled={saving}>
                                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    Guardar notificaciones
                                </Button>
                            </form>
                        )}
                    </CardContent>
                </Card>
            </SectionModuleContent>

            <SectionModuleContent value="recordatorio">
                <AttendReminderCard />
            </SectionModuleContent>

            <SectionModuleContent value="aviso-asesor">
                <AdvisorAssignmentNoticeCard />
            </SectionModuleContent>

            <SectionModuleContent value="reportes">
                <Card>
                    <CardHeader>
                        <CardTitle>Reportes programados</CardTitle>
                        <CardDescription>
                            Los reportes por correo se configuran desde la pestaña Reportes del Dashboard.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button asChild variant="outline">
                            <Link to="/">Ir al Dashboard</Link>
                        </Button>
                    </CardContent>
                </Card>
            </SectionModuleContent>
        </SectionModules>
    );
};
