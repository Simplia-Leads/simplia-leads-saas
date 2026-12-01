import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { ensureActingForMember } from "@/hooks/useActingForMember";
import { parseAmountValue } from "@/features/import/model/importNormalizers";
import { manualSaleRepository } from "../infrastructure/ManualSaleRepository";
import { ManualSaleBulkFileError, readManualSaleBulkFile } from "../model/manualSaleBulkParser";
import { MANUAL_SALE_BULK_CHUNK_SIZE, type ManualSaleBulkParseResult, type ManualSaleBulkRow } from "../domain/manualSaleBulkTypes";

export type ManualSaleBulkStep = "upload" | "preview" | "processing" | "done";

export interface ManualSaleBulkRowResult extends ManualSaleBulkRow {
    status: "pending" | "saved" | "failed";
    saveError?: string;
}

const chunk = <T,>(items: T[], size: number): T[][] => {
    const chunks: T[][] = [];
    for (let index = 0; index < items.length; index += size) {
        chunks.push(items.slice(index, index + size));
    }
    return chunks;
};

export const useManualSaleBulkUpload = (onSuccess?: () => void) => {
    const { user, organizationId, isAdminViewingAs } = useAuth();
    const [step, setStep] = useState<ManualSaleBulkStep>("upload");
    const [loadingFile, setLoadingFile] = useState(false);
    const [parsed, setParsed] = useState<ManualSaleBulkParseResult | null>(null);
    const [results, setResults] = useState<ManualSaleBulkRowResult[]>([]);
    const [processedCount, setProcessedCount] = useState(0);

    const validRows = parsed?.rows.filter((row) => row.errors.length === 0) ?? [];
    const invalidRows = parsed?.rows.filter((row) => row.errors.length > 0) ?? [];
    const savedCount = results.filter((row) => row.status === "saved").length;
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

        try {
            setLoadingFile(true);
            const parsedFile = await readManualSaleBulkFile(file);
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
        // Simplia mirando el negocio carga a nombre de un miembro; la RPC también lo exige (fase 2, 2026-12-01).
        try {
            ensureActingForMember(isAdminViewingAs);
        } catch {
            return;
        }
        if (validRows.length === 0) {
            toast.error("No hay filas válidas para guardar.");
            return;
        }
        if (!organizationId) {
            toast.error("No se pudo resolver la organización actual.");
            return;
        }

        setStep("processing");
        setProcessedCount(0);
        const initialResults: ManualSaleBulkRowResult[] = validRows.map((row) => ({ ...row, status: "pending" }));
        setResults(initialResults);

        const chunks = chunk(validRows, MANUAL_SALE_BULK_CHUNK_SIZE);
        const finalResults: ManualSaleBulkRowResult[] = [...initialResults];

        for (const batch of chunks) {
            const settled = await Promise.allSettled(
                batch.map((row) => {
                    const amountParsed = parseAmountValue(row.values.monto_operacion);
                    return manualSaleRepository.saveManualSale({
                        nombre_completo: row.values.nombre_completo.trim(),
                        cedula: row.values.cedula?.trim() || "",
                        celular: row.values.celular?.trim() || "",
                        fecha_monto_operacion: row.values.fecha_monto_operacion.trim(),
                        monto_operacion_raw: row.values.monto_operacion.trim() || String(amountParsed.number),
                        monto_operacion_numero: amountParsed.number,
                        agencia: row.values.agencia?.trim() || "",
                        responsable: row.values.responsable?.trim() || "",
                        target_label: "venta_exitosa",
                    }, organizationId, user?.id);
                }),
            );

            settled.forEach((outcome, index) => {
                const rowNumber = batch[index].rowNumber;
                const resultIndex = finalResults.findIndex((item) => item.rowNumber === rowNumber);
                if (resultIndex === -1) return;
                finalResults[resultIndex] = outcome.status === "fulfilled"
                    ? { ...finalResults[resultIndex], status: "saved" }
                    : {
                        ...finalResults[resultIndex],
                        status: "failed",
                        saveError: outcome.reason instanceof Error ? outcome.reason.message : "No se pudo guardar esta fila.",
                    };
            });

            setResults([...finalResults]);
            setProcessedCount((current) => current + batch.length);
        }

        setStep("done");
        const saved = finalResults.filter((row) => row.status === "saved").length;
        const failed = finalResults.filter((row) => row.status === "failed").length;
        if (failed === 0) {
            toast.success(`${saved} ventas guardadas correctamente.`);
        } else {
            toast.error(`${saved} guardadas, ${failed} con error. Revisa el detalle para corregir y volver a subir.`);
        }
        await onSuccess?.();
    };

    return {
        step,
        setStep,
        loadingFile,
        parsed,
        validRows,
        invalidRows,
        results,
        processedCount,
        savedCount,
        failedCount,
        reset,
        handleFileChange,
        handleProcess,
    };
};
