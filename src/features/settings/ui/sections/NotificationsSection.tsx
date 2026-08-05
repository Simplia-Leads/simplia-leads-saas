import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/useAuth';
import {
    fetchNotificationSettings,
    saveNotificationSettings,
} from '@/infrastructure/supabase/OrganizationSettingsClient';

export const NotificationsSection = () => {
    const { organizationId } = useAuth();
    const [errorEmail, setErrorEmail] = useState('');
    const [doubtsEmail, setDoubtsEmail] = useState('');
    const [cancellationEmail, setCancellationEmail] = useState('');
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
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>Avisos del asistente</CardTitle>
                    <CardDescription>
                        Define a qué correo del negocio llega cada aviso del asistente. Puedes usar el mismo
                        correo para los tres. Los avisos se envían desde el Gmail de tu negocio.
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
                            <div className="space-y-1">
                                <Label htmlFor="notif-error">Errores del asistente</Label>
                                <Input
                                    id="notif-error"
                                    type="email"
                                    placeholder="soporte@tunegocio.com"
                                    value={errorEmail}
                                    onChange={(e) => setErrorEmail(e.target.value)}
                                />
                                <p className="text-xs text-muted-foreground">Cuando el asistente no pudo procesar un mensaje entrante.</p>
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
        </div>
    );
};
