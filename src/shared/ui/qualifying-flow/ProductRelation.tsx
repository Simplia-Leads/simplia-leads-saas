import { AlertTriangle } from "lucide-react";
import {
    PRODUCT_CHOOSE_MESSAGE,
    PRODUCT_HELP_RELATED,
    PRODUCT_HELP_UNRELATED,
    PRODUCT_NO_CATALOG_MESSAGE,
    PRODUCT_RELATION_LABEL,
    missingProductMessage,
    relatedProductState,
} from "@/domain/bre/qualifyingEditor";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/**
 * «¿Relacionar este flujo con un producto?» de una salida que pasa al equipo humano. Marcada, se elige uno de los
 * productos activos del catálogo y el lead llega solo a los asesores que lo atienden.
 *
 * `value`: `null` o `undefined` = sin relación; `""` = marcada sin elegir todavía.
 */
export const ProductRelation = ({
    idBase,
    value,
    catalogProductNames,
    onChange,
    onOpenProducts,
}: {
    idBase: string;
    value: string | null | undefined;
    catalogProductNames: string[];
    onChange: (value: string | null) => void;
    /** Lleva al catálogo para agregar productos; sin él, el aviso solo indica dónde hacerlo. */
    onOpenProducts?: () => void;
}) => {
    const state = relatedProductState(value, catalogProductNames);
    const checked = state.kind !== "off";
    const noCatalog = catalogProductNames.length === 0;
    const selected = state.kind === "ok" ? state.name : "";
    const helpId = `${idBase}-help`;
    const selectId = `${idBase}-select`;
    const problem = state.kind === "missing" ? missingProductMessage(state.name)
        : state.kind === "pending" && !noCatalog ? PRODUCT_CHOOSE_MESSAGE : null;

    return (
        <div className="space-y-2 rounded-lg bg-[#F5F5F8] p-2 text-sm sm:col-span-2">
            <div className="flex items-start gap-3">
                <Checkbox
                    id={`${idBase}-check`}
                    className="mt-0.5"
                    checked={checked}
                    aria-describedby={helpId}
                    onCheckedChange={(next) => onChange(next === true ? "" : null)}
                />
                <div className="min-w-0">
                    <Label htmlFor={`${idBase}-check`} className="cursor-pointer font-medium text-[#071D4F]">{PRODUCT_RELATION_LABEL}</Label>
                    <p id={helpId} className="mt-0.5 text-xs text-muted-foreground">{checked ? PRODUCT_HELP_RELATED : PRODUCT_HELP_UNRELATED}</p>
                </div>
            </div>
            {checked && (
                <div className="space-y-1.5 pl-0 sm:pl-7">
                    {noCatalog ? (
                        <p className="text-xs text-amber-800" role="status">
                            {PRODUCT_NO_CATALOG_MESSAGE}
                            {onOpenProducts && (
                                <>
                                    {" "}
                                    <button type="button" className="font-semibold underline" onClick={onOpenProducts}>Ir a Productos</button>
                                </>
                            )}
                        </p>
                    ) : (
                        <>
                            <Label htmlFor={selectId} className="text-xs font-medium text-[#071D4F]">Producto</Label>
                            <Select value={selected} onValueChange={(next) => onChange(next)}>
                                <SelectTrigger id={selectId} className="min-h-11" aria-invalid={Boolean(problem)} aria-describedby={problem ? `${idBase}-problem` : undefined}>
                                    <SelectValue placeholder="Elige un producto" />
                                </SelectTrigger>
                                <SelectContent>
                                    {catalogProductNames.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </>
                    )}
                    {problem && (
                        <p id={`${idBase}-problem`} className="flex items-start gap-1.5 text-xs text-destructive" role="alert">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden />{problem}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
};
