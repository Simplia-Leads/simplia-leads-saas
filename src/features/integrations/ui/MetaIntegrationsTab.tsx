import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isFeatureLockedForTier, type PlanTier } from "@/domain/billing/planTier";
import { PlanLockedOverlay } from "@/shared/ui/PlanLockedOverlay";
import { MetaAdsConfigCard } from "./MetaAdsConfigCard";
import { MetaCapiConfigCard } from "./MetaCapiConfigCard";

interface MetaIntegrationsTabProps {
    tier: PlanTier;
}

/**
 * Pestaña "Meta Ads y CAPI" de /integraciones (SL-PMO-014). Los dos productos
 * son OPCIONALES: un negocio que no hace publicidad en Meta no necesita nada de
 * esto y su asistente funciona igual.
 *
 * Ojo con el nombre: aquí NO se conectan Facebook ni Instagram como canales de
 * conversación — eso vive en la pestaña "Canales" (SL-PMO-013).
 */
export const MetaIntegrationsTab = ({ tier }: MetaIntegrationsTabProps) => {
    const adsLocked = isFeatureLockedForTier(tier, "meta_ads_insights");
    const capiLocked = isFeatureLockedForTier(tier, "meta_capi");

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle className="text-base">Publicidad en Meta</CardTitle>
                    <CardDescription>
                        Dos conexiones opcionales e independientes: una trae el rendimiento de tus campañas al
                        dashboard, la otra le avisa a Meta cuando un lead agenda o compra. Si no anuncias en Meta,
                        puedes dejar ambas sin configurar. Para conectar Facebook o Instagram como canal de
                        conversación, ve a la pestaña <strong>Canales</strong>.
                    </CardDescription>
                </CardHeader>
            </Card>

            {/*
              El candado es solo la vista bloqueada: el control real es el 403
              que devuelven meta-campaign-insights/meta-capi en save_config
              cuando la organización está en prueba (SL-PMO-011 §4).
            */}
            {adsLocked ? (
                <PlanLockedOverlay
                    title="Meta Ads Insights"
                    description="Ver el rendimiento de tus campañas de Meta se habilita en el plan completo."
                >
                    <MetaAdsConfigCard />
                </PlanLockedOverlay>
            ) : (
                <MetaAdsConfigCard />
            )}

            {capiLocked ? (
                <PlanLockedOverlay
                    title="Meta Conversions API"
                    description="El envío de eventos de conversión a Meta se habilita en el plan completo."
                >
                    <MetaCapiConfigCard />
                </PlanLockedOverlay>
            ) : (
                <MetaCapiConfigCard />
            )}
        </div>
    );
};
