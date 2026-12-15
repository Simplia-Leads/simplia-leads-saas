import { CheckCircle2, CircleAlert, Link2, RefreshCw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { useChatwootAccountId } from "@/hooks/useChatwootAccountId";
import { useMetaCapiConfig } from "@/hooks/useMetaCapiConfig";
import type {
    MetaCapiConfig,
    MetaDatasetAssignmentCheck,
    MetaDatasetAssignmentKey,
} from "@/domain/meta/metaCapiConfig";

/** Cómo llama el negocio a cada uno de los dos conjuntos de Simplia Leads. */
const DESTINATIONS: Array<{ key: MetaDatasetAssignmentKey; title: string; hint: string }> = [
    {
        key: "principal",
        title: "Destino general",
        hint: "El conjunto que creaste en Events Manager (WhatsApp sin anuncio y el resto de redes).",
    },
    {
        key: "whatsapp",
        title: "Destino «WhatsApp con anuncio»",
        hint: "Lo crea Simplia Leads cuando guardas el ID de tu cuenta de WhatsApp. En Meta su nombre termina en «Event Data».",
    },
];

/** Los conjuntos que terminan en «Event Data» son los que Meta crea para una cuenta de WhatsApp. */
/**
 * «Conjunto «nombre» · ID 123 · Portafolio «X»»: lo que el negocio necesita para reconocer el conjunto
 * en Meta. Antes de consultar solo se conoce el ID; después se suman el nombre y el portafolio que
 * devolvió Meta (si Meta no los devolvió, no se inventan).
 */
const describeDataset = (datasetId: string, check: MetaDatasetAssignmentCheck | undefined) => {
    const parts = [`Conjunto${check?.datasetName ? ` «${check.datasetName}»` : ""}`, `ID ${datasetId}`];
    if (check?.businessName || check?.businessId) {
        parts.push(`Portafolio ${check.businessName ? `«${check.businessName}»` : check.businessId}`);
    }
    return parts.join(" · ");
};

const isWhatsAppEventData = (name: string) => /event data\s*$/i.test(name.trim());

interface MetaCapiAdAccountDatasetsProps {
    config: MetaCapiConfig;
    disabled: boolean;
}

/**
 * «Conjuntos en tu cuenta publicitaria» (dueño, 2026-12-14). Reemplaza al botón «Verificar en Meta»,
 * que no se entendía. Hace tres cosas, en este orden:
 *
 * 1. Lee de Meta TODOS los conjuntos de la cuenta publicitaria conectada en Meta Ads Insights
 *    (solo informativo, para que el negocio vea qué hay dentro de su cuenta).
 * 2. Dice, para cada uno de los dos conjuntos de Simplia Leads, si ya está dentro de esa cuenta.
 * 3. Si falta, lo asocia con un clic. Si Meta no lo permite, muestra la guía con el video.
 *
 * Sin la asociación los eventos llegan a Meta, pero no sirven para optimizar campañas ni salen en
 * las columnas de Ads Manager.
 */
export const MetaCapiAdAccountDatasets = ({ config, disabled }: MetaCapiAdAccountDatasetsProps) => {
    const chatwootAccountId = useChatwootAccountId();
    const {
        verifyAssignment,
        assignmentResult,
        assignmentError,
        verifyingAssignment,
        assignDataset,
        assignDatasetError,
        resetAssignDataset,
        assigningDatasetKey,
    } = useMetaCapiConfig(chatwootAccountId !== null);

    const datasetIdFor = (key: MetaDatasetAssignmentKey) =>
        key === "principal" ? config.datasetId : config.messagingDatasetId;

    const present = DESTINATIONS.filter((destination) => Boolean(datasetIdFor(destination.key)));
    const check = (key: MetaDatasetAssignmentKey): MetaDatasetAssignmentCheck | undefined =>
        assignmentResult?.assignments.find((entry) => entry.key === key);

    const ourIds = new Set(present.map((destination) => datasetIdFor(destination.key)));

    const runCheck = () => {
        resetAssignDataset();
        void verifyAssignment().catch(() => undefined);
    };

    const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

    return (
        <section className="space-y-3 rounded-lg border p-3" aria-labelledby="meta-capi-ad-account-datasets">
            <div>
                <p id="meta-capi-ad-account-datasets" className="text-sm font-medium">
                    Conjuntos en tu cuenta publicitaria
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                    Para que Meta use tus citas y ventas al optimizar campañas, los dos conjuntos de datos tienen que
                    estar dentro de la cuenta publicitaria que conectaste en Meta Ads Insights. Aquí lo comprobamos y,
                    si falta alguno, lo asociamos con un clic. Usamos siempre el ID de cuenta publicitaria guardado
                    en Meta Ads Insights: si todavía no lo guardaste, primero pégalo ahí.
                </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    disabled={disabled || !config.configured || verifyingAssignment}
                    onClick={runCheck}
                >
                    <RefreshCw className={`h-3.5 w-3.5 ${verifyingAssignment ? "animate-spin" : ""}`} />
                    {verifyingAssignment
                        ? "Consultando a Meta..."
                        : assignmentResult ? "Volver a consultar" : "Comprobar en mi cuenta publicitaria"}
                </Button>
                {!config.configured ? (
                    <p className="text-xs text-muted-foreground">Guarda primero tu conjunto de datos para poder comprobarlo.</p>
                ) : null}
            </div>

            {assignmentError ? (
                <Alert variant="destructive">
                    <AlertDescription className="whitespace-pre-line">{errorText(assignmentError)}</AlertDescription>
                </Alert>
            ) : null}

            {present.length ? (
                <ul className="space-y-2">
                    {present.map((destination) => {
                        const datasetId = datasetIdFor(destination.key);
                        const fresh = check(destination.key);
                        const assigning = assigningDatasetKey === destination.key;
                        const cached = config.datasetAssignment?.[datasetId];
                        const known = fresh?.checked ?? false;
                        const assigned = known ? fresh?.assigned === true : cached?.assigned === true;

                        return (
                            <li key={destination.key} className="rounded-md border bg-muted/20 p-3">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium">{destination.title}</p>
                                        <p className="text-xs text-muted-foreground">{destination.hint}</p>
                                        <p className="mt-1 break-all text-xs text-muted-foreground">
                                            {describeDataset(datasetId, fresh)}
                                        </p>
                                    </div>
                                    {known && assigned ? (
                                        <Badge variant="outline" className="gap-1 border-emerald-300 text-emerald-700">
                                            <CheckCircle2 className="h-3 w-3" /> Ya está en tu cuenta
                                        </Badge>
                                    ) : known ? (
                                        <Badge variant="outline" className="gap-1 border-amber-300 text-amber-700">
                                            <CircleAlert className="h-3 w-3" /> Falta asociarlo
                                        </Badge>
                                    ) : fresh ? (
                                        <Badge variant="outline" className="gap-1">No se pudo verificar</Badge>
                                    ) : assigned ? (
                                        <Badge variant="outline" className="gap-1 border-emerald-300 text-emerald-700">
                                            <CheckCircle2 className="h-3 w-3" /> Asociado (sin comprobar hoy)
                                        </Badge>
                                    ) : (
                                        <Badge variant="outline" className="gap-1">Sin comprobar</Badge>
                                    )}
                                </div>

                                {fresh && !known ? (
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        {fresh.error || "Meta no contestó. Vuelve a consultar en un momento."}
                                    </p>
                                ) : null}

                                {known && !assigned ? (
                                    <div className="mt-3 flex flex-wrap items-center gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="gap-2"
                                            disabled={disabled || Boolean(assigningDatasetKey)}
                                            onClick={() => { void assignDataset(destination.key).catch(() => undefined); }}
                                        >
                                            <Link2 className="h-3.5 w-3.5" />
                                            {assigning ? "Asociando..." : "Asociar a mi cuenta publicitaria"}
                                        </Button>
                                        <span className="text-xs text-muted-foreground">
                                            Un clic: Meta lo agrega a la cuenta publicitaria que guardaste en Meta
                                            Ads Insights
                                            {assignmentResult?.adAccountId ? ` (act_${assignmentResult.adAccountId.replace(/^act_/, "")})` : ""}.
                                        </span>
                                    </div>
                                ) : null}
                            </li>
                        );
                    })}
                </ul>
            ) : null}

            {assignDatasetError ? (
                <Alert variant="destructive">
                    <AlertDescription className="space-y-2">
                        <p className="whitespace-pre-line">{errorText(assignDatasetError)}</p>
                        <p>
                            Si Meta no te deja asociarlo desde aquí, hazlo a mano: en la guía te mostramos, con un
                            video, cómo asignar el conjunto a tu cuenta publicitaria.
                        </p>
                        <IntegrationGuideButton
                            guideId="meta-asociar-dataset"
                            label="Ver cómo asociarlo a mano"
                            variant="outline"
                            className="mt-1"
                        />
                    </AlertDescription>
                </Alert>
            ) : null}

            {assignmentResult ? (
                <div className="space-y-2">
                    <p className="text-sm font-medium">
                        Todos los conjuntos de tu cuenta publicitaria
                        {assignmentResult.datasetsChecked ? ` (${assignmentResult.datasets.length})` : ""}
                    </p>
                    {assignmentResult.datasetsChecked ? (
                        assignmentResult.datasets.length ? (
                            <>
                                <ul className="space-y-1 text-xs">
                                    {assignmentResult.datasets.map((dataset) => {
                                        const ours = ourIds.has(dataset.id);
                                        return (
                                            <li key={dataset.id} className="flex flex-wrap items-center gap-2">
                                                <span className="font-medium">{dataset.name || "Sin nombre"}</span>
                                                <span className="text-muted-foreground">ID {dataset.id}</span>
                                                {dataset.businessName || dataset.businessId ? (
                                                    <span className="text-muted-foreground">
                                                        · Portafolio {dataset.businessName ? `«${dataset.businessName}»` : dataset.businessId}
                                                    </span>
                                                ) : null}
                                                {ours ? <Badge variant="secondary">De Simplia Leads</Badge> : null}
                                                {!ours && isWhatsAppEventData(dataset.name)
                                                    ? <Badge variant="outline">Event Data de WhatsApp</Badge>
                                                    : null}
                                            </li>
                                        );
                                    })}
                                </ul>
                                <p className="text-xs text-muted-foreground">
                                    Esta lista es solo informativa: aquí no se cambia nada.
                                </p>
                            </>
                        ) : (
                            <p className="text-xs text-muted-foreground">
                                Tu cuenta publicitaria todavía no tiene ningún conjunto de datos.
                            </p>
                        )
                    ) : (
                        <p className="text-xs text-muted-foreground">
                            No pudimos leer la lista completa{assignmentResult.datasetsError
                                ? `: ${assignmentResult.datasetsError}` : "."}
                        </p>
                    )}
                </div>
            ) : null}

            <div className="border-t pt-3">
                <p className="text-xs text-muted-foreground">
                    ¿Prefieres hacerlo tú mismo en Meta, o el botón no pudo hacerlo?
                </p>
                <IntegrationGuideButton
                    guideId="meta-asociar-dataset"
                    label="Guía: asignar el conjunto a la cuenta publicitaria"
                    className="mt-2"
                />
            </div>
        </section>
    );
};
