import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import {
    describeTemplateSendOutcome,
    formatTemplatePrice,
    missingTemplateValues,
    prefillTemplateValues,
    renderTemplatePreview,
    TEMPLATE_CATEGORY_TEXT,
} from "@/domain/campaigns/conversationTemplate";
import {
    fetchConversationTemplates,
    sendConversationTemplate,
} from "@/infrastructure/supabase/ConversationTemplateClient";
import { showToastNotice } from "@/shared/ui/toastNotice";

export const CONVERSATION_TEMPLATES_QUERY_KEY = "conversation-templates";

const newRequestId = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (char) =>
            (Number(char) ^ (Math.random() * 16) >> (Number(char) / 4)).toString(16));

/**
 * «Enviar plantilla» desde la conversación (2026-12-26): abre la ventana con las plantillas aprobadas del negocio,
 * llena el nombre del cliente, muestra la vista previa y el costo, y envía por `campaigns-api`. Cada apertura lleva su
 * `requestId`: un doble clic nunca manda dos plantillas. Lo usan las tres ventanas de historial.
 */
export const useConversationTemplateSend = (input: { conversationId: number | null; onSent?: () => void }) => {
    const { organizationId } = useAuth();
    const conversationId = input.conversationId && input.conversationId > 0 ? input.conversationId : null;
    const [open, setOpen] = useState(false);
    const [requestId, setRequestId] = useState("");
    const [templateId, setTemplateId] = useState<string | null>(null);
    const [values, setValues] = useState<Record<string, string>>({});
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const query = useQuery({
        queryKey: [CONVERSATION_TEMPLATES_QUERY_KEY, organizationId, conversationId],
        queryFn: () => fetchConversationTemplates(conversationId as number),
        enabled: open && Boolean(organizationId && conversationId),
        staleTime: 60_000,
        refetchOnWindowFocus: false,
    });
    const options = query.data;
    const selected = useMemo(
        () => options?.templates.find((template) => template.id === templateId) ?? null,
        [options?.templates, templateId],
    );

    const openDialog = useCallback(() => {
        setRequestId(newRequestId());
        setTemplateId(null);
        setValues({});
        setError(null);
        setOpen(true);
    }, []);

    const selectTemplate = useCallback((id: string) => {
        const template = options?.templates.find((entry) => entry.id === id);
        setTemplateId(id);
        setValues(template ? prefillTemplateValues(template.keys, options?.contactName ?? "") : {});
        setError(null);
    }, [options]);

    const missing = selected ? missingTemplateValues(selected.keys, values) : [];
    const blockedReason = !options
        ? null
        : !options.whatsappConnected
            ? "El negocio no tiene WhatsApp Cloud conectado en Integraciones: sin eso no se pueden enviar plantillas."
            : options.suppressed
                ? "Este cliente pidió no recibir mensajes de campañas: no se le puede enviar una plantilla."
                : options.templates.length === 0
                    ? "El negocio no tiene plantillas aprobadas por Meta. Se crean en Campañas → WhatsApp y chats → Plantillas."
                    : null;

    const send = useCallback(async () => {
        if (!conversationId || !selected || sending) return;
        setSending(true);
        setError(null);
        try {
            const payload = { conversationId, templateId: selected.id, values };
            let outcome = describeTemplateSendOutcome(await sendConversationTemplate({ ...payload, requestId }));
            if (outcome.kind === "retry") {
                // El intento anterior de esta ventana no salió: se reintenta con otra solicitud, una sola vez.
                const retryId = newRequestId();
                setRequestId(retryId);
                outcome = describeTemplateSendOutcome(await sendConversationTemplate({ ...payload, requestId: retryId }));
            }
            if (outcome.kind === "retry") throw new Error("No se pudo enviar la plantilla. Vuelve a intentarlo.");
            showToastNotice({ tone: outcome.tone, text: outcome.text });
            setOpen(false);
            input.onSent?.();
        } catch (sendError) {
            setError(sendError instanceof Error ? sendError.message : "No se pudo enviar la plantilla.");
        } finally {
            setSending(false);
        }
    }, [conversationId, selected, sending, values, requestId, input]);

    return {
        openDialog,
        dialogProps: {
            open,
            onOpenChange: (next: boolean) => { if (!sending) setOpen(next); },
            loading: query.isLoading,
            loadError: query.isError ? "No pudimos leer las plantillas. Cierra y vuelve a intentarlo." : null,
            blockedReason,
            templates: (options?.templates ?? []).map((template) => ({
                id: template.id,
                name: template.name,
                detail: [
                    template.category ? TEMPLATE_CATEGORY_TEXT[template.category.toUpperCase()] ?? template.category : null,
                    formatTemplatePrice(template.estimatedPriceUsd),
                ].filter(Boolean).join(" · "),
            })),
            selectedTemplateId: templateId,
            onSelectTemplate: selectTemplate,
            fields: (selected?.keys ?? []).map((key) => ({
                key,
                value: values[key] ?? "",
                placeholder: selected?.examples[key] ? `Ej.: ${selected.examples[key]}` : "",
            })),
            onChangeValue: (key: string, value: string) => setValues((current) => ({ ...current, [key]: value })),
            preview: selected ? renderTemplatePreview(selected, values) : "",
            priceLabel: selected ? formatTemplatePrice(selected.estimatedPriceUsd) : null,
            missingCount: missing.length,
            sending,
            error,
            canSend: Boolean(selected) && missing.length === 0 && !blockedReason && !sending,
            onSend: () => void send(),
        },
    };
};
