import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Facebook, Globe2, Instagram, Linkedin, Loader2, Music2, Plus, ShieldCheck, Youtube, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, SOURCE_FIELDS, staggerDelay, LoadingOverlay, sourceTypeLabel, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";

export const SOURCE_TYPE_ICONS: Record<string, LucideIcon> = {
    website: Globe2,
    instagram: Instagram,
    facebook: Facebook,
    tiktok: Music2,
    linkedin: Linkedin,
    youtube: Youtube,
    other: Globe2,
};

export const SourcesStep = ({ project, onStarted }: { project: OnboardingBreProjectV1; onStarted: () => void }) => {
    const queryClient = useQueryClient();
    const initial = Object.fromEntries(SOURCE_FIELDS.map((item) => [item.type, project.sources.find((source) => source.type === item.type && source.origin === "user")?.url || ""]));
    const [urls, setUrls] = useState<Record<string, string>>(initial);
    const [otherUrls, setOtherUrls] = useState(project.sources.filter((source) => source.type === "other" && source.origin === "user").map((source) => source.url));
    const processMutation = useMutation({
        mutationFn: async () => {
            const sources = [
                ...SOURCE_FIELDS.filter((item) => !item.comingSoon)
                    .map((item) => ({ type: item.type, url: urls[item.type]?.trim() })).filter((item) => item.url),
                ...otherUrls.map((url) => ({ type: "other" as const, url: url.trim() })).filter((item) => item.url),
            ];
            const saved = await onboardingBreApiClient.saveSources({ projectId: project.id, sources });
            queryClient.setQueryData(projectKey(project.id), saved);
            return onboardingBreApiClient.startScrape(project.id, crypto.randomUUID());
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: projectKey(project.id) });
            onStarted();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    const discovered = project.sources.filter((source) => source.origin === "discovered");
    return (
        <div className="space-y-6">
            {processMutation.isPending && <LoadingOverlay label="Guardando fuentes e iniciando análisis..." />}
            <div>
                <h2 className="text-2xl font-bold">Fuentes públicas</h2>
                <p className="mt-1 text-muted-foreground">El sitio web es obligatorio. Las redes pueden omitirse; si registras una, debe producir evidencia pública útil o retirarse antes de continuar.</p>
            </div>
            <Alert><ShieldCheck className="h-4 w-4" /><AlertTitle>Procesamiento público y seguro</AlertTitle><AlertDescription>No se usarán cuentas personales, proxies pagados, evasión de CAPTCHA ni contenido privado.</AlertDescription></Alert>
            <Card className="shadow-card animate-fade-in">
                <CardContent className="grid gap-5 pt-6 md:grid-cols-2 xl:grid-cols-3">
                    {SOURCE_FIELDS.map((item) => {
                        const SourceIcon = SOURCE_TYPE_ICONS[item.type] || Globe2;
                        return (
                            <div key={item.type} className="space-y-2">
                                <Label htmlFor={`source-${item.type}`} className="flex items-center gap-1.5">
                                    <SourceIcon className="h-3.5 w-3.5 text-muted-foreground" />
                                    {item.label}
                                    {item.required && <span className="ml-1 text-destructive">*</span>}
                                    {item.comingSoon && <Badge variant="secondary" className="ml-1">Próximamente</Badge>}
                                </Label>
                                <Input
                                    id={`source-${item.type}`}
                                    type="url"
                                    value={item.comingSoon ? "" : urls[item.type] || ""}
                                    onChange={(event) => setUrls((current) => ({ ...current, [item.type]: event.target.value }))}
                                    placeholder={item.placeholder}
                                    disabled={item.comingSoon}
                                />
                            </div>
                        );
                    })}
                </CardContent>
            </Card>
            <Card className="shadow-card animate-fade-in">
                <CardHeader><CardTitle className="text-lg">Otras fuentes públicas</CardTitle><CardDescription>Puedes agregar páginas o redes adicionales; se procesarán con el adaptador web genérico.</CardDescription></CardHeader>
                <CardContent className="space-y-3">
                    {otherUrls.map((url, index) => (
                        <div key={index} className="flex gap-2">
                            <Input value={url} onChange={(event) => setOtherUrls((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder="https://otra-fuente.com/perfil" />
                            <Button variant="outline" onClick={() => setOtherUrls((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Quitar</Button>
                        </div>
                    ))}
                    <Button variant="outline" onClick={() => setOtherUrls((current) => [...current, ""])}><Plus className="mr-2 h-4 w-4" />Agregar otra fuente</Button>
                </CardContent>
            </Card>
            {discovered.length > 0 && (
                <Card className="shadow-card animate-fade-in"><CardHeader><CardTitle className="text-lg">Fuentes descubiertas</CardTitle></CardHeader><CardContent className="space-y-2">{discovered.map((source, index) => <div key={source.id} className="flex animate-fade-in items-center justify-between rounded-lg border p-3 text-sm transition-colors duration-200 hover:bg-muted/40" style={staggerDelay(index)}><span className="truncate">{source.url}</span><Badge variant="secondary">{sourceTypeLabel(source.type)}</Badge></div>)}</CardContent></Card>
            )}
            <div className="flex justify-end">
                <Button size="lg" disabled={processMutation.isPending || !urls.website?.trim()} onClick={() => processMutation.mutate()}>
                    {processMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Globe2 className="mr-2 h-4 w-4" />}
                    Guardar e iniciar análisis
                </Button>
            </div>
        </div>
    );
};
