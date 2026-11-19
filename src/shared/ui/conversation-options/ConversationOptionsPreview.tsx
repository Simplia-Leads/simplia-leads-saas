import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    buildConversationPreview,
    previewLeadFields,
    type ConversationPreviewField,
    type PreviewRoute,
} from "@/domain/bre/conversationPreview";
import type { ContactOfferMoment } from "@/domain/bre/contactOffer";
import { WhatsAppChatPreview } from "@/shared/ui/onboarding/examples/WhatsAppChatPreview";

/**
 * Vista previa de «Cómo conversa el asistente» con la configuración del negocio (Plan 7, 2026-11-19): su ruta,
 * sus datos, el reparto en varios mensajes y la oferta de contacto, con los textos reales del asistente
 * (`buildConversationPreview`). Arranca en la ruta que más datos pide, que es donde más se nota la diferencia.
 */
export const ConversationOptionsPreview = ({
    objective,
    routes,
    fields,
    splitLeadRequest,
    contactOffer,
    businessName,
}: {
    objective: "appointments" | "meetings";
    routes: PreviewRoute[];
    fields: ConversationPreviewField[];
    splitLeadRequest: boolean;
    contactOffer: { enabled: boolean; text: string; moment: ContactOfferMoment };
    businessName?: string;
}) => {
    const busiest = useMemo(() => routes.reduce<PreviewRoute | null>((best, route) => {
        if (!best) return route;
        return previewLeadFields({ fields, ...route }).length > previewLeadFields({ fields, ...best }).length ? route : best;
    }, null), [routes, fields]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const route = routes.find((item) => item.id === selectedId) ?? busiest;

    if (!route) {
        return (
            <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                Ninguna respuesta de tus preguntas lleva a pedir datos: el asistente pasa todo a tu equipo.
            </p>
        );
    }
    const messages = buildConversationPreview({
        objective, steps: route.steps, path: route.path, captures: route.captures, toTeam: route.toTeam,
        handoffFieldKeys: route.handoffFieldKeys,
        fields, splitLeadRequest, contactOffer, showOfferAccepted: contactOffer.enabled,
    });

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge className="w-fit">Vista simulada</Badge>
                {routes.length > 1 && (
                    <Select value={route.id} onValueChange={setSelectedId}>
                        <SelectTrigger className="min-h-10 w-full sm:w-80" aria-label="Ruta que se muestra en la vista simulada"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {routes.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
                        </SelectContent>
                    </Select>
                )}
            </div>
            <WhatsAppChatPreview
                messages={messages}
                businessName={businessName || "Tu negocio"}
                caption="Con tu configuración. Los horarios los escribe el asistente según tu agenda; aquí son de ejemplo."
            />
        </div>
    );
};
