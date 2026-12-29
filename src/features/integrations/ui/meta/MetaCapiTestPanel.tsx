import { useMemo, useState } from "react";
import { Eye, MousePointerClick, Send, TestTube2 } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getGuayaquilDateString, getGuayaquilTimeString } from "@/lib/guayaquilTime";
import { useAuth } from "@/context/useAuth";
import { useChatwootAccountId } from "@/hooks/useChatwootAccountId";
import { useMetaCapiConfig } from "@/hooks/useMetaCapiConfig";
import { MetaCapiRequestError } from "@/infrastructure/supabase/MetaCapiClient";
import {
    META_CAPI_DEFAULT_CONFIG,
    META_CAPI_DEFAULT_TEST_EVENT,
    META_CAPI_NO_AD_CHANNELS,
    META_CAPI_TEST_KINDS,
    META_CAPI_TEST_SCENARIOS,
    type MetaCapiEventResponse,
    type MetaCapiTestKind,
    type MetaCapiTestScenario,
    type TestMetaCapiEventParams,
} from "@/domain/meta/metaCapiConfig";
import { DEFAULT_META_GRAPH_VERSION } from "@/domain/meta/metaGraphVersion";
import { AdClickPickerDialog } from "./AdClickPickerDialog";

const fieldClassName = "grid gap-2";

const getErrorMessage = (error: unknown) => {
    if (!error) return "";
    if (error instanceof Error) return error.message;
    return String(error);
};

/**
 * «Enviar un evento de prueba». Vive aparte de la configuración porque es otra cosa: la
 * configuración se guarda, la prueba se manda.
 *
 * Reglas del dueño (2026-12-14):
 * - El **código de Probar eventos** solo existe aquí, nunca en el formulario de configuración, y
 *   no se guarda: Meta da uno distinto por conjunto de datos y solo vale mientras la sesión de
 *   Probar eventos está abierta.
 * - **«Ver parámetros» es solo de Simplia** (`isAdminViewingAs`): al negocio le sobra el volcado
 *   del payload, le basta con enviar y leer lo que contestó Meta.
 * - **«WhatsApp con anuncio» exige el WABA guardado**: sin él no existe el conjunto de WhatsApp,
 *   que es adonde iría el aviso, así que la opción sale deshabilitada y lo dice.
 */
export const MetaCapiTestPanel = () => {
    const { isAdminViewingAs } = useAuth();
    const chatwootAccountId = useChatwootAccountId();
    const {
        config,
        testEvent,
        testEventError,
        resetTestEvent,
        testingEvent,
    } = useMetaCapiConfig(chatwootAccountId !== null);

    const effectiveConfig = useMemo(() => ({ ...META_CAPI_DEFAULT_CONFIG, ...config }), [config]);
    const hasWaba = Boolean(effectiveConfig.messagingDatasetId);

    // La fecha y la hora arrancan en "ahora": una prueba fechada a las 15:00 de hoy, mandada a las
    // nueve de la mañana, es una cita en el futuro y confunde al leer Events Manager.
    const [testForm, setTestForm] = useState<TestMetaCapiEventParams>({
        ...META_CAPI_DEFAULT_TEST_EVENT,
        appointmentDate: getGuayaquilDateString(),
        appointmentTime: getGuayaquilTimeString(),
    });
    const [testScenario, setTestScenario] = useState<MetaCapiTestScenario>("no_ad");
    const [testKind, setTestKind] = useState<MetaCapiTestKind>("appointment");
    const [saleAmount, setSaleAmount] = useState("100");
    const [testChannel, setTestChannel] = useState("instagram");
    const [testCtwaClid, setTestCtwaClid] = useState("");
    const [adClickPickerOpen, setAdClickPickerOpen] = useState(false);
    // El código de Probar eventos es distinto en cada conjunto de datos: uno por prueba.
    const [testCodes, setTestCodes] = useState<Record<MetaCapiTestScenario, string>>({ whatsapp_ad: "", no_ad: "" });
    const [lastTestResult, setLastTestResult] = useState("");
    const [testOutcome, setTestOutcome] = useState<MetaCapiEventResponse | null>(null);
    const [testAction, setTestAction] = useState<"preview" | "send" | null>(null);

    const activeTestCode = testCodes[testScenario].trim();
    const testDatasetId = testScenario === "whatsapp_ad"
        ? effectiveConfig.messagingDatasetId
        : effectiveConfig.datasetId;
    const amountNumber = Number(saleAmount.replace(",", "."));
    const amountOk = testKind === "appointment" || (Number.isFinite(amountNumber) && amountNumber > 0);
    const canPreviewTest = Boolean(effectiveConfig.configured)
        && (testScenario === "no_ad" || hasWaba)
        && amountOk;
    const canRunTest = canPreviewTest && Boolean(activeTestCode);

    const testErrorMessage = getErrorMessage(testEventError);
    const metaError = testEventError instanceof MetaCapiRequestError ? testEventError.metaError : null;

    const resetTestOutcome = () => {
        resetTestEvent();
        setLastTestResult("");
        setTestOutcome(null);
    };

    const updateTestLead = (key: "fullName" | "email" | "phone", value: string) => {
        resetTestOutcome();
        setTestForm((prev) => ({ ...prev, lead: { ...prev.lead, [key]: value } }));
    };

    const updateTestForm = (key: "appointmentDate" | "appointmentTime", value: string) => {
        resetTestOutcome();
        setTestForm((prev) => ({ ...prev, [key]: value }));
    };

    const runTest = async (preview: boolean) => {
        if (testingEvent || (preview ? !canPreviewTest : !canRunTest)) return;
        setTestAction(preview ? "preview" : "send");
        setLastTestResult("");
        setTestOutcome(null);
        try {
            const result = await testEvent({
                ...testForm,
                scenario: testScenario,
                channel: testScenario === "whatsapp_ad" ? "whatsapp" : testChannel,
                ctwaClid: testScenario === "whatsapp_ad" ? testCtwaClid.trim() || undefined : undefined,
                // La venta se manda como Purchase con su monto: Meta exige `value` en ese evento.
                eventName: testKind === "sale" ? "Purchase" : undefined,
                value: testKind === "sale" ? amountNumber : undefined,
                testEventCode: activeTestCode || undefined,
                preview,
            });
            setTestOutcome(result);
            if (result.skipped) {
                setLastTestResult(`${preview ? "Producción no mandaría este aviso" : "Meta CAPI omitido"}: ${result.reason || "sin datos suficientes."}`);
                return;
            }
            if (preview) {
                setLastTestResult("Estos son los parámetros exactos que se mandarían. Todavía no se envió nada a Meta.");
                return;
            }
            const received = Number((result.response as { events_received?: unknown } | undefined)?.events_received);
            const confirmation = Number.isFinite(received) && received > 0
                ? `Meta confirmó ${received} evento${received === 1 ? "" : "s"} recibido${received === 1 ? "" : "s"}.`
                : "Meta aceptó el evento de prueba.";
            setLastTestResult(result.eventId ? `${confirmation} ID: ${result.eventId}` : confirmation);
        } catch {
            // El error ya se muestra con testEventError y el detalle literal de Meta.
        } finally {
            setTestAction(null);
        }
    };

    // Meta acepta el evento aunque el código no sea de una sesión activa de Probar eventos, y en
    // ese caso lo cuenta como real. Lo dice en `messages`: se muestra tal cual.
    const metaMessages = useMemo(() => {
        const messages = (testOutcome?.response as { messages?: unknown } | undefined)?.messages;
        return Array.isArray(messages) ? messages.map((message) => String(message)) : [];
    }, [testOutcome]);
    const testCodeNotActive = metaMessages.some((message) => /does not match an active Test Events session/i.test(message));

    const blockedReason = !effectiveConfig.configured
        ? "Guarda primero la configuración para habilitar las pruebas."
        : testScenario === "whatsapp_ad" && !hasWaba
            ? "Conecta WhatsApp y guarda tu WABA arriba para esta prueba."
            : !amountOk
                ? "Escribe el monto de la venta: Meta exige un valor mayor que cero."
                : !activeTestCode
                    ? "Pega el código de Probar eventos de ese conjunto para poder enviarla."
                    : "";

    return (
        <Accordion type="single" collapsible>
            <AccordionItem value="probar" className="border-b-0">
                <AccordionTrigger className="text-sm">
                    <span className="flex items-center gap-2">
                        <TestTube2 className="h-4 w-4 text-[#773AFB]" />
                        Enviar un evento de prueba
                    </span>
                </AccordionTrigger>
                <AccordionContent className="space-y-4 pt-2">
                    <p className="text-sm text-muted-foreground">
                        Manda un aviso de mentira a Meta para comprobar que la conexión funciona. Con el código de
                        Probar eventos, Meta lo muestra en esa pantalla y no lo cuenta como una conversión real.
                    </p>

                    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo de prueba">
                        {META_CAPI_TEST_SCENARIOS.map((option) => {
                            const selected = testScenario === option.value;
                            // Sin cuenta de WhatsApp no existe el conjunto de WhatsApp: esta prueba
                            // no tiene adónde ir, y antes fallaba con un error de Meta.
                            const disabled = testingEvent || (option.value === "whatsapp_ad" && !hasWaba);
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={selected}
                                    onClick={() => {
                                        setTestScenario(option.value);
                                        resetTestOutcome();
                                    }}
                                    disabled={disabled}
                                    className={`rounded-md border p-3 text-left transition-colors ${selected
                                        ? "border-[#773AFB] bg-[#773AFB]/5"
                                        : "hover:bg-muted/40"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                                >
                                    <p className="text-sm font-medium">{option.label}</p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        {option.value === "whatsapp_ad" && !hasWaba
                                            ? "Próximamente: conecta WhatsApp y guarda tu cuenta de WhatsApp Business arriba. Mientras tanto funcionan WhatsApp sin anuncio y las demás redes."
                                            : option.hint}
                                    </p>
                                </button>
                            );
                        })}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Acción que se simula">
                        {META_CAPI_TEST_KINDS.map((option) => {
                            const selected = testKind === option.value;
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={selected}
                                    onClick={() => {
                                        setTestKind(option.value);
                                        resetTestOutcome();
                                    }}
                                    disabled={testingEvent}
                                    className={`rounded-md border p-3 text-left transition-colors ${selected
                                        ? "border-[#773AFB] bg-[#773AFB]/5"
                                        : "hover:bg-muted/40"}`}
                                >
                                    <p className="text-sm font-medium">{option.label}</p>
                                    <p className="mt-1 text-xs text-muted-foreground">{option.hint}</p>
                                </button>
                            );
                        })}
                    </div>

                    <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                        {testScenario === "whatsapp_ad" ? (
                            <>Se manda <strong>{testKind === "sale" ? "Purchase" : "QualifiedLead"}</strong> con{" "}
                            <strong>business_messaging</strong> al conjunto de WhatsApp{" "}
                            <strong>{effectiveConfig.messagingDatasetId || "—"}</strong>, con el clic del anuncio
                            (<code>ctwa_clid</code>) y tu cuenta de WhatsApp. Meta comprueba que el clic sea real y de
                            tu cuenta.
                            <span className="mt-2 block rounded border border-amber-200 bg-amber-50 p-2 text-amber-900">
                                <strong>Aviso:</strong> Meta solo acepta un clic de anuncio (<code>ctwa_clid</code>) de
                                hace <strong>menos de 7 días</strong>. Si esta prueba falla, lo más probable es que el
                                clic sea más viejo, inventado, o de un anuncio de otro número de WhatsApp: prueba con
                                una conversación que haya llegado desde un anuncio esta misma semana.
                            </span></>
                        ) : (
                            <>Se manda <strong>{testKind === "sale" ? "Purchase" : (effectiveConfig.eventName || "Schedule")}</strong>{" "}
                            con <strong>chat</strong> al conjunto principal{" "}
                            <strong>{effectiveConfig.datasetId || "configurado arriba"}</strong>. Por ahí entran
                            Instagram, Messenger, TikTok, Telegram, WhatsApp sin anuncio, tu web y las ventas que
                            registras a mano.</>
                        )}
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                        {testScenario === "no_ad" ? (
                            <div className={fieldClassName}>
                                <Label htmlFor="meta-capi-test-channel">Red social</Label>
                                <Select
                                    value={testChannel}
                                    onValueChange={(value) => {
                                        setTestChannel(value);
                                        resetTestOutcome();
                                    }}
                                    disabled={testingEvent}
                                >
                                    <SelectTrigger id="meta-capi-test-channel">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {META_CAPI_NO_AD_CHANNELS.map((channel) => (
                                            <SelectItem key={channel.value} value={channel.value}>{channel.label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        ) : (
                            <div className={fieldClassName}>
                                <Label htmlFor="meta-capi-test-ctwa">Clic del anuncio (ctwa_clid)</Label>
                                <div className="flex gap-2">
                                    <Input
                                        id="meta-capi-test-ctwa"
                                        value={testCtwaClid}
                                        onChange={(event) => {
                                            setTestCtwaClid(event.target.value);
                                            resetTestOutcome();
                                        }}
                                        placeholder="Vacío = el clic real más reciente de tus conversaciones"
                                        disabled={testingEvent}
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="shrink-0 gap-2"
                                        onClick={() => setAdClickPickerOpen(true)}
                                        disabled={testingEvent}
                                    >
                                        <MousePointerClick className="h-4 w-4" />
                                        Consultar ctwa_clid
                                    </Button>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    Meta rechaza los clics inventados. Si lo dejas vacío usamos el último que llegó a
                                    tus conversaciones desde un anuncio; si todavía no llegó ninguno, pega uno real.
                                </p>
                                <p className="text-xs font-medium text-amber-700">
                                    El clic tiene que ser de hace menos de 7 días.
                                </p>
                            </div>
                        )}
                        <div className={fieldClassName}>
                            <Label htmlFor="meta-capi-test-code">Código de evento de prueba</Label>
                            <Input
                                id="meta-capi-test-code"
                                value={testCodes[testScenario]}
                                onChange={(event) => {
                                    const value = event.target.value;
                                    setTestCodes((prev) => ({ ...prev, [testScenario]: value }));
                                    resetTestOutcome();
                                }}
                                placeholder="TEST12345"
                                autoComplete="off"
                                disabled={testingEvent}
                            />
                            <p className="text-xs text-muted-foreground">
                                Events Manager → conjunto <strong>{testDatasetId || "—"}</strong> → Probar eventos →
                                copia el código. Cada conjunto tiene el suyo y cambia cada vez que abres esa pantalla,
                                por eso no se guarda.
                            </p>
                        </div>
                    </div>

                    <div className="grid gap-4 lg:grid-cols-5">
                        <div className={fieldClassName}>
                            <Label htmlFor="meta-capi-test-name">Nombre</Label>
                            <Input
                                id="meta-capi-test-name"
                                value={testForm.lead.fullName || ""}
                                onChange={(event) => updateTestLead("fullName", event.target.value)}
                                disabled={testingEvent}
                            />
                        </div>
                        <div className={fieldClassName}>
                            <Label htmlFor="meta-capi-test-email">Correo</Label>
                            <Input
                                id="meta-capi-test-email"
                                value={testForm.lead.email || ""}
                                onChange={(event) => updateTestLead("email", event.target.value)}
                                disabled={testingEvent}
                            />
                        </div>
                        <div className={fieldClassName}>
                            <Label htmlFor="meta-capi-test-phone">Teléfono</Label>
                            <Input
                                id="meta-capi-test-phone"
                                value={testForm.lead.phone || ""}
                                onChange={(event) => updateTestLead("phone", event.target.value)}
                                placeholder="+593 98 026 7511"
                                disabled={testingEvent}
                            />
                            <p className="text-xs text-muted-foreground">
                                Con código de país. El «+» y los espacios se quitan solos.
                            </p>
                        </div>
                        <div className={fieldClassName}>
                            <Label htmlFor="meta-capi-test-date">
                                {testKind === "sale" ? "Fecha de la venta" : "Fecha de la cita"}
                            </Label>
                            <Input
                                id="meta-capi-test-date"
                                type="date"
                                value={testForm.appointmentDate}
                                onChange={(event) => updateTestForm("appointmentDate", event.target.value)}
                                disabled={testingEvent}
                            />
                        </div>
                        {testKind === "sale" ? (
                            <div className={fieldClassName}>
                                <Label htmlFor="meta-capi-test-amount">Monto (USD)</Label>
                                <Input
                                    id="meta-capi-test-amount"
                                    inputMode="decimal"
                                    value={saleAmount}
                                    onChange={(event) => {
                                        setSaleAmount(event.target.value);
                                        resetTestOutcome();
                                    }}
                                    disabled={testingEvent}
                                />
                            </div>
                        ) : (
                            <div className={fieldClassName}>
                                <Label htmlFor="meta-capi-test-time">Hora de la cita</Label>
                                <Input
                                    id="meta-capi-test-time"
                                    type="time"
                                    step="1"
                                    value={testForm.appointmentTime}
                                    onChange={(event) => updateTestForm("appointmentTime", event.target.value)}
                                    disabled={testingEvent}
                                />
                            </div>
                        )}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                        {blockedReason && !testingEvent ? (
                            <p className="text-xs text-muted-foreground sm:mr-auto">{blockedReason}</p>
                        ) : null}
                        {/* El volcado del payload es una herramienta de Simplia, no del negocio. */}
                        {isAdminViewingAs ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => void runTest(true)}
                                disabled={!canPreviewTest || testingEvent}
                                className="gap-2"
                            >
                                <Eye className="h-4 w-4" />
                                {testingEvent && testAction === "preview" ? "Armando..." : "Ver parámetros"}
                            </Button>
                        ) : null}
                        <Button
                            type="button"
                            onClick={() => void runTest(false)}
                            disabled={!canRunTest || testingEvent}
                            className="gap-2"
                        >
                            <Send className="h-4 w-4" />
                            {testingEvent && testAction === "send" ? "Enviando..." : "Enviar prueba"}
                        </Button>
                    </div>

                    {testErrorMessage ? (
                        <Alert variant="destructive">
                            {/* El mensaje trae el texto literal de Meta primero y nuestra ayuda después. */}
                            <AlertDescription className="whitespace-pre-line">{testErrorMessage}</AlertDescription>
                        </Alert>
                    ) : null}
                    {metaError?.fbtraceId ? (
                        <p className="text-xs text-muted-foreground">
                            Referencia de Meta para soporte: <code>{metaError.fbtraceId}</code>
                            {metaError.subcode ? ` · subcódigo ${metaError.subcode}` : ""}
                        </p>
                    ) : null}
                    {lastTestResult ? (
                        <Alert>
                            <AlertDescription>{lastTestResult}</AlertDescription>
                        </Alert>
                    ) : null}
                    {testCodeNotActive ? (
                        <Alert variant="destructive">
                            <AlertDescription>
                                Meta recibió el evento, pero el código no corresponde a una sesión activa de Probar
                                eventos del conjunto {testOutcome?.datasetId}: lo contó como un evento real y no
                                aparecerá en Probar eventos. Abre Probar eventos de ese conjunto, copia el código
                                vigente y vuelve a intentar.
                            </AlertDescription>
                        </Alert>
                    ) : null}

                    {testOutcome?.payload && isAdminViewingAs ? (
                        <div className="space-y-2">
                            <div className="grid gap-1 text-xs sm:grid-cols-3">
                                <p><span className="text-muted-foreground">Conjunto de datos:</span> <strong>{testOutcome.datasetId || "—"}</strong></p>
                                <p className="break-all"><span className="text-muted-foreground">event_id:</span> <strong>{testOutcome.eventId || "—"}</strong></p>
                                <p>
                                    <span className="text-muted-foreground">Clic del anuncio:</span>{" "}
                                    <strong>
                                        {!testOutcome.adClick
                                            ? "no lleva"
                                            : testOutcome.adClick.source === "manual"
                                                ? "el que pegaste"
                                                : `de la conversación ${testOutcome.adClick.conversationId || ""}${testOutcome.adClick.date ? ` (${testOutcome.adClick.date})` : ""}`}
                                    </strong>
                                </p>
                            </div>
                            <Label className="text-xs">Parámetros {testOutcome.preview ? "que se mandarían" : "enviados"} a Meta</Label>
                            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
                                {`POST https://graph.facebook.com/${effectiveConfig.graphVersion || DEFAULT_META_GRAPH_VERSION}/${testOutcome.datasetId || ""}/events\n\n${JSON.stringify(testOutcome.payload, null, 2)}`}
                            </pre>
                        </div>
                    ) : null}

                    {/* La respuesta de Meta SÍ la ve el negocio: es lo que dice si funcionó. */}
                    {testOutcome && !testOutcome.preview && testOutcome.response ? (
                        <div className="space-y-2">
                            <Label className="text-xs">Respuesta de Meta</Label>
                            <pre className="max-h-48 overflow-auto rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
                                {JSON.stringify(testOutcome.response, null, 2)}
                            </pre>
                        </div>
                    ) : null}
                </AccordionContent>
            </AccordionItem>
            <AdClickPickerDialog
                open={adClickPickerOpen}
                onOpenChange={setAdClickPickerOpen}
                onUseClick={(ctwaClid) => {
                    setTestCtwaClid(ctwaClid);
                    resetTestOutcome();
                }}
            />
        </Accordion>
    );
};
