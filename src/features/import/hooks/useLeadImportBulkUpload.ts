import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { ensureActingForMember } from "@/hooks/useActingForMember";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import { DIRECT_BULK_CHUNK_SIZE, chunkBulkRows } from "@/domain/lead/leadBulkSubmit";
import type { BulkRowOutcome } from "@/domain/lead/leadBulkRules";
import { describeImportDistribution, summarizeImportDistribution } from "@/domain/assignment/importDistribution";
import { leadImportRepository } from "../infrastructure/LeadImportRepository";
import { LeadImportFileError, readLeadImportFile } from "../model/leadImportParser";
import { toLeadImportSubmitRow } from "../model/leadImportValidation";
import type { LeadImportBulkParseResult, LeadImportBulkRow } from "../domain/leadImportTypes";

export type LeadImportBulkStep = "upload" | "preview" | "processing" | "done";

export interface LeadImportBulkRowResult extends LeadImportBulkRow {
    /** `skipped` = el lead ya estaba donde tenía que estar. */
    status: "pending" | "created" | "updated" | "moved" | "skipped" | "failed";
    detail?: string;
}

const outcomeToResult = (row: LeadImportBulkRow, outcome: BulkRowOutcome | undefined): LeadImportBulkRowResult => {
    if (!outcome) return { ...row, status: "failed", detail: "El servidor no respondió por esta fila." };
    if (outcome.status === "created" || outcome.status === "updated" || outcome.status === "moved" || outcome.status === "skipped") {
        return { ...row, status: outcome.status, detail: outcome.reason };
    }
    return { ...row, status: "failed", detail: outcome.reason || "No se pudo importar esta fila." };
};

export const useLeadImportBulkUpload = (callingCode: string, onSuccess?: () => void) => {
    // Solo administradores (y Simplia como el administrador que elige) importan, y siempre al momento: el camino de
    // aprobación se quitó el 2026-12-27 (desde el 2026-12-26 un asesor recibe 403 y no puede pedirlo).
    const { isAdminViewingAs } = useAuth();
    const { bulkMembers, loading: membersLoading } = useOrganizationMembers();
    const [step, setStep] = useState<LeadImportBulkStep>("upload");
    const [loadingFile, setLoadingFile] = useState(false);
    const [parsed, setParsed] = useState<LeadImportBulkParseResult | null>(null);
    const [results, setResults] = useState<LeadImportBulkRowResult[]>([]);
    const [processedCount, setProcessedCount] = useState(0);

    const validRows = parsed?.rows.filter((row) => row.errors.length === 0) ?? [];
    const invalidRows = parsed?.rows.filter((row) => row.errors.length > 0) ?? [];
    const count = (status: LeadImportBulkRowResult["status"][]) => results.filter((row) => status.includes(row.status)).length;
    const importedCount = count(["created", "updated", "moved"]);
    const skippedCount = count(["skipped"]);
    const failedCount = count(["failed"]);

    const reset = () => {
        setStep("upload");
        setParsed(null);
        setResults([]);
        setProcessedCount(0);
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;
        event.target.value = "";
        if (bulkMembers.length === 0) {
            toast.error("Todavía no se cargó el equipo del negocio. Espera un momento y vuelve a intentar.");
            return;
        }
        try {
            setLoadingFile(true);
            setParsed(await readLeadImportFile(file, bulkMembers, callingCode));
            setStep("preview");
        } catch (error) {
            console.error("Lead import file parse failed:", error);
            toast.error(
                error instanceof LeadImportFileError
                    ? error.message
                    : "No se pudo leer el archivo. Verifica que sea el .xlsx o .csv de la plantilla.",
            );
        } finally {
            setLoadingFile(false);
        }
    };

    /**
     * Importa con el reparto que la persona vio y confirmó (2026-12-29): `assignees[i]` es el asesor de la fila válida i.
     * Por producto, cada fila lleva además el producto. El servidor valida cada asesor como siempre.
     */
    const handleProcess = async (plan: { assignees: readonly string[]; product?: string; names: ReadonlyMap<string, string> }) => {
        // Simplia mirando el negocio importa a nombre de un miembro; el servidor también lo exige (fase 2, 2026-12-01).
        try {
            ensureActingForMember(isAdminViewingAs);
        } catch {
            return;
        }
        if (validRows.length === 0) {
            toast.error("No hay filas válidas para importar.");
            return;
        }
        if (plan.assignees.length !== validRows.length || plan.assignees.some((userId) => !userId)) {
            toast.error("El reparto no está listo: vuelve a elegir a quién van los leads.");
            return;
        }

        setStep("processing");
        setProcessedCount(0);
        const finalResults: LeadImportBulkRowResult[] = validRows.map((row) => ({ ...row, status: "pending" }));
        setResults([...finalResults]);

        let offset = 0;
        for (const batch of chunkBulkRows(validRows, DIRECT_BULK_CHUNK_SIZE)) {
            const start = offset;
            try {
                const response = await leadImportRepository.submit(
                    batch.map((row, index) => toLeadImportSubmitRow({ ...row.values, asesor: plan.assignees[start + index] }, bulkMembers, plan.product)),
                    { defaultCallingCode: callingCode || undefined },
                );
                if (response.mode === "direct") {
                    batch.forEach((row, index) => {
                        finalResults[offset + index] = outcomeToResult(row, response.outcomes.find((outcome) => outcome.index === index));
                    });
                } else {
                    // Ya no hay aprobación para importar: si el servidor no guardó al momento, no se guardó.
                    batch.forEach((row, index) => {
                        finalResults[offset + index] = { ...row, status: "failed", detail: "El servidor no guardó esta tanda." };
                    });
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : "No se pudo importar esta tanda.";
                batch.forEach((row, index) => {
                    finalResults[offset + index] = { ...row, status: "failed", detail: message };
                });
            }
            offset += batch.length;
            setResults([...finalResults]);
            setProcessedCount(offset);
        }

        setStep("done");
        const failed = finalResults.filter((row) => row.status === "failed").length;
        const received = finalResults.flatMap((row, index) => (["created", "updated", "moved"].includes(row.status) ? [plan.assignees[index]] : []));
        const done = received.length;
        if (failed === 0) {
            const shares = describeImportDistribution(summarizeImportDistribution(received, plan.names));
            toast.success(`${done} leads importados a Leads por atender${shares ? `: ${shares}` : ""}.`);
        } else {
            toast.error(`${done} listos, ${failed} con error. Revisa el detalle para corregir y volver a subir.`);
        }
        await onSuccess?.();
    };

    return {
        step,
        loadingFile,
        membersLoading,
        bulkMembers,
        parsed,
        validRows,
        invalidRows,
        results,
        processedCount,
        importedCount,
        skippedCount,
        failedCount,
        reset,
        handleFileChange,
        handleProcess,
    };
};
