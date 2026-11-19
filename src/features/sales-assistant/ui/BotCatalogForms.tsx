import { useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CATALOG_DEFAULT_LIMITS, validateCatalogItems, type CatalogItem } from '@/domain/bre/catalog';
import { emptyQualifyingTree, validateQualifyingTree, type QualifyingTree } from '@/domain/bre/qualifyingTree';
import { collectQualifyingWarnings, qualifyingQuestionNumbering } from '@/domain/bre/qualifyingWarnings';
import type { QuestionEditFrame } from '@/domain/bre/qualifyingFlow';
import {
    enforceMeetingRequiredLeadFields,
    normalizeLeadCaptureFieldsForUi,
    normalizeLeadFieldScopesForTree,
    restoreArchivedLeadFieldConditions,
    validateLeadCaptureFields,
    type LeadCaptureField,
} from '@/domain/bre/leadCaptureFields';
import { CatalogEditor } from '@/shared/ui/catalog/CatalogEditor';
import { QualifyingFlowEditor } from '@/shared/ui/qualifying-flow/QualifyingFlowEditor';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/context/useAuth';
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
    const { role, isAdminViewingAs } = useAuth();
    const objective = settings.objective.objective;
    // Mismo editor y mismas reglas que el onboarding (2026-10-26): preguntas y
    // datos del lead se editan y validan juntos, y se guardan en un solo módulo.
    const [tree, setTree] = useState<QualifyingTree>(settings.qualifying || emptyQualifyingTree());
    const [fields, setFields] = useState<LeadCaptureField[]>(
        () => normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(settings.leadFields, objective)),
    );
    const [stack, setStack] = useState<QuestionEditFrame[]>([]);
    const [errors, setErrors] = useState<string[]>([]);
    const numbering = useMemo(() => qualifyingQuestionNumbering(tree.questions), [tree.questions]);
    const warnings = useMemo(() => collectQualifyingWarnings(tree, fields), [tree, fields]);
    const catalogItemNames = useMemo(
        () => (settings.catalog?.items || []).map((item) => item.name).filter(Boolean),
        [settings.catalog?.items],
    );
    const suggestions = useMemo(() => [
        ...(catalogItemNames.length >= 2
            ? [{ question: '¿Qué producto o servicio te interesa?', options: catalogItemNames.slice(0, 6), note: 'con tus productos' }]
            : []),
        { question: '¿Es para uso personal o para tu empresa?', options: ['Personal', 'Empresa'] },
        { question: '¿Para cuándo lo necesitas?', options: ['Esta semana', 'Este mes', 'Solo estoy averiguando'] },
    ], [catalogItemNames]);
    const archive = settings.qualifyingArchive?.tree.questions.length ? settings.qualifyingArchive : null;

    const setEnabled = (enabled: boolean) => setTree((current) => ({ ...current, config: { ...current.config, enabled } }));
    const restore = () => {
        if (!archive) return;
        setTree({ ...archive.tree, config: { ...archive.tree.config, enabled: true } });
        setFields((current) => restoreArchivedLeadFieldConditions(current, archive));
    };
    const submit = () => {
        if (!tree.config.enabled) {
            // Desactivar archiva el árbol en el servidor; los datos generales no cambian.
            onSave('qualifying', { qualifying: tree });
            return;
        }
        const nextErrors = [...validateQualifyingTree(tree), ...validateLeadCaptureFields(fields, objective, tree)];
        setErrors(nextErrors);
        if (nextErrors.length === 0) {
            onSave('qualifying_flow', {
                qualifying: tree,
                fields: normalizeLeadFieldScopesForTree(normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(fields, objective)), tree),
            });
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Preguntas filtro y datos del lead</CardTitle>
                <CardDescription>
                    Qué pregunta el asistente antes de agendar, a dónde lleva cada respuesta y qué datos pide en cada
                    ruta que llega a la agenda. Los datos generales se piden en todas las rutas.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="flex items-start justify-between gap-4 rounded-lg border border-[#DFDDED] bg-white p-4">
                    <div>
                        <Label htmlFor="qualifying-enabled" className="text-base font-semibold text-[#071D4F]">¿Quieres que el asistente haga preguntas antes de agendar?</Label>
                        <p className="mt-1 text-sm text-[#5F6F8C]">
                            {tree.config.enabled
                                ? 'Cada respuesta puede llevar a otra pregunta, a tu equipo o a la agenda.'
                                : 'Sin preguntas, los datos se eligen en la pestaña «Datos del lead». Si desactivas preguntas que ya tenías, se guardan para restaurarlas.'}
                        </p>
                    </div>
                    <Switch id="qualifying-enabled" checked={tree.config.enabled} onCheckedChange={setEnabled} disabled={saving} />
                </div>

                {archive && tree.config.enabled && tree.questions.length === 0 && (
                    <Alert className="border-primary/30 bg-primary/5">
                        <AlertTitle>Tienes {archive.tree.questions.length} pregunta(s) guardadas de antes</AlertTitle>
                        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                            <span>Las guardamos cuando desactivaste las preguntas, con los datos que pedía cada ruta.</span>
                            <Button type="button" variant="outline" onClick={restore}>Restaurar mis preguntas</Button>
                        </AlertDescription>
                    </Alert>
                )}

                {errors.length > 0 && (
                    <Alert variant="destructive">
                        <AlertDescription>
                            <ul className="list-disc space-y-1 pl-4">
                                {errors.map((error) => <li key={error}>{error}</li>)}
                            </ul>
                        </AlertDescription>
                    </Alert>
                )}

                {tree.config.enabled && warnings.length > 0 && (
                    <Alert className="border-amber-200 bg-amber-50 text-amber-900">
                        <AlertTitle>Avisos: esto no impide guardar, pero revísalo</AlertTitle>
                        <AlertDescription>
                            <ul className="list-disc space-y-1 pl-4">
                                {warnings.map((warning) => <li key={warning.id}>{warning.message}</li>)}
                            </ul>
                        </AlertDescription>
                    </Alert>
                )}

                {tree.config.enabled && (
                    <QualifyingFlowEditor
                        tree={tree}
                        fields={fields}
                        stack={stack}
                        objective={objective}
                        numbering={numbering}
                        suggestions={suggestions}
                        catalogItemNames={catalogItemNames}
                        onTreeChange={setTree}
                        onFieldsChange={setFields}
                        onStackChange={setStack}
                        showAdminControls={role === 'platform_admin' && !isAdminViewingAs}
                    />
                )}

                {stack.length === 0 && (
                    <div className="flex justify-end">
                        <Button disabled={saving || (tree.config.enabled && tree.questions.length === 0)} onClick={submit}>
                            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Guardar cambios
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    );
};
