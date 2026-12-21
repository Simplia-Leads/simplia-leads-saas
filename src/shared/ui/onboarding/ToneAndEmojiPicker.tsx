import type { ReactNode } from "react";
import { FileText, Smile, Sparkles } from "lucide-react";
import { InfoSealPopover, type InfoSealContent } from "@/shared/ui/onboarding/InfoSealPopover";
import { SelectableOptionCard } from "@/shared/ui/onboarding/OptionCards";
import { EmojiStylePreview } from "@/shared/ui/onboarding/examples/EmojiStylePreview";

export type EmojiMode = "moderate" | "none" | "commercial_only";

export type EmojiModeOption = { value: EmojiMode; label: string; description: string };

const ICONS = { moderate: Smile, none: FileText, commercial_only: Sparkles } as const;

/**
 * «Tono y emojis»: las tres opciones de emojis con la vista previa de chat a la derecha (debajo en pantallas
 * angostas). Es el mismo componente en el onboarding y en Ajustes del asistente. `extra` queda para lo que Ajustes
 * suma debajo (el texto libre del tono) y para el trato de tú o usted cuando llegue.
 */
export const ToneAndEmojiPicker = ({ value, onChange, options, infoSeal, extra }: {
    value: EmojiMode;
    onChange: (next: EmojiMode) => void;
    options: ReadonlyArray<EmojiModeOption>;
    infoSeal?: InfoSealContent;
    extra?: ReactNode;
}) => (
    <div className="space-y-5">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start">
            <div className="min-w-0 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#071D4F]">Elige una opción</p>
                    {infoSeal && <InfoSealPopover info={infoSeal} />}
                </div>
                <div className="grid gap-3" role="radiogroup" aria-label="Uso de emojis">
                    {options.map((option) => (
                        <SelectableOptionCard
                            key={option.value}
                            selected={value === option.value}
                            icon={ICONS[option.value]}
                            label={option.label}
                            description={option.description}
                            onClick={() => onChange(option.value)}
                        />
                    ))}
                </div>
            </div>
            <div className="min-w-0 space-y-2 lg:sticky lg:top-24">
                <p className="text-sm font-semibold text-[#071D4F]">Así le escribiría a un cliente</p>
                <EmojiStylePreview mode={value} />
            </div>
        </div>
        {extra}
    </div>
);
