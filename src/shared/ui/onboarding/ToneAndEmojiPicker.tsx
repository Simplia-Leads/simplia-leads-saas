import type { ReactNode } from "react";
import { Briefcase, FileText, Smile, Sparkles, UserRound } from "lucide-react";
import { ADDRESS_FORMS, DEFAULT_ADDRESS_FORM, type AddressForm } from "@/domain/bre/addressForm";
import { InfoSealPopover, type InfoSealContent } from "@/shared/ui/onboarding/InfoSealPopover";
import { SelectableOptionCard } from "@/shared/ui/onboarding/OptionCards";
import { EmojiStylePreview } from "@/shared/ui/onboarding/examples/EmojiStylePreview";

export type EmojiMode = "moderate" | "none" | "commercial_only";

export type EmojiModeOption = { value: EmojiMode; label: string; description: string };

const ICONS = { moderate: Smile, none: FileText, commercial_only: Sparkles } as const;

const ADDRESS_FORM_ICONS = { usted: Briefcase, tu: UserRound } as const;

/** Lo que el negocio lee al elegir el trato. «Usted» va primero: es lo que ya tienen todos. */
const ADDRESS_FORM_OPTIONS: Record<AddressForm, { label: string; description: string }> = {
    usted: {
        label: "Tratar de usted",
        description: "«¿Desea agendar su cita?». El trato formal de siempre: es lo que usa tu asistente hoy.",
    },
    tu: {
        label: "Tratar de tú",
        description: "«¿Deseas agendar tu cita?». Un trato más cercano, en todos los mensajes del asistente.",
    },
};

/**
 * «Tono y emojis»: las tres opciones de emojis y el trato de tú o de usted, con la misma conversación de
 * ejemplo al lado (debajo en pantallas angostas) para que el negocio vea la diferencia antes de elegir.
 * Es el mismo componente en el onboarding y en Ajustes del asistente; `extra` queda para lo que Ajustes
 * suma debajo (el texto libre del tono y el aviso de las plantillas que editó a mano).
 */
export const ToneAndEmojiPicker = ({ value, onChange, options, addressForm = DEFAULT_ADDRESS_FORM, onAddressFormChange, infoSeal, extra }: {
    value: EmojiMode;
    onChange: (next: EmojiMode) => void;
    options: ReadonlyArray<EmojiModeOption>;
    addressForm?: AddressForm;
    onAddressFormChange?: (next: AddressForm) => void;
    infoSeal?: InfoSealContent;
    extra?: ReactNode;
}) => (
    <div className="space-y-5">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start">
            <div className="min-w-0 space-y-5">
                <div className="space-y-3">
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
                {onAddressFormChange && (
                    <div className="space-y-3">
                        <p className="text-sm font-semibold text-[#071D4F]">¿Cómo trata a tus clientes?</p>
                        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Trato con el cliente">
                            {ADDRESS_FORMS.map((option) => (
                                <SelectableOptionCard
                                    key={option}
                                    selected={addressForm === option}
                                    icon={ADDRESS_FORM_ICONS[option]}
                                    label={ADDRESS_FORM_OPTIONS[option].label}
                                    description={ADDRESS_FORM_OPTIONS[option].description}
                                    onClick={() => onAddressFormChange(option)}
                                />
                            ))}
                        </div>
                    </div>
                )}
            </div>
            <div className="min-w-0 space-y-2 lg:sticky lg:top-24">
                <p className="text-sm font-semibold text-[#071D4F]">Así le escribiría a un cliente</p>
                <EmojiStylePreview mode={value} addressForm={addressForm} />
            </div>
        </div>
        {extra}
    </div>
);
