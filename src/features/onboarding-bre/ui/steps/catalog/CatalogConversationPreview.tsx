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
                <Badge variant={preview.isExample ? "secondary" : "default"} className="w-fit">Vista simulada</Badge>
                <CardTitle className="text-base leading-6 text-[#071D4F]">
                    Así usaría esta información tu asistente cuando el cliente consulte sobre tus productos o servicios y desee información más específica
                </CardTitle>
                <p className="text-sm leading-6 text-muted-foreground">
                    Da a conocer todos los productos o servicios que ofreces. Además, si el cliente pregunta por una opción, responde con la descripción y el precio que hayas registrado.
                </p>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="max-h-[560px] overflow-y-auto rounded-2xl">
                    <WhatsAppChatPreview
                        messages={preview.messages}
                        businessName={businessName || "Tu negocio"}
                    />
                </div>
            </CardContent>
        </Card>
    );
};
