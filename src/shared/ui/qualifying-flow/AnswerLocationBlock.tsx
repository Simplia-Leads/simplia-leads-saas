import { useState } from "react";
import { MapPin, Sparkles } from "lucide-react";
import {
    applyLocationPatch,
    applyLocationSuggestion,
    locationHasUserData,
    setOptionIsLocation,
    type LocationSuggestion,
} from "@/domain/bre/qualifyingEditor";
import {
    LOCATION_ADDRESS_MAX_LENGTH,
    LOCATION_MAPS_URL_MAX_LENGTH,
    LOCATION_NAME_MAX_LENGTH,
    LOCATION_REFERENCES_MAX_LENGTH,
    formatLocationForCustomer,
    isCompleteQualifyingLocation,
    validateQualifyingLocation,
} from "@/domain/bre/qualifyingLocations";
import type { QualifyingOption } from "@/domain/bre/qualifyingTree";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { WeeklyScheduleEditor } from "@/shared/ui/forms/WeeklyScheduleEditor";

/**
 * La casilla «Esta respuesta es una sede o agencia» de una respuesta y, marcada, los datos de la sede que el cliente
 * lee junto a la respuesta. Solo existe en citas.
 */
export const AnswerLocationBlock = ({
    option,
    index,
    suggestions,
    onChange,
}: {
    option: QualifyingOption;
    index: number;
    /** Sedes que encontramos en la información del negocio y que todavía no están en las respuestas. */
    suggestions: LocationSuggestion[];
    onChange: (option: QualifyingOption) => void;
}) => {
    const [confirming, setConfirming] = useState(false);
    const [touched, setTouched] = useState(false);
    const location = option.location ?? null;
    const idBase = `sede-${option.optionKey}`;
    const errors = location ? validateQualifyingLocation(location) : [];
    const complete = isCompleteQualifyingLocation(location);

    const toggle = (checked: boolean) => {
        if (checked) {
            setTouched(false);
            onChange(setOptionIsLocation(option, true));
            return;
        }
        if (locationHasUserData(location, option.label)) {
            setConfirming(true);
            return;
        }
        onChange(setOptionIsLocation(option, false));
    };
    const patch = (value: Partial<NonNullable<QualifyingOption["location"]>>) => onChange(applyLocationPatch(option, value));
    const markTouched = () => setTouched(true);

    return (
        <div className="space-y-3 pl-0 sm:pl-10">
            <div className="flex items-start gap-3">
                <Checkbox
                    id={`${idBase}-check`}
                    className="mt-0.5"
                    checked={Boolean(location)}
                    onCheckedChange={(checked) => toggle(checked === true)}
                />
                <div className="min-w-0">
                    <Label htmlFor={`${idBase}-check`} className="cursor-pointer text-sm font-semibold text-[#071D4F]">
                        Esta respuesta es una sede o agencia
                    </Label>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        El cliente verá su nombre, ubicación y horario junto a la respuesta {index + 1}, y podrá agendar en ella.
                    </p>
                </div>
            </div>

            {location && (
                <div className="space-y-4 rounded-xl border border-primary/20 bg-primary/[0.03] p-3 sm:p-4" role="group" aria-label={`Datos de la sede de la respuesta ${index + 1}`}>
                    {suggestions.length > 0 && (
                        <div className="space-y-2">
                            <p className="flex items-center gap-1 text-xs font-semibold text-[#071D4F]">
                                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />Sedes que encontramos en tu información
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {suggestions.slice(0, 4).map((suggestion) => (
                                    <Button
                                        key={suggestion.name}
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-auto min-h-10 whitespace-normal text-left"
                                        onClick={() => { setTouched(false); onChange(applyLocationSuggestion(option, suggestion)); }}
                                    >
                                        Usar «{suggestion.name}» que encontramos en tu información
                                    </Button>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="grid gap-1.5">
                        <Label htmlFor={`${idBase}-name`} className="text-xs font-medium text-[#071D4F]">Nombre de la sede *</Label>
                        <Input
                            id={`${idBase}-name`}
                            value={location.name}
                            maxLength={LOCATION_NAME_MAX_LENGTH}
                            aria-required="true"
                            aria-invalid={touched && !location.name.trim()}
                            className="min-h-11"
                            placeholder="Ej: Sede Norte"
                            onBlur={markTouched}
                            onChange={(event) => patch({ name: event.target.value })}
                        />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor={`${idBase}-address`} className="text-xs font-medium text-[#071D4F]">Ubicación *</Label>
                        <Input
                            id={`${idBase}-address`}
                            value={location.address}
                            maxLength={LOCATION_ADDRESS_MAX_LENGTH}
                            aria-required="true"
                            aria-invalid={touched && !location.address.trim()}
                            className="min-h-11"
                            placeholder="Ej: Av. Principal y calle 2, edificio Central, piso 3"
                            onBlur={markTouched}
                            onChange={(event) => patch({ address: event.target.value })}
                        />
                    </div>
                    <fieldset className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
                        <legend className="text-xs font-medium text-[#071D4F]">Horario de atención *</legend>
                        <WeeklyScheduleEditor
                            idPrefix={`${idBase}-hours`}
                            value={location.weeklyHours}
                            title="Días y horas en que atiende esta sede"
                            description="Cada día puede tener su propio horario; los días sin marcar se muestran como cerrados."
                            onChange={(weeklyHours) => { markTouched(); patch({ weeklyHours }); }}
                        />
                    </fieldset>
                    <div className="grid gap-1.5">
                        <Label htmlFor={`${idBase}-maps`} className="text-xs font-medium text-[#071D4F]">Google Maps (opcional)</Label>
                        <Input
                            id={`${idBase}-maps`}
                            value={location.mapsUrl ?? ""}
                            maxLength={LOCATION_MAPS_URL_MAX_LENGTH}
                            inputMode="url"
                            className="min-h-11"
                            placeholder="https://maps.google.com/…"
                            onBlur={markTouched}
                            onChange={(event) => patch({ mapsUrl: event.target.value.trim() ? event.target.value : null })}
                        />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor={`${idBase}-refs`} className="text-xs font-medium text-[#071D4F]">Referencias (opcional)</Label>
                        <Textarea
                            id={`${idBase}-refs`}
                            value={location.references ?? ""}
                            maxLength={LOCATION_REFERENCES_MAX_LENGTH}
                            className="min-h-[72px]"
                            placeholder="Ej: frente al parque, junto a la farmacia"
                            onChange={(event) => patch({ references: event.target.value.trim() ? event.target.value : null })}
                        />
                    </div>

                    <p className="flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 flex-none text-primary" aria-hidden />
                        <span>
                            Si tus clientes conocen esta sede con otros nombres (por ejemplo «la del centro» o «la matriz»), escríbelos
                            en «Sinónimos» de esta respuesta: así el asistente la reconoce también con esas palabras.
                        </span>
                    </p>

                    {touched && errors.length > 0 && (
                        <ul className="list-disc space-y-0.5 pl-5 text-xs text-destructive" role="alert">
                            {errors.map((error) => <li key={error}>{error}</li>)}
                        </ul>
                    )}

                    {complete && (
                        <div className="rounded-xl border bg-white p-3">
                            <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Así lo verá el cliente</p>
                            <p className="mt-1 whitespace-pre-line break-words text-sm text-[#071D4F]">{formatLocationForCustomer(location)}</p>
                        </div>
                    )}
                </div>
            )}

            <AlertDialog open={confirming} onOpenChange={setConfirming}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>¿Quitar los datos de esta sede?</AlertDialogTitle>
                        <AlertDialogDescription>
                            La respuesta dejará de ser una sede y se borrarán su ubicación, horario, enlace y referencias. La
                            respuesta en sí se queda.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Conservar la sede</AlertDialogCancel>
                        <AlertDialogAction onClick={() => { setConfirming(false); onChange(setOptionIsLocation(option, false)); }}>
                            Quitar los datos
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};
