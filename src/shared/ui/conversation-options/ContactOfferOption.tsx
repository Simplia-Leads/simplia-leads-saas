import { Check, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import {
    CONTACT_OFFER_NON_TRIGGER_EXAMPLES,
    CONTACT_OFFER_TEXT_MAX,
    CONTACT_OFFER_TRIGGER_EXAMPLES,
    DEFAULT_CONTACT_OFFER_TEXT,
    RECOMMENDED_CONTACT_OFFER_MOMENT,
    type ContactOfferMoment,
} from "@/domain/bre/contactOffer";

export interface ContactOfferValue {
    enabled: boolean;
    /** Vacío = el texto de siempre (DEFAULT_CONTACT_OFFER_TEXT). */
    text: string;
    moment: ContactOfferMoment;
}

const MOMENTS: Array<{ value: ContactOfferMoment; title: string; detail: string }> = [
    {
        value: "booking",
        title: "Al mostrar los horarios",
        detail: "El cliente ya dejó sus datos: si no quiere agendar, tu equipo igual tiene con qué contactarlo.",
    },
    {
        value: "data",
        title: "Al pedir los datos",
        detail: "Se ofrece antes de que deje sus datos. Algunos clientes que sí iban a agendar eligen que los llamen.",
    },
];

/**
 * «Ofrecer contacto con un asesor sin agendar» (Plan 7, 2026-11-19): interruptor, momento con la recomendación de
 * la plataforma, texto editable y qué frases lo activan. Los ejemplos salen de `contactOffer.ts` y la prueba
 * `conversationPreview.test.mjs` los pasa por el reconocedor del runtime, así que lo que dice la pantalla es cierto.
 */
export const ContactOfferOption = ({
    value,
    onChange,
    objective,
    bookingReachable,
    disabled = false,
}: {
    value: ContactOfferValue;
    onChange: (value: ContactOfferValue) => void;
    objective: "appointments" | "meetings";
    /** Alguna respuesta lleva a la agenda; sin eso no hay horarios donde ofrecerlo. */
    bookingReachable: boolean;
    disabled?: boolean;
}) => {
    const meeting = objective === "meetings" ? "reunión" : "cita";
    const tooLong = value.text.trim().length > CONTACT_OFFER_TEXT_MAX;
    const locked = disabled || !bookingReachable;
    return (
        <div className="space-y-4">
            <div className="space-y-2">
                <p className="font-semibold text-[#071D4F]">Ofrecer contacto con un asesor sin agendar</p>
                <p className="text-sm leading-6 text-muted-foreground">
                    Para el cliente que no quiere una {meeting}: el asistente le ofrece, una sola vez, que un asesor lo
                    contacte sin agendar. Si acepta, o si en ese momento escribe algo como «solo envíeme la cotización» o
                    «que me contacten», tu equipo recibe el aviso con sus datos para contactarlo y darle lo que pidió.
                    Cuenta como lead calificado, igual que cuando el cliente pide hablar con una persona.
                </p>
                {!bookingReachable && (
                    <p className="rounded-xl border border-dashed p-3 text-xs leading-5 text-muted-foreground">
                        Ninguna respuesta de tus preguntas lleva a la agenda: no hay horarios donde ofrecerlo. Todas pasan
                        a tu equipo.
                    </p>
                )}
            </div>
            <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-[#071D4F]">
                <Switch checked={value.enabled && bookingReachable} disabled={locked}
                    onCheckedChange={(enabled) => onChange({ ...value, enabled })} />
                {value.enabled && bookingReachable ? "Activado: se ofrece el contacto sin agendar" : `Desactivado: el asistente solo ofrece agendar la ${meeting}`}
            </label>

            {value.enabled && bookingReachable && (
                <>
                    <fieldset className="space-y-2">
                        <legend className="text-sm font-semibold text-[#071D4F]">¿Cuándo lo ofrece?</legend>
                        <RadioGroup value={value.moment} disabled={disabled}
                            onValueChange={(moment) => onChange({ ...value, moment: moment === "data" ? "data" : "booking" })}
                            className="grid gap-2 sm:grid-cols-2">
                            {MOMENTS.map((moment) => (
                                <label key={moment.value} htmlFor={`contact-offer-${moment.value}`}
                                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${value.moment === moment.value ? "border-primary bg-primary/5" : "bg-white"}`}>
                                    <RadioGroupItem id={`contact-offer-${moment.value}`} value={moment.value} className="mt-0.5" />
                                    <span className="min-w-0">
                                        <span className="flex flex-wrap items-center gap-2 font-medium text-[#071D4F]">
                                            {moment.title}
                                            {moment.value === RECOMMENDED_CONTACT_OFFER_MOMENT && <Badge>Recomendado</Badge>}
                                        </span>
                                        <span className="mt-1 block text-xs leading-5 text-muted-foreground">{moment.detail}</span>
                                    </span>
                                </label>
                            ))}
                        </RadioGroup>
                    </fieldset>

                    <div className="space-y-2">
                        <Label htmlFor="contact-offer-text">Texto de la oferta</Label>
                        <Input
                            id="contact-offer-text"
                            value={value.text}
                            disabled={disabled}
                            maxLength={CONTACT_OFFER_TEXT_MAX + 20}
                            placeholder={DEFAULT_CONTACT_OFFER_TEXT}
                            onChange={(event) => onChange({ ...value, text: event.target.value })}
                        />
                        <p className="text-xs text-muted-foreground">Si lo dejas vacío, se usa «{DEFAULT_CONTACT_OFFER_TEXT}».</p>
                        {tooLong && <p className="text-xs text-red-600">Máximo {CONTACT_OFFER_TEXT_MAX} caracteres.</p>}
                    </div>
                </>
            )}

            <div className="grid gap-3 rounded-xl border bg-white p-3 text-sm sm:grid-cols-2">
                <div>
                    <p className="font-semibold text-[#071D4F]">Lo entiende como «que me contacten»</p>
                    <ul className="mt-2 space-y-1">
                        {CONTACT_OFFER_TRIGGER_EXAMPLES.map((phrase) => (
                            <li key={phrase} className="flex items-start gap-2 text-muted-foreground">
                                <Check className="mt-0.5 h-4 w-4 flex-none text-emerald-600" aria-hidden />«{phrase}»
                            </li>
                        ))}
                    </ul>
                </div>
                <div>
                    <p className="font-semibold text-[#071D4F]">No lo activan</p>
                    <ul className="mt-2 space-y-1">
                        {CONTACT_OFFER_NON_TRIGGER_EXAMPLES.map((phrase) => (
                            <li key={phrase} className="flex items-start gap-2 text-muted-foreground">
                                <X className="mt-0.5 h-4 w-4 flex-none text-red-500" aria-hidden />«{phrase}»
                            </li>
                        ))}
                    </ul>
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                        Un «sí» suelto también responde a los horarios, y posponer o pedir otro día no es pedir que lo
                        contacten. Solo cuenta mientras el cliente da sus datos o elige la hora.
                    </p>
                </div>
            </div>
        </div>
    );
};
