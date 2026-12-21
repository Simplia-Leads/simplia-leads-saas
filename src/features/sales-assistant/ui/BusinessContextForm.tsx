import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CATEGORY_LABELS, editorValue, fieldLabel, valueToText } from '@/features/onboarding-bre/ui/shared/wizardShared';
import { ContextFieldCard } from '@/shared/ui/onboarding/ContextFieldCard';
import type { BotBusinessContextField, BotSettingsModuleKey } from '../domain/botSettings';

type SaveHandler = (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;

/**
 * «Datos del negocio»: todo lo que el scraper y tus respuestas dejaron como contexto del negocio, editable. Usa la
 * misma tarjeta que «Revisa lo que encontramos» del onboarding. Los cambios se juntan y se guardan de una vez como
 * borrador (un solo candidato, no uno por campo).
 */
export const BusinessContextForm = ({ fields, saving, onSave }: {
    fields: BotBusinessContextField[];
    saving: boolean;
    onSave: SaveHandler;
}) => {
    const [edits, setEdits] = useState<Record<string, string>>({});
    const groups = useMemo(() => fields.reduce<Record<string, BotBusinessContextField[]>>((result, field) => {
        result[field.category] = [...(result[field.category] || []), field];
        return result;
    }, {}), [fields]);
    const pendingKeys = Object.keys(edits);

    const submit = () => {
        const payloadFields = pendingKeys.map((fieldKey) => ({
            fieldKey,
            value: editorValue(fields.find((field) => field.key === fieldKey)?.value, edits[fieldKey]),
        }));
        void onSave('business_context', { fields: payloadFields }).then(() => setEdits({})).catch(() => undefined);
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Datos del negocio</CardTitle>
                <CardDescription>
                    Lo que encontramos de tu negocio en tu web y redes, y lo que tú confirmaste. Corrige lo que haga falta:
                    es la misma información que revisaste en «Revisa lo que encontramos» de la configuración inicial.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                {fields.length === 0 && <p className="text-sm text-muted-foreground">Todavía no hay datos del negocio para mostrar.</p>}
                {Object.entries(groups).map(([category, items]) => (
                    <section key={category} className="space-y-3">
                        <h3 className="text-base font-semibold text-[#071D4F]">{CATEGORY_LABELS[category] || category}</h3>
                        <div className="grid gap-3 lg:grid-cols-2">
                            {items.map((field) => (
                                <ContextFieldCard
                                    key={field.key}
                                    id={`business-context-${field.key}`}
                                    label={fieldLabel(field.key)}
                                    text={edits[field.key] ?? valueToText(field.value)}
                                    saveLabel="Aplicar cambio"
                                    badge={field.key in edits ? <Badge variant="outline" className="border-amber-400 text-amber-700">Sin guardar</Badge> : undefined}
                                    onSave={(text) => setEdits((current) => ({ ...current, [field.key]: text }))}
                                />
                            ))}
                        </div>
                    </section>
                ))}
                {fields.length > 0 && (
                    <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                        <Button type="button" className="min-h-11" disabled={saving || pendingKeys.length === 0} onClick={submit}>
                            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Guardar como borrador
                        </Button>
                        <p className="text-xs text-muted-foreground">
                            {pendingKeys.length === 0 ? 'Edita un dato para poder guardar.' : `${pendingKeys.length} ${pendingKeys.length === 1 ? 'dato' : 'datos'} con cambios.`}
                        </p>
                    </div>
                )}
            </CardContent>
        </Card>
    );
};
