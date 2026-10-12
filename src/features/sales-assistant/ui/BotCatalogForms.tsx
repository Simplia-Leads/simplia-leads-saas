import { useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CATALOG_DEFAULT_LIMITS, validateCatalogItems, type CatalogItem } from '@/domain/bre/catalog';
import { emptyQualifyingTree, validateQualifyingTree, type QualifyingTree } from '@/domain/bre/qualifyingTree';
import { collectQualifyingWarnings, qualifyingQuestionNumbering } from '@/domain/bre/qualifyingWarnings';
import { enumerateQualifyingRoutes } from '@/domain/bre/qualifyingRoutes';
import { CatalogEditor } from '@/shared/ui/catalog/CatalogEditor';
import { QualifyingTreeEditor } from '@/shared/ui/qualifying/QualifyingTreeEditor';
import type { BotSettings, BotSettingsModuleKey } from '../domain/botSettings';
import { deleteCatalogDocumentFromSettings, uploadCatalogDocumentFromSettings } from '../infrastructure/BotSettingsClient';

/**
 * Los dos módulos nuevos de Ajustes → Asistente de Ventas.
 *
 * Reutilizan los MISMOS editores que el onboarding (`shared/ui`) y la MISMA
 * validación del dominio, así que un negocio ve y valida exactamente igual venga
 * por donde venga. Lo único propio de Ajustes es que guardar aquí crea una
 * versión `candidate` que después alguien publica.
 *
 * La carga de documentos funciona igual que en el onboarding: el mismo flujo de
 * URL firmada, resolviendo el `projectId` del propio negocio que devuelve
 * `get_bot_settings`. Dejar los botones visibles pero inertes era peor que no
 * tenerlos.
 */

interface ModuleFormProps {
    settings: BotSettings;
    saving: boolean;
    onSave: (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => void;
    /** Recarga los ajustes tras subir o borrar un documento. */
    onDocumentsChanged?: () => Promise<void> | void;
}

export const CatalogForm = ({ settings, saving, onSave, onDocumentsChanged }: ModuleFormProps) => {
    const [items, setItems] = useState<CatalogItem[]>(settings.catalog?.items || []);
    const [errors, setErrors] = useState<string[]>([]);
    const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
    const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);

    const submit = () => {
        const nextErrors = validateCatalogItems(items, settings.catalog?.limits || CATALOG_DEFAULT_LIMITS);
        setErrors(nextErrors);
        if (nextErrors.length === 0) onSave('catalog', { items });
    };

    /** Los errores de carga se muestran junto a los de validación, no en un toast que se va. */
    const conError = async (accion: () => Promise<void>) => {
        try {
            setErrors([]);
            await accion();
            await onDocumentsChanged?.();
        } catch (error) {
            setErrors([error instanceof Error ? error.message : String(error)]);
        }
    };

    const subir = (file: File) => conError(async () => {
        setUploadingFileName(file.name);
        try {
            await uploadCatalogDocumentFromSettings(settings.projectId, file);
        } finally {
            setUploadingFileName(null);
        }
    });

    const borrar = (documentId: string) => conError(async () => {
        setDeletingDocumentId(documentId);
        try {
            await deleteCatalogDocumentFromSettings(settings.projectId, documentId);
        } finally {
            setDeletingDocumentId(null);
        }
    });

    return (
        <Card>
            <CardHeader>
                <CardTitle>Productos y servicios</CardTitle>
                <CardDescription>
                    Lo que el asistente sabe que vendes. Responde con el detalle pertinente cuando el cliente pregunta;
                    no envía el catálogo entero por defecto ni inventa precios o condiciones ausentes.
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
                    onUpload={subir}
                    onDeleteDocument={borrar}
                    uploadingFileName={uploadingFileName}
                    deletingDocumentId={deletingDocumentId}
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
    const numbering = useMemo(() => qualifyingQuestionNumbering(tree.questions), [tree.questions]);
    const warnings = useMemo(() => collectQualifyingWarnings(tree), [tree]);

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
                    Árbol de calificación previo a la agenda. Cada respuesta elige la siguiente pregunta o termina
                    la rama. Nombre, teléfono y correo se configuran en «Datos del lead».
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

                {warnings.length > 0 && (
                    <Alert className="border-amber-200 bg-amber-50 text-amber-900">
                        <AlertTitle>Avisos: esto no impide guardar, pero revísalo</AlertTitle>
                        <AlertDescription>
                            <ul className="list-disc space-y-1 pl-4">
                                {warnings.map((warning) => <li key={warning.id}>{warning.message}</li>)}
                            </ul>
                        </AlertDescription>
                    </Alert>
                )}

                <QualifyingTreeEditor
                    value={tree}
                    onChange={setTree}
                    catalogItemNames={(settings.catalog?.items || []).map((item) => item.name).filter(Boolean)}
                    numbering={numbering}
                    warnings={warnings}
                    routePreviews={enumerateQualifyingRoutes(tree)}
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
