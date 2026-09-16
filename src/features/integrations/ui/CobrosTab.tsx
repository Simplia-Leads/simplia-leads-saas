import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, KeyRound, Landmark, Plus, RefreshCw, Save, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { useAuth } from "@/context/useAuth";
import {
    fetchLeadPaymentSettings,
    regenerateBotPrompt,
    saveLeadPaymentSettings,
} from "@/infrastructure/supabase/LeadPaymentSettingsClient";
import { getPayphoneCredentialsStatus, savePayphoneCredentials } from "@/infrastructure/supabase/PayphoneCredentialsClient";
import { CobrosReviewSection } from "@/features/integrations/ui/CobrosReviewSection";
import {
    DEFAULT_LEAD_PAYMENT_SETTINGS,
    EMPTY_BANK_ACCOUNT,
    IMPLEMENTED_PAYMENT_METHODS,
    PAYMENT_METHOD_LABELS,
    amountInputToCents,
    bpsToPercentInput,
    centsToAmountInput,
    percentInputToBps,
    validateLeadPaymentSettingsForm,
    type BankAccountFormEntry,
    type ImplementedPaymentMethod,
    type LeadPaymentSettingsForm,
} from "@/domain/payments/paymentSettingsForm";

const SETTINGS_QUERY_KEY = ["cobros", "settings"];
const CREDENTIALS_QUERY_KEY = ["cobros", "payphone-credentials"];

const fieldClassName = "grid gap-2";

/**
 * Pestaña "Cobros" de /integraciones (SL-PMO-016 Fase 4). El lead le paga al
 * NEGOCIO dentro del chat: cuando el bot ofrece los métodos activos aquí, el
 * lead elige uno y el bot le responde con la cuenta bancaria configurada o le
 * genera un link real de PayPhone (verificado en producción, §5.10).
 *
 * Bloqueado en prueba gratuita — igual que Campañas/Meta CAPI, el candado
 * real es la RLS de organization_payment_settings, esto es solo la vista.
 */
export const CobrosTab = () => {
    const { organizationId } = useAuth();
    const queryClient = useQueryClient();

    const settingsQuery = useQuery({
        queryKey: [...SETTINGS_QUERY_KEY, organizationId],
        queryFn: () => fetchLeadPaymentSettings(organizationId as string),
        enabled: Boolean(organizationId),
    });
    const credentialsQuery = useQuery({
        queryKey: [...CREDENTIALS_QUERY_KEY, organizationId],
        queryFn: () => getPayphoneCredentialsStatus(organizationId as string),
        enabled: Boolean(organizationId),
    });

    const [form, setForm] = useState<LeadPaymentSettingsForm>(DEFAULT_LEAD_PAYMENT_SETTINGS);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [payphoneToken, setPayphoneToken] = useState("");
    const [payphoneStoreId, setPayphoneStoreId] = useState("");
    const [savingCredentials, setSavingCredentials] = useState(false);
    const [credentialsError, setCredentialsError] = useState<string | null>(null);
    const [needsRegenerate, setNeedsRegenerate] = useState(false);
    const [regenerating, setRegenerating] = useState(false);
    const [regenerateError, setRegenerateError] = useState<string | null>(null);

    useEffect(() => {
        if (settingsQuery.data) setForm(settingsQuery.data);
    }, [settingsQuery.data]);

    const loading = settingsQuery.isLoading;
    const errors = validateLeadPaymentSettingsForm(form);
    const canSave = Object.keys(errors).length === 0;

    const toggleMethod = (method: ImplementedPaymentMethod, checked: boolean) => {
        setSaveError(null);
        setForm((prev) => ({
            ...prev,
            enabledMethods: checked
                ? [...prev.enabledMethods, method]
                : prev.enabledMethods.filter((m) => m !== method),
        }));
    };

    const updateBankAccount = (index: number, patch: Partial<BankAccountFormEntry>) => {
        setSaveError(null);
        setForm((prev) => ({
            ...prev,
            bankAccounts: prev.bankAccounts.map((account, i) => (i === index ? { ...account, ...patch } : account)),
        }));
    };

    const removeBankAccount = (index: number) => {
        setForm((prev) => ({ ...prev, bankAccounts: prev.bankAccounts.filter((_, i) => i !== index) }));
    };

    const addBankAccount = () => {
        setForm((prev) => ({ ...prev, bankAccounts: [...prev.bankAccounts, { ...EMPTY_BANK_ACCOUNT }] }));
    };

    const sameMethods = (a: ImplementedPaymentMethod[], b: ImplementedPaymentMethod[]) =>
        a.length === b.length && [...a].sort().every((m, i) => m === [...b].sort()[i]);

    const handleSave = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!canSave || saving || !organizationId) return;
        // Lo único que el prompt compilado del bot realmente lee de Cobros es
        // enabled + enabledMethods (ver onboarding-bre-api: loadBotSettingsData
        // arma { enabled, methods } — nada de cuentas bancarias ni credenciales).
        // Comparar contra el valor recién cargado del servidor, antes de esta
        // edición, es lo que decide si hace falta avisar que hay que regenerar.
        const previousEnabled = settingsQuery.data?.enabled ?? DEFAULT_LEAD_PAYMENT_SETTINGS.enabled;
        const previousMethods = settingsQuery.data?.enabledMethods ?? [];
        setSaving(true);
        setSaveError(null);
        try {
            const saved = await saveLeadPaymentSettings(organizationId, form);
            setForm(saved);
            void queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEY });
            if (saved.enabled !== previousEnabled || !sameMethods(saved.enabledMethods, previousMethods)) {
                setNeedsRegenerate(true);
            }
            toast.success("Configuración de Cobros guardada");
        } catch (error) {
            setSaveError(error instanceof Error ? error.message : "No se pudo guardar la configuración.");
        } finally {
            setSaving(false);
        }
    };

    const handleRegenerate = async () => {
        if (regenerating) return;
        setRegenerating(true);
        setRegenerateError(null);
        try {
            const result = await regenerateBotPrompt();
            const includesPaymentBlock = result.changedBlocks.includes("payment_block");
            toast.success(
                includesPaymentBlock
                    ? "Prompt actualizado con los cambios de Cobros. Ve a Asistente de Ventas para revisarlo y publicarlo."
                    : "Prompt recompilado. Ve a Asistente de Ventas para revisarlo y publicarlo.",
            );
            setNeedsRegenerate(false);
        } catch (error) {
            setRegenerateError(error instanceof Error ? error.message : "No se pudo actualizar el asistente.");
        } finally {
            setRegenerating(false);
        }
    };

    const handleSaveCredentials = async () => {
        if (!organizationId || savingCredentials) return;
        if (!payphoneToken.trim() && !payphoneStoreId.trim()) return;
        setSavingCredentials(true);
        setCredentialsError(null);
        try {
            await savePayphoneCredentials(organizationId, { token: payphoneToken, storeId: payphoneStoreId });
            setPayphoneToken("");
            setPayphoneStoreId("");
            void queryClient.invalidateQueries({ queryKey: CREDENTIALS_QUERY_KEY });
            toast.success("Credenciales de PayPhone guardadas");
        } catch (error) {
            setCredentialsError(error instanceof Error ? error.message : "No se pudieron guardar las credenciales.");
        } finally {
            setSavingCredentials(false);
        }
    };

    const usesPayphone = form.enabledMethods.includes("payphone_link");
    const usesBankTransfer = form.enabledMethods.includes("bank_transfer");
    const credentialsConfigured = Boolean(credentialsQuery.data?.hasToken && credentialsQuery.data?.hasStoreId);

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                        <CreditCard className="h-5 w-5 text-[#773AFB]" />
                        Cobros en el chat
                    </CardTitle>
                    <CardDescription>
                        Cobra un anticipo antes de confirmar una cita, directo en la conversación de WhatsApp. El bot
                        le ofrece al cliente los métodos que actives aquí; cuando elige uno, le entrega la cuenta
                        bancaria o le genera un link de pago según corresponda.
                    </CardDescription>
                </CardHeader>
            </Card>

            <form onSubmit={handleSave}>
                <Card>
                    <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <CardTitle className="text-base">Configuración</CardTitle>
                            <label className="flex items-center gap-2 text-sm font-medium">
                                <Checkbox
                                    checked={form.enabled}
                                    onCheckedChange={(checked) => {
                                        setSaveError(null);
                                        setForm((prev) => ({ ...prev, enabled: checked === true }));
                                    }}
                                    disabled={loading || saving}
                                />
                                Cobros activo
                            </label>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-6">
                        {saveError ? (
                            <Alert variant="destructive">
                                <AlertDescription>{saveError}</AlertDescription>
                            </Alert>
                        ) : null}

                        <div className={fieldClassName}>
                            <Label>Métodos de pago que ofreces</Label>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {IMPLEMENTED_PAYMENT_METHODS.map((method) => (
                                    <label key={method} className="flex items-center gap-2 rounded-lg border p-3 text-sm">
                                        <Checkbox
                                            checked={form.enabledMethods.includes(method)}
                                            onCheckedChange={(checked) => toggleMethod(method, checked === true)}
                                            disabled={loading || saving}
                                        />
                                        {PAYMENT_METHOD_LABELS[method]}
                                    </label>
                                ))}
                            </div>
                            {errors.enabledMethods ? <p className="text-xs text-destructive">{errors.enabledMethods}</p> : null}
                            <p className="text-xs text-muted-foreground">
                                Transferencia, Datafast y DeUna están en el diseño pero todavía no implementados —
                                pronto se suman a esta lista.
                            </p>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-3">
                            <div className={fieldClassName}>
                                <Label htmlFor="cobros-currency">Moneda</Label>
                                <Input
                                    id="cobros-currency"
                                    value={form.defaultCurrency}
                                    onChange={(event) =>
                                        setForm((prev) => ({ ...prev, defaultCurrency: event.target.value.toUpperCase().slice(0, 3) }))
                                    }
                                    maxLength={3}
                                    disabled={loading || saving}
                                />
                                {errors.defaultCurrency ? <p className="text-xs text-destructive">{errors.defaultCurrency}</p> : null}
                            </div>
                            <div className={fieldClassName}>
                                <Label>Cómo se calcula el monto</Label>
                                <div className="flex gap-4 pt-2 text-sm">
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            checked={form.amountMode === "fixed"}
                                            onChange={() => setForm((prev) => ({ ...prev, amountMode: "fixed" }))}
                                            disabled={loading || saving}
                                        />
                                        Monto fijo
                                    </label>
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            checked={form.amountMode === "percentage"}
                                            onChange={() => setForm((prev) => ({ ...prev, amountMode: "percentage" }))}
                                            disabled={loading || saving}
                                        />
                                        Porcentaje del servicio
                                    </label>
                                </div>
                            </div>
                            {form.amountMode === "fixed" ? (
                                <div className={fieldClassName}>
                                    <Label htmlFor="cobros-fixed-amount">Monto del anticipo</Label>
                                    <Input
                                        id="cobros-fixed-amount"
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={centsToAmountInput(form.fixedAmountCents)}
                                        onChange={(event) =>
                                            setForm((prev) => ({ ...prev, fixedAmountCents: amountInputToCents(event.target.value) }))
                                        }
                                        placeholder="25.00"
                                        disabled={loading || saving}
                                    />
                                    {errors.fixedAmountCents ? <p className="text-xs text-destructive">{errors.fixedAmountCents}</p> : null}
                                </div>
                            ) : (
                                <div className={fieldClassName}>
                                    <Label htmlFor="cobros-percentage">Porcentaje a cobrar</Label>
                                    <Input
                                        id="cobros-percentage"
                                        type="number"
                                        step="1"
                                        min="1"
                                        max="100"
                                        value={bpsToPercentInput(form.percentageBps)}
                                        onChange={(event) =>
                                            setForm((prev) => ({ ...prev, percentageBps: percentInputToBps(event.target.value) }))
                                        }
                                        placeholder="30"
                                        disabled={loading || saving}
                                    />
                                    {errors.percentageBps ? <p className="text-xs text-destructive">{errors.percentageBps}</p> : null}
                                </div>
                            )}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className={fieldClassName}>
                                <Label htmlFor="cobros-window">Ventana de pago (horas)</Label>
                                <Input
                                    id="cobros-window"
                                    type="number"
                                    min={1}
                                    max={72}
                                    value={form.paymentWindowHours}
                                    onChange={(event) =>
                                        setForm((prev) => ({ ...prev, paymentWindowHours: Number(event.target.value) || 0 }))
                                    }
                                    disabled={loading || saving}
                                />
                                {errors.paymentWindowHours ? <p className="text-xs text-destructive">{errors.paymentWindowHours}</p> : null}
                                <p className="text-xs text-muted-foreground">Cuánto tiempo tiene el cliente para pagar antes de que se libere el cupo.</p>
                            </div>
                            <div className={fieldClassName}>
                                <Label htmlFor="cobros-review-sla">Plazo de revisión (horas)</Label>
                                <Input
                                    id="cobros-review-sla"
                                    type="number"
                                    min={4}
                                    max={72}
                                    value={form.reviewSlaHours}
                                    onChange={(event) => setForm((prev) => ({ ...prev, reviewSlaHours: Number(event.target.value) || 0 }))}
                                    disabled={loading || saving}
                                />
                                {errors.reviewSlaHours ? <p className="text-xs text-destructive">{errors.reviewSlaHours}</p> : null}
                                <p className="text-xs text-muted-foreground">Cuánto tarda tu equipo en revisar un comprobante antes de avisarte por correo.</p>
                            </div>
                        </div>

                        {usesBankTransfer ? (
                            <div className={fieldClassName}>
                                <div className="flex items-center justify-between">
                                    <Label className="flex items-center gap-2">
                                        <Landmark className="h-4 w-4" /> Cuentas bancarias
                                    </Label>
                                    <Button type="button" variant="outline" size="sm" onClick={addBankAccount} disabled={loading || saving}>
                                        <Plus className="h-4 w-4 mr-1" /> Agregar cuenta
                                    </Button>
                                </div>
                                {errors.bankAccounts ? <p className="text-xs text-destructive">{errors.bankAccounts}</p> : null}
                                <div className="space-y-3">
                                    {form.bankAccounts.map((account, index) => (
                                        <div key={index} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-6">
                                            <Input
                                                className="sm:col-span-2"
                                                placeholder="Banco"
                                                value={account.bankName}
                                                onChange={(event) => updateBankAccount(index, { bankName: event.target.value })}
                                                disabled={saving}
                                            />
                                            <Input
                                                placeholder="Tipo (ahorros/corriente)"
                                                value={account.accountType}
                                                onChange={(event) => updateBankAccount(index, { accountType: event.target.value })}
                                                disabled={saving}
                                            />
                                            <Input
                                                placeholder="Número de cuenta"
                                                value={account.accountNumber}
                                                onChange={(event) => updateBankAccount(index, { accountNumber: event.target.value })}
                                                disabled={saving}
                                            />
                                            <Input
                                                className="sm:col-span-2"
                                                placeholder="Nombre del titular"
                                                value={account.holderName}
                                                onChange={(event) => updateBankAccount(index, { holderName: event.target.value })}
                                                disabled={saving}
                                            />
                                            <Input
                                                placeholder="Identificación del titular"
                                                value={account.holderTaxId}
                                                onChange={(event) => updateBankAccount(index, { holderTaxId: event.target.value })}
                                                disabled={saving}
                                            />
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="text-destructive"
                                                onClick={() => removeBankAccount(index)}
                                                disabled={saving}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    ))}
                                    {form.bankAccounts.length === 0 ? (
                                        <p className="text-sm text-muted-foreground">Todavía no agregas ninguna cuenta.</p>
                                    ) : null}
                                </div>
                            </div>
                        ) : null}

                        <div className="flex justify-end">
                            <Button type="submit" disabled={!canSave || loading || saving} className="gap-2">
                                <Save className="h-4 w-4" />
                                {saving ? "Guardando..." : "Guardar"}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>

            {needsRegenerate ? (
                <Card className="border-amber-400">
                    <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
                        <div className="space-y-1">
                            <p className="text-sm font-medium text-[#071D4F]">
                                Encendiste, apagaste o cambiaste los métodos de Cobros — el bot todavía no lo sabe.
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Actualiza el asistente y luego revisa y publica el cambio desde{" "}
                                <Link to="/asistente-de-ventas" className="underline">
                                    Asistente de Ventas
                                </Link>
                                . Esto no tiene costo, salvo que también tengas sedes pendientes de geolocalizar —
                                en ese caso usa la clave de OpenAI del propio negocio, nunca la de Simplia.
                            </p>
                            {regenerateError ? <p className="text-xs text-destructive">{regenerateError}</p> : null}
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            className="gap-2"
                            onClick={() => void handleRegenerate()}
                            disabled={regenerating}
                        >
                            <RefreshCw className={`h-4 w-4 ${regenerating ? "animate-spin" : ""}`} />
                            {regenerating ? "Actualizando..." : "Actualizar el asistente ahora"}
                        </Button>
                    </CardContent>
                </Card>
            ) : null}

            {usesPayphone ? (
                <Card>
                    <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base flex items-center gap-2">
                                    <KeyRound className="h-5 w-5 text-[#773AFB]" />
                                    Credenciales de PayPhone
                                </CardTitle>
                                <CardDescription>
                                    Del portal de PayPhone Developers, aplicación dedicada a Cobros — nunca la misma
                                    que uses para otra cosa. Guía paso a paso: docs/cobros/GUIA_PAYPHONE_PARA_NEGOCIOS.md.
                                </CardDescription>
                            </div>
                            <Badge variant={credentialsConfigured ? "default" : "outline"}>
                                {credentialsConfigured ? "Configurado" : "Sin configurar"}
                            </Badge>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                            <div className="flex items-start gap-2">
                                <ShieldCheck className="mt-0.5 h-4 w-4 text-emerald-600" />
                                <p className="text-xs text-muted-foreground">
                                    El navegador no recibe el token guardado; deja el campo vacío para conservarlo.
                                </p>
                            </div>
                        </div>
                        {credentialsError ? (
                            <Alert variant="destructive">
                                <AlertDescription>{credentialsError}</AlertDescription>
                            </Alert>
                        ) : null}
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className={fieldClassName}>
                                <Label htmlFor="payphone-token">Token</Label>
                                <PasswordInput
                                    id="payphone-token"
                                    value={payphoneToken}
                                    onChange={(event) => setPayphoneToken(event.target.value)}
                                    placeholder={credentialsQuery.data?.hasToken ? "Vacío conserva el guardado" : "pk2..."}
                                    autoComplete="new-password"
                                    disabled={savingCredentials}
                                />
                            </div>
                            <div className={fieldClassName}>
                                <Label htmlFor="payphone-store-id">Store ID</Label>
                                <Input
                                    id="payphone-store-id"
                                    value={payphoneStoreId}
                                    onChange={(event) => setPayphoneStoreId(event.target.value)}
                                    placeholder={credentialsQuery.data?.hasStoreId ? "Vacío conserva el guardado" : "fb0c0adb-..."}
                                    disabled={savingCredentials}
                                />
                            </div>
                        </div>
                        <div className="flex justify-end">
                            <Button
                                type="button"
                                onClick={() => void handleSaveCredentials()}
                                disabled={savingCredentials || (!payphoneToken.trim() && !payphoneStoreId.trim())}
                                className="gap-2"
                            >
                                <Save className="h-4 w-4" />
                                {savingCredentials ? "Guardando..." : "Guardar credenciales"}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            ) : null}

            <CobrosReviewSection />
        </div>
    );
};
