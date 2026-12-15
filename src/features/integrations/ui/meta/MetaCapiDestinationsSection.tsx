import { MessageCircle, RefreshCw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MetaWhatsAppAttributionInfo } from "@/components/meta/MetaWhatsAppAttributionInfo";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { useChatwootAccountId } from "@/hooks/useChatwootAccountId";
import { useMetaCapiConfig } from "@/hooks/useMetaCapiConfig";
import type { MetaCapiConfig, SaveMetaCapiConfigParams } from "@/domain/meta/metaCapiConfig";

const fieldClassName = "grid gap-2";

/** La ruta exacta de Meta para asociar un conjunto a mano, del manual v9. */
const MANUAL_ASSIGNMENT_PATH = "Configuración del negocio → Orígenes de datos → Conjuntos de datos "
    + "→ tu conjunto → Activos conectados → Conectar activos";

interface MetaCapiDestinationsSectionProps {
    form: SaveMetaCapiConfigParams;
    updateForm: (key: keyof SaveMetaCapiConfigParams, value: string) => void;
    disabled: boolean;
    config: MetaCapiConfig;
    normalizedSiteUrl: string;
    /** Lo que contestó el guardado sobre el conjunto de WhatsApp: se creó, ya existía, o no se pudo. */
    messagingDatasetNotice: string;
}

/**
 * Los DOS destinos de Meta Conversions API, separados a propósito (dueño, 2026-12-14): el negocio
 * no entendía que había dos conjuntos de datos distintos y que «WhatsApp con anuncio» va a otro.
 *
 * - **Destino general**: el conjunto que el negocio crea en Events Manager. Recibe las citas y
 *   ventas de la web, Instagram, Messenger, TikTok, Telegram, WhatsApp sin anuncio y las ventas
 *   registradas a mano.
 * - **Destino WhatsApp con anuncio**: el conjunto que cuelga de la cuenta de WhatsApp Business.
 *   Meta no deja crearlo desde Events Manager, lo crea Simplia Leads al guardar el WABA.
 */
export const MetaCapiDestinationsSection = ({
    form,
    updateForm,
    disabled,
    config,
    normalizedSiteUrl,
    messagingDatasetNotice,
}: MetaCapiDestinationsSectionProps) => {
    const chatwootAccountId = useChatwootAccountId();
    const {
        verifyAssignment,
        assignmentResult,
        assignmentError,
        verifyingAssignment,
    } = useMetaCapiConfig(chatwootAccountId !== null);

    const wabaTyped = (form.whatsappBusinessAccountId || "").trim();
    const wabaSaved = Boolean(config.messagingDatasetId) && wabaTyped === config.whatsappBusinessAccountId;

    // Crear el conjunto no basta: sin asociarlo a la cuenta publicitaria los avisos llegan pero no
    // sirven para optimizar campañas. El caché de `datasetAssignment` puede estar viejo, así que
    // «Verificar en Meta» lee el estado real.
    const describeAssignment = (key: "principal" | "whatsapp", datasetId: string) => {
        const fresh = assignmentResult?.assignments.find((entry) => entry.key === key);
        if (fresh) {
            if (!fresh.checked) return fresh.error || "No se pudo verificar en Meta.";
            return fresh.assigned
                ? `Asociada a la cuenta publicitaria ${fresh.adAccountId || ""}`.trim()
                : `Sin asociación. Hazlo en Meta: ${MANUAL_ASSIGNMENT_PATH}.`;
        }
        const cached = config.datasetAssignment?.[datasetId];
        if (cached?.assigned) return `Asociada a la cuenta publicitaria ${cached.ad_account_id || ""}`.trim();
        if (cached?.error) return `Falta asociarla. Hazlo en Meta: ${MANUAL_ASSIGNMENT_PATH}.`;
        return "Sin verificar. Pulsa «Verificar en Meta».";
    };

    return (
        <div className="space-y-4">
            <section className="rounded-lg border p-3">
                <p className="text-sm font-medium">Destino general</p>
                <p className="mt-1 text-xs text-muted-foreground">
                    Recibe las citas y ventas de tu web, Instagram, Messenger, TikTok, Telegram, WhatsApp sin anuncio
                    y las ventas que registras a mano.
                </p>

                <div className="mt-3 grid gap-4 lg:grid-cols-3">
                    <div className={fieldClassName}>
                        <Label htmlFor="meta-capi-dataset-id">ID del conjunto de datos</Label>
                        <Input
                            id="meta-capi-dataset-id"
                            value={form.datasetId}
                            onChange={(event) => updateForm("datasetId", event.target.value)}
                            placeholder="100000000000000"
                            disabled={disabled}
                        />
                        <p className="text-xs text-muted-foreground">
                            En Meta Events Manager, dentro de tu conjunto de datos.
                        </p>
                    </div>
                    <div className={fieldClassName}>
                        <Label htmlFor="meta-capi-event-source-url">Sitio web del negocio</Label>
                        <Input
                            id="meta-capi-event-source-url"
                            value={form.eventSourceUrl}
                            onChange={(event) => updateForm("eventSourceUrl", event.target.value)}
                            onBlur={() => { if (normalizedSiteUrl) updateForm("eventSourceUrl", normalizedSiteUrl); }}
                            placeholder="https://tunegocio.com/"
                            disabled={disabled}
                        />
                        {form.eventSourceUrl.trim() && !normalizedSiteUrl
                            ? <p className="text-xs text-destructive">Ingresa un sitio web válido, por ejemplo www.tunegocio.com.</p>
                            : <p className="text-xs text-muted-foreground">Puedes escribir www.tunegocio.com; añadiremos https:// al guardar.</p>}
                    </div>
                    <div className={fieldClassName}>
                        <Label htmlFor="meta-capi-system-name">Nombre del sistema</Label>
                        <Input
                            id="meta-capi-system-name"
                            value={form.systemName}
                            onChange={(event) => updateForm("systemName", event.target.value)}
                            placeholder="Simplia Leads"
                            disabled={disabled}
                        />
                        <p className="text-xs text-muted-foreground">Con este nombre verás la fuente en Meta.</p>
                    </div>
                </div>

                {config.datasetId ? (
                    <p className="mt-3 text-xs text-muted-foreground" role="status">
                        Conjunto {config.datasetId} · {describeAssignment("principal", config.datasetId)}
                    </p>
                ) : null}
            </section>

            <section className="rounded-lg border p-3">
                <div className="flex items-start gap-2">
                    <MessageCircle className="mt-0.5 h-4 w-4 text-emerald-600" />
                    <div>
                        <div className="flex items-center gap-1.5">
                            <p className="text-sm font-medium">Destino «WhatsApp con anuncio» (opcional)</p>
                            <MetaWhatsAppAttributionInfo />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                            Solo hace falta si anuncias con «clic a WhatsApp» y quieres saber qué anuncio trajo a cada
                            cliente. Si lo dejas vacío, todo sigue funcionando: esas conversaciones se avisan como
                            chat al destino general.
                        </p>
                        <IntegrationGuideButton
                            guideId="meta-whatsapp-anuncio"
                            label="Atribución de WhatsApp"
                            variant="link"
                            className="mt-1 h-auto justify-start p-0"
                        />
                    </div>
                </div>

                <div className="mt-3 grid gap-2 lg:max-w-[520px]">
                    <Label htmlFor="meta-capi-waba-id">ID de la cuenta de WhatsApp Business (WABA)</Label>
                    <Input
                        id="meta-capi-waba-id"
                        value={form.whatsappBusinessAccountId || ""}
                        onChange={(event) => updateForm("whatsappBusinessAccountId", event.target.value)}
                        placeholder="100000000000000"
                        disabled={disabled}
                    />
                    <p className="text-xs text-muted-foreground">
                        Meta Business Suite → Configuración del negocio → Cuentas → Cuentas de WhatsApp → elige la
                        cuenta y copia el ID que aparece bajo su nombre.
                    </p>
                </div>

                {wabaTyped ? (
                    <p className="mt-3 text-xs text-muted-foreground" role="status">
                        {wabaSaved
                            ? `Conjunto de WhatsApp ${config.messagingDatasetId} · ${describeAssignment("whatsapp", config.messagingDatasetId)}`
                            : "Guarda para crear el conjunto de WhatsApp. Puede tardar un minuto: Meta lo crea en ese momento."}
                    </p>
                ) : null}

                {messagingDatasetNotice ? (
                    <Alert className="mt-3">
                        <AlertDescription>{messagingDatasetNotice}</AlertDescription>
                    </Alert>
                ) : null}
            </section>

            <div className="flex flex-wrap items-center gap-2">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    disabled={!config.configured || verifyingAssignment}
                    onClick={() => { void verifyAssignment().catch(() => undefined); }}
                >
                    <RefreshCw className={`h-3.5 w-3.5 ${verifyingAssignment ? "animate-spin" : ""}`} />
                    {verifyingAssignment ? "Consultando a Meta..." : "Verificar en Meta"}
                </Button>
                <p className="text-xs text-muted-foreground">
                    Comprueba, en Meta, si tus conjuntos están asociados a la cuenta publicitaria.
                </p>
            </div>

            {assignmentError ? (
                <Alert variant="destructive">
                    <AlertDescription>
                        {assignmentError instanceof Error ? assignmentError.message : String(assignmentError)}
                    </AlertDescription>
                </Alert>
            ) : null}

            {/* Fuera de alcance por ahora (24-nov-2026): Messenger, Instagram y TikTok se avisan
                igual, como conversación, pero sin intentar saber de qué anuncio vinieron. */}
            <p className="text-xs text-muted-foreground">
                Messenger, Instagram y TikTok: sus citas y ventas se le avisan a Meta como conversación. Saber de qué
                anuncio vino el cliente en esos canales queda fuera de alcance por ahora.
            </p>
        </div>
    );
};
