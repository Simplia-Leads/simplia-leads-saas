import { useEffect, useState } from "react";
import { buildConversationPreview } from "@/domain/bre/conversationPreview";
import type { QualifyingRoutePreview } from "@/domain/bre/qualifyingRoutes";
import type { ConversationOptionsDraft } from "@/features/onboarding-bre/model/conversationOptions";
import type { BreLeadCaptureFieldV1, BreOperationalObjective } from "@/features/onboarding-bre/domain/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WhatsAppChatPreview, type ChatPreviewMessage } from "@/shared/ui/onboarding/examples/WhatsAppChatPreview";

const resultMessage = (
    result: QualifyingRoutePreview["result"],
    objective?: BreOperationalObjective,
): string => ({
    qualify: objective === "appointments"
        ? "Perfecto. Podemos continuar con la agendación de tu cita. Ahora te pediré los datos necesarios para reservar."
        : objective === "meetings"
            ? "Perfecto. Podemos continuar con la agendación de tu reunión. Ahora te pediré los datos necesarios para reservar."
            : "Perfecto. Podemos continuar con la agendación de tu cita o reunión. Ahora te pediré los datos necesarios para reservar.",
    handoff: "Gracias. Una persona de nuestro equipo continuará contigo.",
    disqualify: "Gracias por responder. Por ahora esta solicitud no aplica.",
})[result];

export const QualifyingConversationPreview = ({
    routes,
    businessName,
    fallbackQuestion,
    fallbackOptions,
    objective,
    leadFields,
    focusNodeKey,
    conversation,
}: {
    routes: QualifyingRoutePreview[];
    businessName: string;
    fallbackQuestion: string;
    fallbackOptions: string[];
    objective?: BreOperationalObjective;
    /** Con datos, cada ruta que llega a la agenda muestra lo que se le pediría (generales + de esa ruta). */
    leadFields?: BreLeadCaptureFieldV1[];
    /** Pregunta que se está editando: se prefiere una ruta que pase por ella. */
    focusNodeKey?: string | null;
    /** Opciones de conversación guardadas («Cómo conversa el asistente»). */
    conversation?: ConversationOptionsDraft;
}) => {
    const [selectedRouteId, setSelectedRouteId] = useState("ruta_1");
    const route = routes.find((item) => item.id === selectedRouteId) ?? routes[0];

    useEffect(() => {
        if (routes.length && !routes.some((item) => item.id === selectedRouteId)) setSelectedRouteId(routes[0].id);
    }, [routes, selectedRouteId]);
    useEffect(() => {
        if (!focusNodeKey) return;
        const preferred = routes.find((item) => item.steps.some((step) => step.nodeKey === focusNodeKey));
        if (preferred) setSelectedRouteId(preferred.id);
        // Solo al cambiar de pregunta: después, el negocio elige la ruta que quiera ver.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focusNodeKey]);

    // Una ruta que pide datos (agenda, o «Pedir datos antes de pasar al equipo») se arma con los textos reales
    // del asistente y la misma regla de datos que el runtime (buildConversationPreview, 2026-11-19).
    const messages: ChatPreviewMessage[] = route && leadFields && (route.result === "qualify" || route.collectsData)
        ? buildConversationPreview({
            objective: objective ?? "appointments",
            steps: route.steps,
            path: route.path,
            captures: route.captures,
            toTeam: route.collectsData === true,
            handoffFieldKeys: route.handoffFieldKeys,
            fields: leadFields,
            splitLeadRequest: conversation?.splitLeadRequest === true,
            contactOffer: conversation?.contactOffer ?? null,
        })
        : route
        ? [
            { from: "client", text: "Hola, quisiera conocer sus opciones." },
            ...route.steps.flatMap((step) => [
                { from: "bot" as const, text: step.question || "La pregunta aparecerá aquí." },
                { from: "client" as const, text: step.answer || "La respuesta del cliente aparecerá aquí." },
            ]),
            { from: "bot", text: resultMessage(route.result, objective) },
        ]
        : [
            { from: "client", text: "Hola, quisiera conocer sus opciones." },
            {
                from: "bot",
                text: `${fallbackQuestion}${fallbackOptions.length ? `\n${fallbackOptions.map((option, index) => `${index + 1}. ${option}`).join("\n")}` : ""}`,
            },
        ];

    return (
        <Card className="border-primary/20 bg-primary/[0.025] shadow-card lg:sticky lg:top-24">
            <CardHeader className="space-y-3 pb-3">
                <Badge className="w-fit">Vista simulada</Badge>
                <CardTitle className="text-base text-[#071D4F]">Así verá las preguntas tu cliente</CardTitle>
                {routes.length > 1 && (
                    <Select value={route?.id} onValueChange={setSelectedRouteId}>
                        <SelectTrigger aria-label="Ruta que se mostrará en la vista simulada"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {routes.map((item, index) => (
                                <SelectItem key={item.id} value={item.id}>Ruta {index + 1} · {item.steps.length} {item.steps.length === 1 ? "pregunta" : "preguntas"}{item.collectsData ? " · pasa al equipo" : ""}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </CardHeader>
            <CardContent>
                <WhatsAppChatPreview messages={messages} businessName={businessName || "Tu negocio"} />
            </CardContent>
        </Card>
    );
};
