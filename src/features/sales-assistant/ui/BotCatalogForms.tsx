import { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CATALOG_DEFAULT_LIMITS, validateCatalogItems, type CatalogItem } from '@/domain/bre/catalog';
import { emptyQualifyingTree, validateQualifyingTree, type QualifyingTree } from '@/domain/bre/qualifyingTree';
import { CatalogEditor } from '@/shared/ui/catalog/CatalogEditor';
import { QualifyingTreeEditor } from '@/shared/ui/qualifying/QualifyingTreeEditor';
import type { BotSettings, BotSettingsModuleKey } from '../domain/botSettings';

/**
 * Los dos módulos nuevos de Ajustes → Asistente de Ventas.
 *
 * Reutilizan los MISMOS editores que el onboarding (`shared/ui`) y la MISMA
 * validación del dominio, así que un negocio ve y valida exactamente igual venga
 * por donde venga. Lo único propio de Ajustes es que guardar aquí crea una
 * versión `candidate` que después alguien publica.
 *
 * La carga de documentos no se ofrece aquí: la subida necesita el `projectId`
 * del onboarding y su flujo de URL firmada. Desde Ajustes se editan las fichas,
 * que es lo que cambia a diario.
 */

interface ModuleFormProps {
    settings: BotSettings;
    saving: boolean;
    onSave: (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => void;
}

export const CatalogForm = ({ settings, saving, onSave }: ModuleFormProps) => {
    const [items, setItems] = useState<CatalogItem[]>(settings.catalog?.items || []);
    const [errors, setErrors] = useState<string[]>([]);

    const submit = () => {
        const nextErrors = validateCatalogItems(items, settings.catalog?.limits || CATALOG_DEFAULT_LIMITS);
        setErrors(nextErrors);
        if (nextErrors.length === 0) onSave('catalog', { items });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Productos y servicios</CardTitle>
                <CardDescription>
                    Lo que el asistente sabe que vendes. Los nombres y precios entran en su contexto; el detalle y los
                    documentos se consultan cuando el cliente pregunta.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                {errors.length > 0 && (
                    <Alert variant="destructive">
                        <AlertDescription>
                            <ul className="list-disc space-y-1 pl-4">
                                {errors.map((error) => <li key={error}>{error}</li>)}
                            </ul>
                        </AlertDescription>
                    </Alert>
                )}

                <CatalogEditor
                    items={items}
                    onItemsChange={setItems}
                    documents={settings.catalog?.documents || []}
                    limits={settings.catalog?.limits || CATALOG_DEFAULT_LIMITS}
                    usage={settings.catalog?.usage || { files: 0, totalBytes: 0, chunks: 0 }}
                    // Desde Ajustes los documentos son de solo lectura: subirlos
                    // exige el flujo de URL firmada del onboarding.
                    onUpload={() => undefined}
                    onDeleteDocument={() => undefined}
                    disabled={saving}
                />

                <div className="flex justify-end">
                    <Button disabled={saving} onClick={submit}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Guardar cambios
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
};

export const QualifyingForm = ({ settings, saving, onSave }: ModuleFormProps) => {
    const [tree, setTree] = useState<QualifyingTree>(settings.qualifying || emptyQualifyingTree());
    const [errors, setErrors] = useState<string[]>([]);

    const submit = () => {
        const nextErrors = validateQualifyingTree(tree);
        setErrors(nextErrors);
        if (nextErrors.length === 0) onSave('qualifying', { qualifying: tree });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Preguntas filtro</CardTitle>
                <CardDescription>
                    Preguntas de calificación antes de agendar. La respuesta se guarda en la ficha del lead, así sabes
                    para qué se agendó cada cita.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                {errors.length > 0 && (
                    <Alert variant="destructive">
                        <AlertDescription>
                            <ul className="list-disc space-y-1 pl-4">
                                {errors.map((error) => <li key={error}>{error}</li>)}
                            </ul>
                        </AlertDescription>
                    </Alert>
                )}

                <QualifyingTreeEditor
                    value={tree}
                    onChange={setTree}
                    catalogItemNames={(settings.catalog?.items || []).map((item) => item.name).filter(Boolean)}
                    disabled={saving}
                />

                <div className="flex justify-end">
                    <Button disabled={saving} onClick={submit}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Guardar cambios
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
};
