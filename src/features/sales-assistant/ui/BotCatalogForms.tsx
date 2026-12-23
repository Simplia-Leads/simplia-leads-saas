import { useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CATALOG_DEFAULT_LIMITS, validateCatalogItems, type CatalogItem } from '@/domain/bre/catalog';
import { emptyQualifyingTree, type QualifyingTree } from '@/domain/bre/qualifyingTree';
import { prepareQualifyingTreeForSave, qualifyingFlowErrors } from '@/domain/bre/qualifyingEditor';
import { conversationOptionsFromTree } from '@/domain/bre/conversationOptions';
import type { QuestionEditFrame } from '@/domain/bre/qualifyingFlow';
import {
    enforceMeetingRequiredLeadFields,
    normalizeLeadCaptureFieldsForUi,
    normalizeLeadFieldScopesForTree,
    restoreArchivedLeadFieldConditions,
    type LeadCaptureField,
} from '@/domain/bre/leadCaptureFields';
import { CatalogWorkspace, type CatalogSubStep } from '@/shared/ui/catalog/CatalogWorkspace';
import { QualifyingWorkspace } from '@/shared/ui/qualifying-flow/QualifyingWorkspace';
import { useAuth } from '@/context/useAuth';
import { useSqlTerms } from '@/hooks/useSqlTerms';
import { SqlTermsNotice } from '@/shared/ui/legal/SqlTermsNotice';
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
    const [sub, setSub] = useState<CatalogSubStep>('como_funciona');
    const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
    const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);

    const submit = () => {
        const nextErrors = validateCatalogItems(items, settings.catalog?.limits || CATALOG_DEFAULT_LIMITS);
        setErrors(nextErrors);
        if (nextErrors.length === 0) onSave('catalog', { items });
        else setSub('fichas');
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
                <CardTitle>Productos</CardTitle>
                <CardDescription>
                    Lo que el asistente sabe que vendes. Responde con el detalle pertinente cuando el cliente pregunta;
                    no envía el catálogo entero por defecto ni inventa precios o condiciones ausentes. Es el mismo
                    paso «Qué vendes» de la configuración inicial.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <CatalogWorkspace
                    items={items}
                    onItemsChange={setItems}
                    documents={settings.catalog?.documents || []}
                    limits={settings.catalog?.limits || CATALOG_DEFAULT_LIMITS}
                    usage={settings.catalog?.usage || { files: 0, totalBytes: 0, chunks: 0 }}
                    onUpload={subir}
                    onDeleteDocument={borrar}
                    uploadingFileName={uploadingFileName}
                    deletingDocumentId={deletingDocumentId}
                    errors={errors}
                    sub={sub}
                    onSubChange={setSub}
                    saving={saving}
                    onSubmit={submit}
                    saveLabel="Guardar como borrador"
                    continueLabel={(hasItems) => (hasItems ? 'Guardar estos productos' : 'No lo necesito por ahora')}
                    businessName="Tu negocio"
                />
            </CardContent>
        </Card>
    );
};

export const QualifyingForm = ({ settings, saving, onSave, onOpenProducts }: ModuleFormProps & { onOpenProducts?: () => void }) => {
    const { role, isAdminViewingAs } = useAuth();
    const sqlTerms = useSqlTerms();
    const objective = settings.objective.objective;
    // Mismo editor y mismas reglas que el onboarding (2026-10-26): preguntas y
    // datos del lead se editan y validan juntos, y se guardan en un solo módulo.
    // Las preguntas son obligatorias (2026-12-21): el árbol siempre va activado.
    const [tree, setTree] = useState<QualifyingTree>(() => {
        const saved = settings.qualifying || emptyQualifyingTree();
        return saved.config.enabled ? saved : { ...saved, config: { ...saved.config, enabled: true } };
    });
    const [fields, setFields] = useState<LeadCaptureField[]>(
        () => normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(settings.leadFields, objective)),
    );
    const [stack, setStack] = useState<QuestionEditFrame[]>([]);
    const [errors, setErrors] = useState<string[]>([]);
    // Productos activos del catálogo: los que una respuesta que pasa al equipo puede relacionar.
    const catalogItemNames = useMemo(
        () => (settings.catalog?.items || []).filter((item) => item.isActive !== false).map((item) => item.name).filter(Boolean),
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

    const restore = () => {
        if (!archive) return;
        setTree({ ...archive.tree, config: { ...archive.tree.config, enabled: true } });
        setFields((current) => restoreArchivedLeadFieldConditions(current, archive));
    };
    const submit = () => {
        const nextErrors = qualifyingFlowErrors(tree, fields, { objective, catalogProductNames: catalogItemNames });
        setErrors(nextErrors);
        if (nextErrors.length === 0) {
            const prepared = prepareQualifyingTreeForSave(tree);
            onSave('qualifying_flow', {
                qualifying: prepared,
                fields: normalizeLeadFieldScopesForTree(normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(fields, objective)), prepared),
            });
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Qué preguntar antes</CardTitle>
                <CardDescription>
                    Qué pregunta el asistente antes de pasar a la cita o a tu equipo, a dónde lleva cada respuesta y qué
                    datos pide en cada ruta. Los datos generales se piden en todas las rutas.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <QualifyingWorkspace
                    tree={tree}
                    fields={fields}
                    stack={stack}
                    objective={objective}
                    businessName="Tu negocio"
                    errors={errors}
                    suggestions={suggestions}
                    catalogProductNames={catalogItemNames}
                    conversation={conversationOptionsFromTree(settings.qualifying)}
                    archivedQuestionCount={archive?.tree.questions.length ?? 0}
                    onRestoreArchive={restore}
                    onOpenProducts={onOpenProducts}
                    onTreeChange={setTree}
                    onFieldsChange={setFields}
                    onStackChange={setStack}
                    showAdminControls={role === 'platform_admin' && !isAdminViewingAs}
                    actions={(editingKey) => editingKey === null && (
                        <div className="space-y-4">
                            <div className="flex justify-end">
                                <Button disabled={saving || tree.questions.length === 0} onClick={submit}>
                                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                    Guardar cambios
                                </Button>
                            </div>
                            {/* SL-LEGAL-002: dónde está y que ya está aceptado. Nunca bloquea el guardado. */}
                            <SqlTermsNotice
                                document={sqlTerms.data?.document ?? null}
                                effectiveAt={sqlTerms.data?.effectiveAt ?? null}
                                isLoading={sqlTerms.isLoading}
                                isError={sqlTerms.isError}
                            />
                        </div>
                    )}
                />
            </CardContent>
        </Card>
    );
};
