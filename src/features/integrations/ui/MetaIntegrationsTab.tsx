import { ReactNode } from "react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isFeatureLockedForTier, type PlanTier } from "@/domain/billing/planTier";
import { PlanLockedOverlay } from "@/shared/ui/PlanLockedOverlay";
import { MetaAdsConfigCard } from "./MetaAdsConfigCard";
import { MetaCapiConfigCard } from "./MetaCapiConfigCard";
import { MetaCredentialCard } from "./MetaCredentialCard";

interface MetaIntegrationsTabProps {
    tier: PlanTier;
}

/**
 * Cada integración va numerada y con su línea: antes las dos tarjetas iban pegadas y no se
 * distinguía dónde terminaba una («ahorita como que se ve todo muy unido», dueño 2026-12-14).
 */
const NumberedSection = ({ step, title, hint, children }: {
    step: number;
    title: string;
    hint: string;
    children: ReactNode;
}) => (
    <section className="space-y-3">
        <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#773AFB] text-xs font-semibold text-white">
                {step}
            </span>
            <div>
                <p className="text-sm font-semibold text-[#071D4F]">{title}</p>
                <p className="text-xs text-muted-foreground">{hint}</p>
            </div>
        </div>
        {children}
    </section>
);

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

    // La credencial también está bajo el candado de prueba: `save_credential` devuelve 403 igual
    // que `save_config` (`_shared/plan-tier.ts`).
    const credentialLocked = adsLocked && capiLocked;

    return (
        <div className="space-y-8">
            <Card>
                <CardHeader>
                    <CardTitle className="text-base">Publicidad y conversiones en Meta</CardTitle>
                    <CardDescription>
                        Dos conexiones opcionales e independientes: una trae el rendimiento de tus campañas al
                        dashboard, la otra le avisa a Meta cuando un lead agenda o compra. Las dos usan el mismo
                        token, que se guarda una sola vez aquí arriba. Si no anuncias en Meta, puedes dejarlas sin
                        configurar. Para conectar Facebook o Instagram como canal de conversación, ve a la pestaña{" "}
                        <strong>Canales</strong>.
                    </CardDescription>
                </CardHeader>
            </Card>

            {/*
              El candado es solo la vista bloqueada: el control real es el 403
              que devuelven meta-campaign-insights/meta-capi en save_config
              cuando la organización está en prueba (SL-PMO-011 §4).
            */}
            {credentialLocked ? (
                <PlanLockedOverlay
                    title="Tu conexión con Meta"
                    description="Conectar tu cuenta de Meta se habilita en el plan completo."
                >
                    <MetaCredentialCard />
                </PlanLockedOverlay>
            ) : (
                <MetaCredentialCard />
            )}

            <div className="border-t pt-2" />

            <NumberedSection
                step={1}
                title="Meta Ads Insights"
                hint="Trae el gasto y los resultados de tus campañas al dashboard, en Tendencias."
            >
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
            </NumberedSection>

            <div className="border-t pt-2" />

            <NumberedSection
                step={2}
                title="Meta Conversions API"
                hint="Le avisa a Meta cuando un lead agenda una cita o compra, para que optimice tus anuncios."
            >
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
            </NumberedSection>
        </div>
    );
};
