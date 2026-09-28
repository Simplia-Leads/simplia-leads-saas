import { supabase } from "@/lib/supabase";
import { getChatwootAccountId } from "@/lib/chatwootRuntimeConfig";
import { deterministicNegativeId } from "@/features/import/model/importRowBuilders";
import type { ManualSaleSavePayload, ManualSaleSaveResult } from "../domain/manualSaleTypes";

export const manualSaleRepository = {
    async saveManualSale(
        payload: ManualSaleSavePayload,
        organizationId: string,
        userId?: string | null,
    ): Promise<ManualSaleSaveResult> {
        const cleanName = payload.nombre_completo.trim();
        const cleanPhone = payload.celular.trim();
        const cleanCedula = payload.cedula.trim();
        const sourceSystem = "dashboard_manual";
        const chatwootAccountId = getChatwootAccountId();
        if (!organizationId) throw new Error("No se pudo resolver la organización para la venta manual.");
        if (!chatwootAccountId) throw new Error("No se pudo resolver la cuenta de Chatwoot para la venta manual.");

        // Clave de identidad determinista
        const identityToken = cleanCedula || cleanPhone || `${cleanName}:${payload.fecha_monto_operacion}`;
        const identityKey = `${sourceSystem}:${identityToken}`;
        const externalLeadId = cleanCedula ? `cedula:${cleanCedula}` : cleanPhone ? `phone:${cleanPhone}` : `manual:${cleanName}:${payload.fecha_monto_operacion}`;

        const conversationId = deterministicNegativeId(`manual_sale:conversation:${identityKey}`);
        const contactId = deterministicNegativeId(`manual_sale:contact:${identityKey}`);

        // Una sola llamada atomica (RPC cw.save_manual_sale_v2, ver migracion
        // 20260928130000_atomic_manual_sale_rpc.sql) en vez de 4 upserts REST
        // independientes -- un fallo a mitad de camino ya no puede dejar
        // contacto/conversacion sin su evento de auditoria.
        const { data, error } = await supabase
            .schema("cw")
            .rpc("save_manual_sale_v2", {
                p_organization_id: organizationId,
                p_conversation_id: conversationId,
                p_contact_id: contactId,
                p_identity_key: identityKey,
                p_external_lead_id: externalLeadId,
                p_chatwoot_account_id: chatwootAccountId,
                p_nombre_completo: cleanName,
                p_cedula: cleanCedula || null,
                p_celular: cleanPhone || null,
                p_fecha_monto_operacion: payload.fecha_monto_operacion,
                p_monto_operacion_raw: payload.monto_operacion_raw,
                p_monto_operacion_numero: payload.monto_operacion_numero,
                p_agencia: payload.agencia || null,
                p_responsable: payload.responsable || null,
                p_target_label: payload.target_label,
                p_user_id: userId || null,
            });

        if (error) throw error;

        const saved = (data ?? {}) as Record<string, unknown>;

        return {
            conversationId: Number(saved.conversation_id ?? conversationId),
            contactId: Number(saved.contact_id ?? contactId),
            identityKey: String(saved.identity_key ?? identityKey),
        };
    },
};
