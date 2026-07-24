import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DEFAULT_TAG_CONFIG, type TagConfig } from '@/domain/dashboard';
import { dashboardSettingsRepository } from '@/infrastructure/settings/DashboardSettingsRepository';
import { chatwootRepository } from '@/infrastructure/chatwoot/ChatwootRepository';
import { TagConfigDialog } from '@/features/dashboard/components/TagConfigDialog';
import { formatBusinessLabel } from '@/lib/displayCopy';

const CATEGORY_SUMMARY: Array<{ key: keyof Pick<TagConfig, 'sqlTags' | 'appointmentTags' | 'saleTags' | 'unqualifiedTags'>; label: string }> = [
    { key: 'sqlTags', label: 'Leads calificados (SQL)' },
    { key: 'appointmentTags', label: 'Citas' },
    { key: 'saleTags', label: 'Ventas' },
    { key: 'unqualifiedTags', label: 'No aplica' },
];

export const PreferencesSection = () => {
    const [tagSettings, setTagSettings] = useState<TagConfig>(DEFAULT_TAG_CONFIG);
    const [labels, setLabels] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            // Misma fuente que el dashboard: settings en cw.dashboard_tag_settings + labels de Chatwoot.
            const [savedSettings, availableLabels] = await Promise.all([
                dashboardSettingsRepository.loadTagSettings(),
                chatwootRepository.fetchLabels().catch(() => [] as string[]),
            ]);
            if (savedSettings) setTagSettings(savedSettings);
            setLabels(availableLabels);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cargar la configuración del embudo.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleSave = async (config: TagConfig) => {
        await dashboardSettingsRepository.saveTagSettings(config);
        setTagSettings(config);
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>Embudo comercial</CardTitle>
                    <CardDescription>
                        Define qué estados de conversación cuentan como lead calificado, cita, venta o no aplica.
                        Es la misma configuración que ves en el Dashboard.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {loading ? (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Cargando configuración...
                        </div>
                    ) : (
                        <>
                            {error && <p className="text-sm text-destructive">{error}</p>}
                            <div className="space-y-3">
                                {CATEGORY_SUMMARY.map(({ key, label }) => (
                                    <div key={key} className="flex flex-wrap items-center gap-2">
                                        <span className="w-full text-sm font-medium sm:w-56">{label}</span>
                                        {tagSettings[key].length === 0 ? (
                                            <span className="text-sm italic text-muted-foreground">Sin estados asignados</span>
                                        ) : (
                                            tagSettings[key].map((tag) => (
                                                <Badge key={tag} variant="secondary">{formatBusinessLabel(tag)}</Badge>
                                            ))
                                        )}
                                    </div>
                                ))}
                            </div>
                            <TagConfigDialog
                                availableLabels={labels}
                                config={tagSettings}
                                onSave={handleSave}
                            />
                            {labels.length === 0 && !error && (
                                <p className="text-xs text-muted-foreground">
                                    Los estados disponibles se cargan desde tu cuenta conectada. Si no ves opciones,
                                    tu conexión aún no está activa o no hay estados creados.
                                </p>
                            )}
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
};
