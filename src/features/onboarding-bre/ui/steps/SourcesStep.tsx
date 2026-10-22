import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Facebook, Globe2, Instagram, Linkedin, Loader2, Music2, Plus, ShieldCheck, Youtube, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { normalizeOnboardingSourceInput } from "@/features/onboarding-bre/model/sourceInput";
import { projectKey, SOURCE_FIELDS, staggerDelay, LoadingOverlay, sourceTypeLabel, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";

export const SOURCE_TYPE_ICONS: Record<string, LucideIcon> = {
    website: Globe2,
    instagram: Instagram,
    facebook: Facebook,
    tiktok: Music2,
    linkedin: Linkedin,
    youtube: Youtube,
    other: Globe2,
};

type SourcesDraft = { urls: Record<string, string>; otherUrls: string[]; selectedSocials?: string[] };

export const SourcesStep = ({
    project,
    screen,
    onBack,
    onWebsiteContinue,
    onStarted,
}: {
    project: OnboardingBreProjectV1;
    screen: "website" | "social";
    onBack: () => void;
    onWebsiteContinue: () => void;
    onStarted: () => void;
}) => {
    const queryClient = useQueryClient();
    const initial: SourcesDraft = {
        urls: Object.fromEntries(SOURCE_FIELDS.map((item) => [item.type, project.sources.find((source) => source.type === item.type && source.origin === "user")?.url || ""])),
        otherUrls: project.sources.filter((source) => source.type === "other" && source.origin === "user").map((source) => source.url),
        selectedSocials: SOURCE_FIELDS
            .filter((item) => item.type !== "website" && project.sources.some((source) => source.type === item.type && source.origin === "user"))
            .map((item) => item.type),
    };
    const draft = useStepDraft<SourcesDraft>(project.id, "sources", initial);
    const { urls, otherUrls } = draft.value;
    const setUrl = (type: string, value: string) => draft.setValue((current) => ({
        ...current,
        urls: { ...current.urls, [type]: value },
        selectedSocials: type !== "website" && value.trim()
            ? [...new Set([...(current.selectedSocials || []), type])]
            : current.selectedSocials,
    }));
    const setOtherUrls = (update: (current: string[]) => string[]) => draft.setValue((current) => ({ ...current, otherUrls: update(current.otherUrls) }));

    const processMutation = useMutation({
        mutationFn: async () => {
            const sources = [
                ...SOURCE_FIELDS.filter((item) => !item.comingSoon)
                    .map((item) => ({ type: item.type, url: normalizeOnboardingSourceInput(item.type, urls[item.type]) })).filter((item) => item.url),
                ...otherUrls.map((url) => ({ type: "other" as const, url: url.trim() })).filter((item) => item.url),
            ];
            const saved = await onboardingBreApiClient.saveSources({ projectId: project.id, sources });
            queryClient.setQueryData(projectKey(project.id), saved);
            return onboardingBreApiClient.startScrape(project.id, crypto.randomUUID());
        },
        onSuccess: () => {
            draft.markSaved();
            queryClient.invalidateQueries({ queryKey: projectKey(project.id) });
            onStarted();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    const discovered = project.sources.filter((source) => source.origin === "discovered");
    const websiteField = SOURCE_FIELDS.find((item) => item.type === "website");
    const socialFields = SOURCE_FIELDS.filter((item) => item.type !== "website");
    const selectedSocials = new Set(draft.value.selectedSocials || socialFields.filter((item) => urls[item.type]?.trim()).map((item) => item.type));
    const toggleSocial = (type: string) => draft.setValue((current) => ({
        ...current,
        selectedSocials: selectedSocials.has(type)
            ? (current.selectedSocials || []).filter((item) => item !== type)
            : [...new Set([...(current.selectedSocials || []), type])],
        urls: selectedSocials.has(type) ? { ...current.urls, [type]: "" } : current.urls,
    }));
    const socialCount = socialFields.filter((item) => urls[item.type]?.trim()).length + otherUrls.filter((url) => url.trim()).length;
    const missingWebsite = !urls.website?.trim();

    if (screen === "website") {
        return (
            <StepFrame
                draft={draftStateOf(draft)}
                copy={{
                    title: "¿Cuál es la página web de tu negocio?",
                    purpose: "La usaremos para preparar una primera versión con información pública que luego podrás revisar y corregir.",
                    example: "Ejemplo: https://tuempresa.com. Copia la dirección completa desde la barra del navegador.",
                    check: "El enlace abre la página oficial de tu negocio y empieza con https://.",
                    fallback: "Si todavía no tienes web, usa una página pública oficial de tu negocio. La web sigue siendo necesaria para iniciar el análisis.",
                }}
            >
                <div className="space-y-5">
                    {websiteField && (
                        <Card className="shadow-card animate-fade-in">
                            <CardContent className="space-y-2 pt-6">
                                <Label htmlFor="source-website" className="flex items-center gap-1.5 text-base font-semibold text-[#071D4F]">
                                    <Globe2 className="h-4 w-4 text-primary" aria-hidden />
                                    Tu página web
                                    <span className="text-destructive" aria-hidden>*</span>
                                    <span className="sr-only">(obligatoria)</span>
                                </Label>
                                <Input
                                    id="source-website"
                                    type="url"
                                    className="min-h-12 text-base"
                                    value={urls.website || ""}
                                    onChange={(event) => setUrl("website", event.target.value)}
                                    placeholder={websiteField.placeholder}
                                    data-help-id="sources.website"
                                />
                                <p className="text-sm text-muted-foreground">Copia el enlace completo de la barra del navegador.</p>
                            </CardContent>
                        </Card>
                    )}
                    <p className="flex items-start gap-2 text-xs text-muted-foreground">
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden />
                        Solo leemos información pública; no usamos cuentas personales ni contenido privado.
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <Button type="button" variant="outline" className="min-h-11" onClick={onBack}>
                            <ChevronLeft className="mr-1 h-4 w-4" />Anterior
                        </Button>
                        <div className="text-right">
                            <Button type="button" size="lg" className="min-h-12" disabled={missingWebsite} onClick={onWebsiteContinue}>
                                Continuar <ChevronRight className="ml-2 h-4 w-4" />
                            </Button>
                            {missingWebsite && <p className="mt-2 text-sm text-muted-foreground" role="status">Escribe tu página web para continuar.</p>}
                        </div>
                    </div>
                </div>
            </StepFrame>
        );
    }

    return (
        <StepFrame
            draft={draftStateOf(draft)}
            copy={{
                title: "¿Qué redes sociales quieres que revisemos?",
                purpose: "Son opcionales. Elige solo las que usa tu negocio y agrega su enlace público.",
                example: "Ejemplo: selecciona Instagram y escribe @tuempresa, o pega el enlace completo de tu perfil.",
                check: "Solo aparecen seleccionadas las redes que quieres analizar; puedes seguir sin agregar ninguna.",
                fallback: "Déjalas sin seleccionar. Podrás conectar tus canales de atención más adelante desde Integraciones.",
            }}
        >
            <div className="space-y-4">
                {processMutation.isPending && <LoadingOverlay label="Guardando fuentes e iniciando análisis..." />}
                <div className="grid gap-3 md:grid-cols-2">
                    {socialFields.map((item) => {
                        const SourceIcon = SOURCE_TYPE_ICONS[item.type] || Globe2;
                        const selected = selectedSocials.has(item.type) && !item.comingSoon;
                        return (
                            <Card key={item.type} className={selected ? "border-primary/40 shadow-card" : "border-border"}>
                                <CardContent className="space-y-3 p-4">
                                    <div className="flex items-center justify-between gap-3">
                                        <span className="flex items-center gap-2 font-semibold text-[#071D4F]">
                                            <SourceIcon className="h-4 w-4 text-primary" aria-hidden />{item.label}
                                            {item.comingSoon && <Badge variant="secondary">Próximamente</Badge>}
                                        </span>
                                        {!item.comingSoon && (
                                            <Button type="button" variant={selected ? "secondary" : "outline"} size="sm" className="min-h-11" onClick={() => toggleSocial(item.type)} aria-pressed={selected}>
                                                {selected ? <><Check className="mr-1 h-3.5 w-3.5" />Seleccionada</> : "Agregar"}
                                            </Button>
                                        )}
                                    </div>
                                    {selected && (
                                        <div className="space-y-2">
                                            <Label htmlFor={`source-${item.type}`} className="sr-only">Enlace de {item.label}</Label>
                                            <Input
                                                id={`source-${item.type}`}
                                                type={item.type === "instagram" ? "text" : "url"}
                                                className="min-h-11"
                                                value={urls[item.type] || ""}
                                                onChange={(event) => setUrl(item.type, event.target.value)}
                                                placeholder={item.placeholder}
                                                data-help-id={`sources.${item.type}`}
                                            />
                                            {item.type === "instagram" && (
                                                <p className="text-xs leading-5 text-muted-foreground">Puedes escribir solo el usuario, con o sin @. Nosotros formamos el enlace público.</p>
                                            )}
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>

                <Accordion type="multiple" defaultValue={otherUrls.some((url) => url.trim()) ? ["other"] : []} className="rounded-2xl border border-border bg-white px-4">
                    <AccordionItem value="other" className="border-b-0">
                        <AccordionTrigger className="min-h-12 text-sm font-semibold text-[#071D4F] hover:no-underline">
                            <span className="flex items-center gap-2">Otras páginas públicas <Badge variant="secondary">Opcional</Badge></span>
                        </AccordionTrigger>
                        <AccordionContent className="space-y-3">
                            <p className="text-sm text-muted-foreground">Por ejemplo, tu perfil en un directorio o una página de tu marca en otro sitio.</p>
                            {otherUrls.map((url, index) => (
                                <div key={index} className="flex gap-2">
                                    <Input className="min-h-11" aria-label={`Otra fuente ${index + 1}`} value={url} onChange={(event) => setOtherUrls((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder="https://otra-fuente.com/perfil" />
                                    <Button className="min-h-11" variant="outline" onClick={() => setOtherUrls((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Quitar</Button>
                                </div>
                            ))}
                            <Button className="min-h-11" variant="outline" onClick={() => setOtherUrls((current) => [...current, ""])}><Plus className="mr-2 h-4 w-4" />Agregar otra página</Button>
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>

                {discovered.length > 0 && (
                    <Card className="shadow-card animate-fade-in">
                        <CardContent className="space-y-2 pt-6">
                            <p className="text-sm font-semibold text-[#071D4F]">Páginas que encontramos desde tu web</p>
                            {discovered.map((source, index) => <div key={source.id} className="flex animate-fade-in items-center justify-between gap-2 rounded-lg border p-3 text-sm" style={staggerDelay(index)}><span className="truncate">{source.url}</span><Badge variant="secondary">{sourceTypeLabel(source.type)}</Badge></div>)}
                        </CardContent>
                    </Card>
                )}

                <p className="flex items-start gap-2 text-xs text-muted-foreground">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden />
                    Solo leemos información pública: no usamos tus cuentas personales ni contenido privado.
                </p>

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button type="button" variant="outline" className="min-h-11" onClick={onBack}>
                        <ChevronLeft className="mr-1 h-4 w-4" />Anterior
                    </Button>
                    <Button size="lg" className="min-h-12" disabled={processMutation.isPending || missingWebsite} onClick={() => processMutation.mutate()}>
                        {processMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Globe2 className="mr-2 h-4 w-4" />}
                        Continuar y analizar
                    </Button>
                </div>
                {socialCount === 0 && <p className="text-right text-sm text-muted-foreground">Las redes son opcionales; puedes continuar sin agregar ninguna.</p>}
            </div>
        </StepFrame>
    );
};
