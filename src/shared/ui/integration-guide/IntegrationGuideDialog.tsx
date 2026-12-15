import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ExternalLink, Loader2, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { loadIntegrationGuide } from "@/shared/integration-guides/loadGuide";
import { GUIDE_MEDIA_MANIFEST } from "@/shared/integration-guides/mediaManifest";
import { resolveGuideMedia, resolveGuideVideo } from "@/shared/integration-guides/media";
import { buildGuideSlides, type GuideSlide } from "@/shared/integration-guides/slides";
import type { GuideMediaRef, IntegrationGuide, IntegrationGuideId } from "@/shared/integration-guides/types";
import { GuideMedia } from "./GuideMedia";
import { GuideRichText } from "./GuideRichText";

/**
 * In-app viewer for the 9 approved integration guides: the same slides the
 * team reviewed in the artifact decks, rendered with the app's own components
 * so the business never leaves SimpliaLeads to understand a connection.
 */
const media = (ref: GuideMediaRef | null) => resolveGuideMedia(GUIDE_MEDIA_MANIFEST, ref);

const Art = ({ refValue, active }: { refValue: GuideMediaRef | null; active: boolean }) => {
    const resolved = media(refValue);
    if (!resolved) return null;
    return (
        <div className="hidden rounded-2xl border border-border bg-white p-4 shadow-card md:block">
            <GuideMedia media={resolved} active={active} />
        </div>
    );
};

const SlideBody = ({ guide, slide, active }: { guide: IntegrationGuide; slide: GuideSlide; active: boolean }) => {
    if (slide.kind === "intro") {
        return (
            <div className="grid gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-center">
                <div className="space-y-4">
                    <GuideRichText text={guide.lede} className="text-base text-foreground sm:text-lg" />
                    {guide.pills.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                            {guide.pills.map((pill) => (
                                <span key={pill} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{pill}</span>
                            ))}
                        </div>
                    )}
                    {guide.flow.length > 0 && (
                        <ol className="flex flex-wrap items-center gap-2" aria-label="Cómo viaja un mensaje">
                            {guide.flow.map((label, index) => (
                                <li key={label} className="flex items-center gap-2">
                                    <span className="rounded-xl border border-border bg-white px-3 py-2 text-sm font-semibold text-[#071D4F]">{label}</span>
                                    {index < guide.flow.length - 1 && <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />}
                                </li>
                            ))}
                        </ol>
                    )}
                    {guide.story && (
                        <div className="flex gap-3 rounded-2xl border border-border bg-white p-4">
                            <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-[#071D4F] font-display font-bold text-white" aria-hidden>
                                {guide.story.who.charAt(0)}
                            </span>
                            <div className="text-sm text-foreground sm:text-base">
                                <GuideRichText
                                    text={guide.story.text.includes(guide.story.who)
                                        ? guide.story.text.replace(guide.story.who, `**${guide.story.who}**`)
                                        : `**${guide.story.who}** ${guide.story.text}`}
                                />
                            </div>
                        </div>
                    )}
                </div>
                <Art refValue={guide.cover ?? guide.howItWorksArt} active={active} />
            </div>
        );
    }
    if (slide.kind === "benefits") {
        return (
            <div className="grid gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-center">
                <ul className="space-y-3">
                    {guide.benefits.map((benefit) => (
                        <li key={benefit} className="flex gap-3 rounded-2xl border border-border bg-white p-4 text-sm sm:text-base">
                            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden />
                            <div><GuideRichText text={benefit} /></div>
                        </li>
                    ))}
                </ul>
                <Art refValue={guide.benefitsArt} active={active} />
            </div>
        );
    }
    if (slide.kind === "requirements") {
        return (
            <div className="grid gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-start">
                <div className="space-y-4">
                    <ul className="divide-y divide-border rounded-2xl border border-border bg-white px-4">
                        {guide.requirements.map((item) => (
                            <li key={item.text} className="flex gap-3 py-3 text-sm sm:text-base">
                                <Check className="mt-1 h-4 w-4 flex-none text-primary" aria-hidden />
                                <div className="space-y-2">
                                    <GuideRichText text={item.text} />
                                    {item.links.map((link) => (
                                        <a
                                            key={link.href}
                                            href={link.href}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary hover:underline"
                                        >
                                            {link.label}
                                            <ExternalLink className="h-3 w-3" aria-hidden />
                                        </a>
                                    ))}
                                </div>
                            </li>
                        ))}
                    </ul>
                    {guide.dataChips.length > 0 && (
                        <dl className="grid gap-2 sm:grid-cols-2">
                            {guide.dataChips.map((chip) => (
                                <div key={chip.label} className="rounded-xl border border-border bg-white px-3 py-2">
                                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{chip.label}</dt>
                                    <dd className="text-sm font-semibold text-[#071D4F]">{chip.value}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                    {guide.requirementWarnings.map((warning) => (
                        <div key={warning} className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                            <GuideRichText text={warning} />
                        </div>
                    ))}
                </div>
                <Art refValue={guide.requirementsArt} active={active} />
            </div>
        );
    }
    if (slide.kind === "step") {
        return (
            <div className="mx-auto max-w-4xl space-y-4">
                <div className="space-y-2 text-sm text-foreground sm:text-base">
                    {slide.step.body.map((paragraph) => <GuideRichText key={paragraph} text={paragraph} />)}
                </div>
                {slide.step.notes.map((note) => (
                    <div key={note} className="flex gap-2 rounded-xl bg-primary/10 px-4 py-3 text-sm text-[#3E2C74]">
                        <Sparkles className="mt-0.5 h-4 w-4 flex-none text-primary" aria-hidden />
                        <div><GuideRichText text={note} /></div>
                    </div>
                ))}
                <GuideMedia media={media(slide.step.media)} active={active} />
            </div>
        );
    }
    if (slide.kind === "textSteps" && guide.textSteps) {
        return (
            <ol className="mx-auto max-w-3xl space-y-3">
                {guide.textSteps.items.map((item, index) => (
                    <li key={item} className="flex gap-3 rounded-2xl border border-border bg-white p-4 text-sm sm:text-base">
                        <span className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-primary/10 font-display font-bold text-primary">{index + 1}</span>
                        <div className="space-y-2"><GuideRichText text={item} /></div>
                    </li>
                ))}
            </ol>
        );
    }
    if (slide.kind === "video") {
        return (
            <div className="mx-auto max-w-4xl space-y-4">
                {slide.video.description && <GuideRichText text={slide.video.description} className="text-sm sm:text-base" />}
                <GuideMedia
                    media={resolveGuideVideo(GUIDE_MEDIA_MANIFEST, slide.video)}
                    active={active}
                />
            </div>
        );
    }
    return (
        <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
                {guide.faq.map((item) => (
                    <div key={item.q} className="rounded-2xl border border-border bg-white p-4">
                        <p className="mb-1 font-semibold text-[#071D4F]">{item.q}</p>
                        <GuideRichText text={item.a} className="text-sm text-foreground" />
                    </div>
                ))}
            </div>
            {guide.closing && (
                <div className="flex gap-3 rounded-2xl bg-primary/10 px-5 py-4 text-sm sm:text-base">
                    <Sparkles className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden />
                    <div><GuideRichText text={guide.closing} /></div>
                </div>
            )}
        </div>
    );
};

const slideHeading = (guide: IntegrationGuide, slide: GuideSlide) => {
    if (slide.kind === "intro") return guide.title;
    if (slide.kind === "benefits") return guide.benefitsTitle || slide.label;
    if (slide.kind === "requirements") return guide.requirementsTitle || slide.label;
    if (slide.kind === "video") return slide.video.title || slide.label;
    return slide.label;
};

export const IntegrationGuideDialog = ({
    guideId,
    open,
    onOpenChange,
}: {
    guideId: IntegrationGuideId;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) => {
    const [guide, setGuide] = useState<IntegrationGuide | null>(null);
    const [failed, setFailed] = useState(false);
    const [index, setIndex] = useState(0);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        setFailed(false);
        loadIntegrationGuide(guideId)
            .then((loaded) => { if (!cancelled) setGuide(loaded); })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, [guideId, open]);

    useEffect(() => {
        if (open) setIndex(0);
    }, [open, guideId]);

    const slides = useMemo(() => (guide ? buildGuideSlides(guide) : []), [guide]);
    const slide = slides[index];
    const last = index >= slides.length - 1;
    const go = (next: number) => setIndex(Math.max(0, Math.min(slides.length - 1, next)));

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if ((event.target as HTMLElement).closest("video, input, textarea")) return;
        if (event.key === "ArrowRight") { event.preventDefault(); go(index + 1); }
        if (event.key === "ArrowLeft") { event.preventDefault(); go(index - 1); }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="flex h-[92dvh] w-[96vw] max-w-6xl flex-col gap-0 overflow-hidden p-0 sm:p-0"
                onKeyDown={onKeyDown}
            >
                {!guide || !slide ? (
                    <div className="grid flex-1 place-items-center p-8 text-center">
                        <DialogTitle className="sr-only">Guía de integración</DialogTitle>
                        <DialogDescription className="flex items-center gap-2 text-muted-foreground">
                            {failed ? (
                                "No pudimos abrir esta guía. Revisa tu conexión e inténtalo de nuevo."
                            ) : (
                                <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando guía…</>
                            )}
                        </DialogDescription>
                    </div>
                ) : (
                    <>
                        <header className="space-y-3 border-b border-border px-5 pb-4 pt-5 sm:px-7">
                            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">{guide.kicker}</p>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pr-8">
                                <DialogTitle className="font-display text-xl font-bold text-[#071D4F] sm:text-2xl">
                                    {slideHeading(guide, slide)}
                                </DialogTitle>
                                <span className="text-sm font-semibold text-primary" aria-live="polite">
                                    {slide.kind === "step" ? `Paso ${slide.stepNumber} de ${slide.stepTotal}` : `${index + 1} / ${slides.length}`}
                                </span>
                            </div>
                            <DialogDescription className="sr-only">Guía paso a paso: {guide.title}</DialogDescription>
                            <Progress value={((index + 1) / slides.length) * 100} className="h-1.5" aria-label="Avance de la guía" />
                        </header>

                        <div className="flex min-h-0 flex-1">
                            <nav className="hidden w-60 flex-none overflow-y-auto border-r border-border bg-muted/30 p-3 lg:block" aria-label="Partes de la guía">
                                <ol className="space-y-1">
                                    {slides.map((item, itemIndex) => (
                                        <li key={`${item.kind}-${itemIndex}`}>
                                            <button
                                                type="button"
                                                onClick={() => go(itemIndex)}
                                                aria-current={itemIndex === index ? "step" : undefined}
                                                className={cn(
                                                    "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition",
                                                    itemIndex === index ? "bg-white font-semibold text-[#071D4F] shadow-sm" : "text-muted-foreground hover:bg-white/70",
                                                )}
                                            >
                                                <span className={cn("mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] font-bold", itemIndex < index ? "bg-primary text-white" : "bg-border text-[#071D4F]")}>
                                                    {itemIndex < index ? <Check className="h-3 w-3" aria-hidden /> : itemIndex + 1}
                                                </span>
                                                <span className="line-clamp-2">{item.kind === "step" ? `Paso ${item.stepNumber}: ${item.label}` : item.label}</span>
                                            </button>
                                        </li>
                                    ))}
                                </ol>
                            </nav>
                            <div className="min-h-0 flex-1 overflow-y-auto bg-[#F5F5F8] px-5 py-6 sm:px-7">
                                <SlideBody key={index} guide={guide} slide={slide} active={open} />
                            </div>
                        </div>

                        <footer className="flex items-center justify-between gap-3 border-t border-border bg-white px-5 py-3 sm:px-7">
                            <Button type="button" variant="outline" onClick={() => go(index - 1)} disabled={index === 0} className="min-h-11">
                                <ArrowLeft className="mr-2 h-4 w-4" aria-hidden /> Anterior
                            </Button>
                            {last ? (
                                <Button type="button" onClick={() => onOpenChange(false)} className="min-h-11">
                                    Entendido
                                </Button>
                            ) : (
                                <Button type="button" onClick={() => go(index + 1)} className="min-h-11">
                                    Siguiente <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                                </Button>
                            )}
                        </footer>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
};

export default IntegrationGuideDialog;
