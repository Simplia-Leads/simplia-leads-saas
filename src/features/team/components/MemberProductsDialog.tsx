import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Loader2, AlertTriangle } from 'lucide-react';
import {
    UNCATEGORIZED_LABEL,
    groupAssignableProductsByCategory,
    type AssignableProduct,
} from '@/domain/products/assignableProducts';
import type { AssignableProductOption, OrganizationMember } from '@/infrastructure/supabase/TeamClient';

/**
 * Qué productos atiende un asesor.
 *
 * Agrupado por categoría y con "marcar toda la categoría" porque un negocio
 * puede tener 60 fichas en el catálogo: una lista plana de 60 casillas es
 * inservible, y era el motivo por el que se consideró inventar un nivel de
 * "áreas comerciales" aparte. Agrupar resuelve la usabilidad sin añadir una
 * entidad de configuración que se desincronice del catálogo.
 */
interface MemberProductsDialogProps {
    member: OrganizationMember | null;
    availableProducts: AssignableProductOption[];
    onClose: () => void;
    onSave: (userId: string, products: string[]) => Promise<void>;
}

export const MemberProductsDialog = ({ member, availableProducts, onClose, onSave }: MemberProductsDialogProps) => {
    const [selected, setSelected] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setSelected(member?.products ?? []);
    }, [member]);

    const groups = useMemo(() => {
        const products: AssignableProduct[] = availableProducts.map((product) => ({
            value: product.value,
            category: product.category,
            sources: [],
        }));
        return groupAssignableProductsByCategory(products);
    }, [availableProducts]);

    // Un asesor puede tener adscrito un producto que el negocio ya borró o
    // renombró en el catálogo. No se oculta: se muestra marcado como huérfano
    // para que el admin decida, porque ese producto ya no le llega por reparto y
    // callarlo dejaría al asesor sin leads sin explicación.
    const orphans = useMemo(() => {
        const known = new Set(availableProducts.map((product) => product.value));
        return selected.filter((value) => !known.has(value));
    }, [selected, availableProducts]);

    const toggle = (value: string) => {
        setSelected((current) => current.includes(value)
            ? current.filter((item) => item !== value)
            : [...current, value]);
    };

    const toggleCategory = (values: string[], allSelected: boolean) => {
        setSelected((current) => allSelected
            ? current.filter((item) => !values.includes(item))
            : [...new Set([...current, ...values])]);
    };

    const handleSave = async () => {
        if (!member) return;
        setSaving(true);
        try {
            await onSave(member.user_id, selected);
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={Boolean(member)} onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
            <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Productos de {member?.displayName || member?.email}</DialogTitle>
                    <DialogDescription>
                        Solo recibirá leads de los productos que marques, en exclusiva. Si no marcas ninguno es
                        generalista: recibe los leads cuyo producto no se conoce o que nadie cubre (por ejemplo, en un
                        negocio sin preguntas filtro).
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
                    {groups.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-[#DFDDED] p-6 text-center text-sm text-[#5F6F8C]">
                            Este negocio todavía no tiene productos. Añádelos en el catálogo o en las preguntas
                            filtro del Asistente de Ventas y aparecerán aquí automáticamente.
                        </p>
                    ) : null}

                    {groups.map((group) => {
                        const values = group.products.map((product) => product.value);
                        const allSelected = values.every((value) => selected.includes(value));
                        return (
                            <div key={group.label} className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <p className="text-sm font-semibold text-[#071D4F]">
                                        {group.label}
                                        {group.category === null ? (
                                            <span className="ml-2 text-xs font-normal text-[#5F6F8C]">
                                                (sin categoría en el catálogo)
                                            </span>
                                        ) : null}
                                    </p>
                                    <Button type="button" variant="ghost" size="sm" onClick={() => toggleCategory(values, allSelected)}>
                                        {allSelected ? 'Quitar toda la categoría' : 'Marcar toda la categoría'}
                                    </Button>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {group.products.map((product) => (
                                        <label
                                            key={product.value}
                                            className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#DFDDED] p-2 text-sm"
                                        >
                                            <Checkbox
                                                className="mt-0.5"
                                                checked={selected.includes(product.value)}
                                                onCheckedChange={() => toggle(product.value)}
                                            />
                                            <span>{product.value}</span>
                                        </label>
                                    ))}
                                </div>
                            </div>
                        );
                    })}

                    {orphans.length > 0 ? (
                        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                            <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                                <AlertTriangle className="h-4 w-4" />
                                Productos que ya no existen en el catálogo
                            </p>
                            <p className="text-xs text-amber-900">
                                Se guardaron con un nombre que el negocio cambió o borró. No le llega ningún lead
                                por ellos: desmárcalos y elige el nombre actual.
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {orphans.map((value) => (
                                    <Badge
                                        key={value}
                                        variant="outline"
                                        className="cursor-pointer border-amber-400"
                                        onClick={() => toggle(value)}
                                    >
                                        {value} ✕
                                    </Badge>
                                ))}
                            </div>
                        </div>
                    ) : null}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
                    <Button onClick={handleSave} disabled={saving}>
                        {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando…</> : 'Guardar'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export { UNCATEGORIZED_LABEL };
