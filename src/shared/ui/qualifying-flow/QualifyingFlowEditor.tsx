import { useState } from "react";
import { leadFieldExitRefId, type LeadFieldExitRef } from "@/domain/bre/leadFieldConditions";
import {
    cancelLinkedQuestion,
    createLinkedQuestion,
    newQualifyingQuestion,
    pruneFlowLeadFields,
    removeQuestionWithReplacement,
    teamFieldKeysInUse,
    type FlowDestination,
    type QualifyingExit,
    type QuestionEditFrame,
} from "@/domain/bre/qualifyingFlow";
import { addQualifyingExample, type LocationSuggestion } from "@/domain/bre/qualifyingEditor";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
import type { QualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";
import type { LeadCaptureField, LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { GeneralLeadFieldsDialog } from "./GeneralLeadFieldsDialog";
import { QualifyingFlowOverview } from "./QualifyingFlowOverview";
import { QuestionWizard, type QuestionSuggestion } from "./QuestionWizard";

/**
 * «Qué preguntar antes»: las preguntas y los datos que pide cada ruta como un solo flujo.
 *
 * La navegación es una PILA explícita, no el historial del navegador: crear
 * una pregunta desde una respuesta apila la hija; «Guardar y volver» la saca y
 * devuelve el foco a la respuesta que la creó; «Cancelar» la borra junto con
 * lo que se creó dentro y restaura el destino anterior. La pila vive en el
 * mismo borrador local que el árbol, así un refresco no pierde el punto.
 */
export const QualifyingFlowEditor = ({
    tree,
    fields,
    stack,
    objective,
    numbering,
    suggestions,
    catalogProductNames,
    locationSuggestions = [],
    archivedQuestionCount = 0,
    onRestoreArchive,
    onOpenProducts,
    onTreeChange,
    onFieldsChange,
    onStackChange,
    showAdminControls = false,
}: {
    tree: QualifyingTree;
    fields: LeadCaptureField[];
    stack: QuestionEditFrame[];
    objective: LeadFieldObjective | null | undefined;
    numbering: Record<string, QualifyingQuestionNumbering>;
    suggestions: QuestionSuggestion[];
    /** Productos activos del catálogo (los mismos que ve el asistente). */
    catalogProductNames: string[];
    /** Sedes que el scraper encontró; en Ajustes no hay, y no se ofrece ninguna. */
    locationSuggestions?: LocationSuggestion[];
    /** Preguntas guardadas de antes: el estado vacío ofrece recuperarlas. */
    archivedQuestionCount?: number;
    onRestoreArchive?: () => void;
    onOpenProducts?: () => void;
    onTreeChange: (tree: QualifyingTree) => void;
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    onStackChange: (stack: QuestionEditFrame[]) => void;
    showAdminControls?: boolean;
}) => {
    const [generalOpen, setGeneralOpen] = useState(false);
    const openGeneral = () => setGeneralOpen(true);
    const [focusExitId, setFocusExitId] = useState<string | null>(null);
    // Un borrador restaurado puede apuntar a una pregunta que ya no existe.
    const liveStack = stack.filter((frame) => tree.questions.some((question) => question.nodeKey === frame.questionKey));

    const apply = (nextTree: QualifyingTree, nextFields: LeadCaptureField[] = fields) => {
        onTreeChange(nextTree);
        const pruned = pruneFlowLeadFields(nextTree, nextFields);
        if (pruned.some((field, index) => field !== fields[index]) || pruned.length !== fields.length) onFieldsChange(pruned);
    };
    const setTop = (patch: Partial<QuestionEditFrame>) => {
        if (!liveStack.length) return;
        onStackChange([...liveStack.slice(0, -1), { ...liveStack[liveStack.length - 1], ...patch }]);
    };

    const editQuestion = (questionKey: string) => {
        setFocusExitId(null);
        onStackChange([{ questionKey, slide: 1, origin: null, previous: null, createdKeys: [] }]);
    };
    const addFirstQuestion = () => {
        const question = newQualifyingQuestion(tree);
        apply({ ...tree, questions: [...tree.questions, question] });
        setFocusExitId(null);
        // Recién creada y sin origen: `createdKeys` la incluye para que «Cancelar» la quite.
        onStackChange([{ questionKey: question.nodeKey, slide: 1, origin: null, previous: null, createdKeys: [question.nodeKey] }]);
    };
    const addQuestionFrom = (exit: QualifyingExit) => {
        const created = createLinkedQuestion(tree, exit.ref);
        apply(created.tree);
        setFocusExitId(null);
        onStackChange([{ questionKey: created.questionKey, slide: 1, origin: exit.ref, previous: created.previous, createdKeys: [] }]);
    };
    const createChild = (origin: LeadFieldExitRef) => {
        const created = createLinkedQuestion(tree, origin);
        apply(created.tree);
        setFocusExitId(null);
        const top = liveStack[liveStack.length - 1];
        onStackChange([
            ...liveStack.slice(0, -1),
            { ...top, createdKeys: [...top.createdKeys, created.questionKey] },
            { questionKey: created.questionKey, slide: 1, origin, previous: created.previous, createdKeys: [] },
        ]);
    };
    const finish = () => {
        const top = liveStack[liveStack.length - 1];
        if (liveStack.length > 1) {
            const parent = liveStack[liveStack.length - 2];
            setFocusExitId(top.origin ? leadFieldExitRefId(top.origin) : null);
            onStackChange([...liveStack.slice(0, -2), { ...parent, createdKeys: [...parent.createdKeys, ...top.createdKeys] }]);
            return;
        }
        setFocusExitId(null);
        onStackChange([]);
    };
    const cancel = () => {
        const top = liveStack[liveStack.length - 1];
        if (top.previous) {
            const reverted = cancelLinkedQuestion(tree, fields, top);
            apply(reverted.tree, reverted.fields);
        } else if (top.createdKeys.includes(top.questionKey)) {
            let next = { tree, fields };
            for (const key of top.createdKeys) next = removeQuestionWithReplacement(next.tree, next.fields, key);
            apply(next.tree, next.fields);
        }
        const parent = liveStack.length > 1 ? liveStack[liveStack.length - 2] : null;
        setFocusExitId(parent && top.origin ? leadFieldExitRefId(top.origin) : null);
        onStackChange(liveStack.slice(0, -1));
    };
    const deleteQuestion = (questionKey: string, replacement: FlowDestination) => {
        const next = removeQuestionWithReplacement(tree, fields, questionKey, replacement);
        apply(next.tree, next.fields);
    };

    return (
        <>
            {liveStack.length ? (
                <QuestionWizard
                    tree={tree}
                    fields={fields}
                    objective={objective}
                    numbering={numbering}
                    stack={liveStack}
                    suggestions={suggestions}
                    catalogProductNames={catalogProductNames}
                    locationSuggestions={locationSuggestions}
                    onOpenProducts={onOpenProducts}
                    focusExitId={focusExitId}
                    onTreeChange={(next) => apply(next)}
                    onFieldsChange={onFieldsChange}
                    onFlowChange={(nextTree, nextFields) => apply(nextTree, nextFields)}
                    onSlideChange={(slide) => setTop({ slide })}
                    onCreateChild={createChild}
                    onFinish={finish}
                    onCancel={cancel}
                    onOpenGeneral={openGeneral}
                />
            ) : (
                <QualifyingFlowOverview
                    tree={tree}
                    fields={fields}
                    objective={objective}
                    numbering={numbering}
                    onEditQuestion={editQuestion}
                    onAddFirstQuestion={addFirstQuestion}
                    onAddQuestionFrom={addQuestionFrom}
                    onDeleteQuestion={deleteQuestion}
                    onOpenGeneral={openGeneral}
                    catalogProductNames={catalogProductNames}
                    onUseExample={() => apply(addQualifyingExample(tree, objective))}
                    archivedQuestionCount={archivedQuestionCount}
                    onRestoreArchive={onRestoreArchive}
                />
            )}
            <GeneralLeadFieldsDialog
                open={generalOpen}
                onOpenChange={setGeneralOpen}
                fields={fields}
                objective={objective}
                onFieldsChange={onFieldsChange}
                showAdminControls={showAdminControls}
                teamFieldKeys={teamFieldKeysInUse(tree, fields)}
            />
        </>
    );
};
