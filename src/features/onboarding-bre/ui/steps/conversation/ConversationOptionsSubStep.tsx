import { useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { CONTACT_OFFER_TEXT_MAX } from "@/domain/bre/contactOffer";
import {
    bookingReachable,
    largestDataRequest,
    previewRoutes,
    type ConversationPreviewField,
} from "@/domain/bre/conversationPreview";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
import type { OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import type { WizardStage } from "@/features/onboarding-bre/model/onboardingParts";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { LoadingOverlay, projectKey, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { conversationOptionsFromTree, type ConversationOptionsDraft } from "@/features/onboarding-bre/model/conversationOptions";
import { ContactOfferOption } from "@/shared/ui/conversation-options/ContactOfferOption";
import { ConversationOptionsPreview } from "@/shared/ui/conversation-options/ConversationOptionsPreview";
import { LeadMessagesOption } from "@/shared/ui/conversation-options/LeadMessagesOption";

/**
 * «Cómo conversa el asistente» (Plan 7, paso 5, 2026-11-19): el último subpaso de los datos del onboarding.
 * Con preguntas filtro va después de «Configurar preguntas y rutas»; sin ellas, después de «Datos propios».
 * Las mismas dos opciones que Ajustes (`LeadMessagesOption`, `ContactOfferOption`) con la conversación del
 * negocio al lado. Guarda con `save_conversation_options`, que solo escribe `split_lead_request` y
 * `offer_contact_*` y no mueve el paso del onboarding. «Ahora no» sigue sin guardar: se puede cambiar en Ajustes.
 */
export const ConversationOptionsSubStep = ({
    project,
    stage,
    tree,
    fields,
    onBack,
    onDone,
}: {
    project: OnboardingBreProjectV1;
    /** El paso que lo contiene: separa el borrador local de cada uno. */
    stage: WizardStage;
    /** El árbol recién guardado (o `null` sin preguntas filtro): define las rutas de la vista previa. */
    tree: QualifyingTree | null;
    fields: ConversationPreviewField[];
    onBack: () => void;
    onDone: () => void;
}) => {
    const queryClient = useQueryClient();
    const objective = project.operationalObjective?.objective === "appointments" ? "appointments" : "meetings";
    const initial = useMemo(() => conversationOptionsFromTree(project.qualifyingTree), [project.qualifyingTree]);
    const draft = useStepDraft<ConversationOptionsDraft>(project.id, stage, initial, "conversation");
    const value = draft.value;
    const routes = useMemo(() => previewRoutes(tree), [tree]);
    const reachable = bookingReachable(routes);
    const largest = useMemo(() => largestDataRequest(routes, fields), [routes, fields]);
    const tooLong = value.contactOffer.text.trim().length > CONTACT_OFFER_TEXT_MAX;
    const contactOffer = { ...value.contactOffer, enabled: value.contactOffer.enabled && reachable };

    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveConversationOptions({
            projectId: project.id,
            splitLeadRequest: value.splitLeadRequest,
            offerContactEnabled: contactOffer.enabled,
            offerContactText: contactOffer.text.trim() || null,
            offerContactMoment: contactOffer.moment,
        }),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Listo. Ahora revisa y crea tu asistente.");
            onDone();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    return (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)]">
            {mutation.isPending && <LoadingOverlay />}
            <div className="min-w-0 space-y-4">
                <Card className="shadow-card">
                    <CardContent className="space-y-5 pt-6">
                        <div>
                            <h3 className="font-display text-lg font-bold text-[#071D4F]">Cómo conversa tu asistente</h3>
                            <p className="mt-1 text-sm leading-6 text-muted-foreground">
                                Dos opciones sobre la forma de pedir los datos. Puedes dejarlas apagadas y cambiarlas
                                después en Ajustes → Asistente de Ventas. A la derecha ves cómo queda con tu configuración.
                            </p>
                        </div>
                        <LeadMessagesOption
                            checked={value.splitLeadRequest}
                            onCheckedChange={(splitLeadRequest) => draft.setValue((current) => ({ ...current, splitLeadRequest }))}
                            largestRequest={largest}
                        />
                        <Separator />
                        <ContactOfferOption
                            value={value.contactOffer}
                            onChange={(next) => draft.setValue((current) => ({ ...current, contactOffer: next }))}
                            objective={objective}
                            bookingReachable={reachable}
                        />
                    </CardContent>
                </Card>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button type="button" variant="outline" className="min-h-11" onClick={onBack}><ChevronLeft className="mr-1 h-4 w-4" />Volver a los datos</Button>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="ghost" className="min-h-11" disabled={mutation.isPending} onClick={onDone}>Ahora no</Button>
                        <Button type="button" size="lg" className="min-h-12" disabled={mutation.isPending || tooLong} onClick={() => mutation.mutate()}>
                            {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Guardar y continuar
                        </Button>
                    </div>
                </div>
            </div>
            <div className="space-y-2 xl:sticky xl:top-24">
                <p className="text-sm font-semibold text-[#071D4F]">Así conversará tu asistente</p>
                <ConversationOptionsPreview
                    objective={objective}
                    routes={routes}
                    fields={fields}
                    splitLeadRequest={value.splitLeadRequest}
                    contactOffer={contactOffer}
                    businessName={project.name}
                />
            </div>
        </div>
    );
};
