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
    type OrganizationNotificationSettings,
} from '@/infrastructure/supabase/OrganizationSettingsClient';

const DEFAULT_SETTINGS: OrganizationNotificationSettings = {
    botEventsEmail: null,
    notifyAppointments: true,
    notifyDoubts: true,
};

export const NotificationsSection = () => {
    const { organizationId } = useAuth();
    const [settings, setSettings] = useState<OrganizationNotificationSettings>(DEFAULT_SETTINGS);
    const [email, setEmail] = useState('');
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
                setSettings(saved);
                setEmail(saved.botEventsEmail ?? '');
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
            const next: OrganizationNotificationSettings = {
                ...settings,
                botEventsEmail: email.trim() || null,
            };
            await saveNotificationSettings(organizationId, next);
            setSettings(next);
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
                    <CardTitle>Avisos del bot</CardTitle>
                    <CardDescription>
                        Correo del negocio al que llegan los avisos generados por el asistente
                        (cita agendada, lead con dudas).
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
                                <Label htmlFor="bot-events-email">Correo de notificaciones</Label>
                                <Input
                                    id="bot-events-email"
                                    type="email"
                                    placeholder="notificaciones@tunegocio.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            </div>
                            <div className="flex items-center justify-between rounded-lg border p-3">
                                <div>
                                    <p className="text-sm font-medium">Citas agendadas</p>
                                    <p className="text-xs text-muted-foreground">Aviso cuando el bot agenda una cita o reunión.</p>
                                </div>
                                <Switch
                                    checked={settings.notifyAppointments}
                                    onCheckedChange={(checked) =>
                                        setSettings((prev) => ({ ...prev, notifyAppointments: checked }))
                                    }
                                />
                            </div>
                            <div className="flex items-center justify-between rounded-lg border p-3">
                                <div>
                                    <p className="text-sm font-medium">Leads con dudas</p>
                                    <p className="text-xs text-muted-foreground">Aviso cuando un lead necesita atención humana.</p>
                                </div>
                                <Switch
                                    checked={settings.notifyDoubts}
                                    onCheckedChange={(checked) =>
                                        setSettings((prev) => ({ ...prev, notifyDoubts: checked }))
                                    }
                                />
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
