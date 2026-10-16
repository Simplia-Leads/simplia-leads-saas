import { Eye, ListChecks } from "lucide-react";
import type { CatalogItem } from "@/domain/bre/catalog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buildCatalogConversationPreview } from "@/features/onboarding-bre/model/catalogConversationPreview";
import { WhatsAppChatPreview } from "@/shared/ui/onboarding/examples/WhatsAppChatPreview";

export const CatalogConversationPreview = ({ items, businessName }: { items: CatalogItem[]; businessName: string }) => {
    const preview = buildCatalogConversationPreview(items);
    return (
        <Card className="border-primary/20 bg-primary/[0.025] shadow-card lg:sticky lg:top-4">
            <CardHeader className="space-y-2 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant={preview.isExample ? "secondary" : "default"}>
                        {preview.isExample ? "Ejemplo" : "Vista previa en vivo"}
                    </Badge>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground"><Eye className="h-3.5 w-3.5" aria-hidden />No se envía</span>
                </div>
                <CardTitle className="text-base text-[#071D4F]">Así usaría esta información tu asistente</CardTitle>
                <p className="text-sm leading-6 text-muted-foreground">
                    Primero nombra lo que ofreces. Si el cliente pregunta por una opción, responde con la descripción y el precio que hayas registrado.
                </p>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="max-h-[560px] overflow-y-auto rounded-2xl">
                    <WhatsAppChatPreview
                        messages={preview.messages}
                        businessName={businessName || "Tu negocio"}
                        caption={preview.isExample
                            ? "Ejemplo ficticio. Agrega una ficha para verlo con tu información. No usa IA."
                            : "Se actualiza con tus fichas aunque todavía no las hayas guardado. No usa IA."}
                    />
                </div>
                <div className="flex gap-2 rounded-xl bg-white p-3 text-xs leading-5 text-muted-foreground">
                    <ListChecks className="mt-0.5 h-4 w-4 flex-none text-primary" aria-hidden />
                    <p>Si falta una descripción o un precio, la vista previa no lo inventa. Completa esos datos solo cuando quieras que el asistente pueda comunicarlos.</p>
                </div>
            </CardContent>
        </Card>
    );
};
