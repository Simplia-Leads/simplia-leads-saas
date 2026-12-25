import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { ensureActingForMember } from "@/hooks/useActingForMember";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import { bulkChunkSize, bulkGoesToApproval, chunkBulkRows } from "@/domain/lead/leadBulkSubmit";
import type { BulkRowOutcome } from "@/domain/lead/leadBulkRules";
import { describeMetaSaleOutcome, mergeMetaSaleOutcomes, type MetaSaleOutcome } from "@/domain/lead/metaSaleNotice";
import { showToastNotice } from "@/shared/ui/toastNotice";
import { manualSaleRepository } from "../infrastructure/ManualSaleRepository";
import { ManualSaleBulkFileError, readManualSaleBulkFile } from "../model/manualSaleBulkParser";
import { toManualSaleSubmitRow } from "../model/manualSaleValidation";
import type { ManualSaleBulkParseResult, ManualSaleBulkRow } from "../domain/manualSaleBulkTypes";

export type ManualSaleBulkStep = "upload" | "preview" | "processing" | "done";

export interface ManualSaleBulkRowResult extends ManualSaleBulkRow {
    /** `approval` = la solicitud quedó en Aprobaciones; `skipped` = el servidor la dejó como estaba. */
    status: "pending" | "saved" | "approval" | "skipped" | "failed";
    saveError?: string;
}

const outcomeToResult = (row: ManualSaleBulkRow, outcome: BulkRowOutcome | undefined): ManualSaleBulkRowResult => {
    if (!outcome) return { ...row, status: "failed", saveError: "El servidor no respondió por esta fila." };
    if (outcome.status === "created" || outcome.status === "updated" || outcome.status === "moved") return { ...row, status: "saved" };
    if (outcome.status === "skipped") return { ...row, status: "skipped", saveError: outcome.reason };
    return { ...row, status: "failed", saveError: outcome.reason || "No se pudo guardar esta fila." };
};

export const useManualSaleBulkUpload = (onSuccess?: () => void) => {
    const { role, isAdminViewingAs } = useAuth();
    const { bulkMembers, loading: membersLoading } = useOrganizationMembers();
    const goesToApproval = bulkGoesToApproval(role, isAdminViewingAs);
    const [step, setStep] = useState<ManualSaleBulkStep>("upload");
    const [loadingFile, setLoadingFile] = useState(false);
    const [parsed, setParsed] = useState<ManualSaleBulkParseResult | null>(null);
    const [results, setResults] = useState<ManualSaleBulkRowResult[]>([]);
    const [processedCount, setProcessedCount] = useState(0);

    const validRows = parsed?.rows.filter((row) => row.errors.length === 0) ?? [];
    const invalidRows = parsed?.rows.filter((row) => row.errors.length > 0) ?? [];
    const savedCount = results.filter((row) => row.status === "saved").length;
    const approvalCount = results.filter((row) => row.status === "approval").length;
    const skippedCount = results.filter((row) => row.status === "skipped").length;
    const failedCount = results.filter((row) => row.status === "failed").length;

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
            const parsedFile = await readManualSaleBulkFile(file, bulkMembers);
            setParsed(parsedFile);
            setStep("preview");
        } catch (error) {
            console.error("Manual sale bulk file parse failed:", error);
            toast.error(
                error instanceof ManualSaleBulkFileError
                    ? error.message
                    : "No se pudo leer el archivo. Verifica que sea el .xlsx o .csv de la plantilla.",
            );
        } finally {
            setLoadingFile(false);
        }
    };

    const handleProcess = async () => {
        // Simplia mirando el negocio carga a nombre de un miembro; el servidor también lo exige (fase 2, 2026-12-01).
        try {
            ensureActingForMember(isAdminViewingAs);
        } catch {
            return;
        }
        if (validRows.length === 0) {
            toast.error("No hay filas válidas para guardar.");
            return;
        }

        setStep("processing");
        setProcessedCount(0);
        const finalResults: ManualSaleBulkRowResult[] = validRows.map((row) => ({ ...row, status: "pending" }));
        setResults([...finalResults]);

        const size = bulkChunkSize(goesToApproval);
        const metaSales: MetaSaleOutcome[] = [];
        let offset = 0;
        for (const batch of chunkBulkRows(validRows, size)) {
            try {
                const response = await manualSaleRepository.submit(batch.map((row) => toManualSaleSubmitRow(row.values, bulkMembers)));
                if (response.mode === "direct") {
                    if (response.metaSale) metaSales.push(response.metaSale);
                    batch.forEach((row, index) => {
                        finalResults[offset + index] = outcomeToResult(row, response.outcomes.find((outcome) => outcome.index === index));
                    });
                } else {
                    const rejected = new Map(response.rejected.map((outcome) => [outcome.index, outcome]));
                    batch.forEach((row, index) => {
                        const refused = rejected.get(index);
                        finalResults[offset + index] = refused
                            ? { ...row, status: refused.status === "skipped" ? "skipped" : "failed", saveError: refused.reason || "El servidor no aceptó esta fila." }
                            : { ...row, status: "approval" };
                    });
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : "No se pudo guardar esta tanda.";
                batch.forEach((row, index) => {
                    finalResults[offset + index] = { ...row, status: "failed", saveError: message };
                });
            }
            offset += batch.length;
            setResults([...finalResults]);
            setProcessedCount(offset);
        }

        setStep("done");
        const saved = finalResults.filter((row) => row.status === "saved").length;
        const sent = finalResults.filter((row) => row.status === "approval").length;
        const failed = finalResults.filter((row) => row.status === "failed").length;
        if (failed === 0) {
            toast.success(sent > 0
                ? `${sent} ventas enviadas a aprobación. Un administrador las revisa en Aprobaciones.`
                : `${saved} ventas guardadas correctamente.`);
        } else {
            toast.error(`${saved + sent} listas, ${failed} con error. Revisa el detalle para corregir y volver a subir.`);
        }
        // El evento de venta a Meta lo mandó el servidor al guardar cada tanda; aquí se avisa una sola vez.
        showToastNotice(describeMetaSaleOutcome(mergeMetaSaleOutcomes(metaSales)));
        await onSuccess?.();
    };

    return {
        step,
        setStep,
        loadingFile,
        membersLoading,
        goesToApproval,
        bulkMembers,
        parsed,
        validRows,
        invalidRows,
        results,
        processedCount,
        savedCount,
        approvalCount,
        skippedCount,
        failedCount,
        reset,
        handleFileChange,
        handleProcess,
    };
};
