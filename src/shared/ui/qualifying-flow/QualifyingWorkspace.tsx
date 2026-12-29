import { useMemo, type ReactNode, type Ref } from "react";
import type { ConversationOptionsDraft } from "@/domain/bre/conversationOptions";
import type { LeadCaptureField, LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import type { QuestionEditFrame } from "@/domain/bre/qualifyingFlow";
import { qualifyingExampleFor, type LocationSuggestion } from "@/domain/bre/qualifyingEditor";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
import { collectQualifyingWarnings, qualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { QualifyingConversationPreview } from "./QualifyingConversationPreview";
import { QualifyingFlowEditor } from "./QualifyingFlowEditor";
import { QualifyingMapSection } from "./QualifyingMapSection";
import type { QuestionSuggestion } from "./QuestionWizard";

/**
 * La sección «Qué preguntar antes» completa, igual en el onboarding y en Ajustes: avisos, el editor de preguntas, la
 * conversación simulada y, al final, el mapa. La conversación va a la derecha cuando cabe y debajo cuando no, sin
 * quitarle ancho al editor.
 */
export const QualifyingWorkspace = ({
    tree,
    fields,
    stack,
    objective,
    businessName,
    errors,
    errorRef,
    suggestions,
    catalogProductNames,
    locationSuggestions,
    conversation,
    archivedQuestionCount,
    onRestoreArchive,
    onOpenProducts,
    onTreeChange,
    onFieldsChange,
    onStackChange,
    showAdminControls,
    actions,
}: {
    tree: QualifyingTree;
    fields: LeadCaptureField[];
    stack: QuestionEditFrame[];
    objective: LeadFieldObjective | null | undefined;
    businessName: string;
    errors: string[];
    errorRef?: Ref<HTMLDivElement>;
    suggestions: QuestionSuggestion[];
    catalogProductNames: string[];
    locationSuggestions?: LocationSuggestion[];
    conversation?: ConversationOptionsDraft;
    archivedQuestionCount?: number;
    onRestoreArchive?: () => void;
    onOpenProducts?: () => void;
    onTreeChange: (tree: QualifyingTree) => void;
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    onStackChange: (stack: QuestionEditFrame[]) => void;
    showAdminControls?: boolean;
    /** Los botones de guardar; reciben la pregunta que se edita (no se muestran mientras se edita una). */
    actions: (editingKey: string | null) => ReactNode;
}) => {
    const numbering = useMemo(() => qualifyingQuestionNumbering(tree.questions), [tree.questions]);
    const warnings = useMemo(() => collectQualifyingWarnings(tree, fields), [tree, fields]);
    const example = qualifyingExampleFor(objective).questions[0];
    const editingKey = stack.length ? stack[stack.length - 1].questionKey : null;

    return (
        <div className="space-y-5">
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.65fr)]">
                <div className="min-w-0 space-y-5">
                    {errors.length > 0 && (
                        <div ref={errorRef} tabIndex={-1} className="scroll-mt-24 focus:outline-none">
                            <Alert variant="destructive">
                                <AlertTitle>Revisa tus preguntas</AlertTitle>
                                <AlertDescription><ul className="list-disc space-y-1 pl-4">{errors.map((error) => <li key={error}>{error}</li>)}</ul></AlertDescription>
                            </Alert>
                        </div>
                    )}
                    {warnings.length > 0 && (
                        <Alert className="border-amber-200 bg-amber-50 text-amber-900">
                            <AlertTitle>Avisos: esto no impide guardar, pero revísalo</AlertTitle>
                            <AlertDescription><ul className="list-disc space-y-1 pl-4">{warnings.map((warning) => <li key={warning.id}>{warning.message}</li>)}</ul></AlertDescription>
                        </Alert>
                    )}
                    <QualifyingFlowEditor
                        tree={tree}
                        fields={fields}
                        stack={stack}
                        objective={objective}
                        numbering={numbering}
                        suggestions={suggestions}
                        catalogProductNames={catalogProductNames}
                        locationSuggestions={locationSuggestions}
                        archivedQuestionCount={archivedQuestionCount}
                        onRestoreArchive={onRestoreArchive}
                        onOpenProducts={onOpenProducts}
                        onTreeChange={onTreeChange}
                        onFieldsChange={onFieldsChange}
                        onStackChange={onStackChange}
                        showAdminControls={showAdminControls}
                    />
                    {actions(editingKey)}
                </div>
                <QualifyingConversationPreview
                    className="min-w-0 xl:sticky xl:top-24"
                    tree={tree}
                    businessName={businessName}
                    fallbackQuestion={example.question}
                    fallbackOptions={example.answers}
                    objective={objective}
                    leadFields={fields}
                    focusNodeKey={editingKey}
                    conversation={conversation}
                />
            </div>
            <QualifyingMapSection tree={tree} />
        </div>
    );
};
