import { useState } from "react";
import { Lightbulb, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { CatalogEditorItem } from "@/shared/ui/catalog/CatalogEditor";

const CURRENCIES = ["USD", "EUR", "COP", "MXN", "PEN", "CLP", "ARS", "BRL"];

const emptyItem = (): CatalogEditorItem => ({
    name: "",
    kind: "producto",
    category: "",
    description: "",
    priceAmount: null,
    priceAmountMax: null,
    priceCurrency: "USD",
    priceNote: "",
    isActive: true,
});

const priceLabel = (item: CatalogEditorItem) => {
    if (item.priceAmount == null) return "Precio por consultar";
    const currency = item.priceCurrency || "USD";
    if (item.priceAmountMax != null) return `${currency} ${item.priceAmount}–${item.priceAmountMax}`;
    return `${currency} ${item.priceAmount}${item.priceNote ? ` · ${item.priceNote}` : ""}`;
};

export const OnboardingCatalogItems = ({
    items,
    maxItems,
    disabled,
    onChange,
}: {
    items: CatalogEditorItem[];
    maxItems: number;
    disabled?: boolean;
    onChange: (items: CatalogEditorItem[]) => void;
}) => {
    const [editingIndex, setEditingIndex] = useState<number | null>(null);
    const [editor, setEditor] = useState<CatalogEditorItem | null>(null);

    const openNew = () => {
        setEditingIndex(null);
        setEditor(emptyItem());
    };
    const openEdit = (index: number) => {
        setEditingIndex(index);
        setEditor({ ...items[index] });
    };
    const close = () => {
        setEditingIndex(null);
        setEditor(null);
    };
    const save = () => {
        if (!editor?.name.trim()) return;
        const normalized = { ...editor, name: editor.name.trim() };
        onChange(editingIndex == null
            ? [...items, normalized]
            : items.map((item, index) => index === editingIndex ? normalized : item));
        close();
    };

    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="font-semibold text-[#071D4F]">Productos y servicios</h3>
                    <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                        Agrega lo que más consultan tus clientes. El asistente podrá mostrar la lista completa y usar la descripción y el precio cuando le pregunten por una opción específica.
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{items.length} de {maxItems} fichas.</p>
                </div>
                <Button type="button" variant="outline" className="min-h-11" disabled={disabled || items.length >= maxItems} onClick={openNew}>
                    <Plus className="mr-2 h-4 w-4" />Agregar
                </Button>
            </div>

            <div className="flex gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-6 text-muted-foreground">
                <Lightbulb className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden />
                <p><strong className="text-[#071D4F]">Te recomendamos empezar por</strong> los productos o servicios más vendidos, los que tienen un precio definido y los que generan más preguntas. Incluye condiciones importantes que sueles repetir a tus clientes.</p>
            </div>

            {items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-white p-8 text-center">
                    <p className="font-semibold text-[#071D4F]">Todavía no agregaste una ficha</p>
                    <p className="mt-1 text-sm text-muted-foreground">Crea una ficha para ver a la derecha cómo la usaría tu asistente, o importa tu catálogo en el siguiente mini-paso.</p>
                    <Button type="button" className="mt-4 min-h-11" disabled={disabled} onClick={openNew}><Plus className="mr-2 h-4 w-4" />Crear primera ficha</Button>
                </div>
            ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((item, index) => (
                        <Card key={`${item.name}-${index}`} className="h-full border-border shadow-card transition-shadow duration-200 hover:shadow-card-hover">
                            <CardContent className="flex h-full flex-col gap-3 p-4">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="truncate font-semibold text-[#071D4F]">{item.name || "Sin nombre"}</p>
                                        <div className="mt-1 flex flex-wrap gap-1"><Badge variant="secondary">{item.kind === "servicio" ? "Servicio" : "Producto"}</Badge>{item.category && <Badge variant="outline">{item.category}</Badge>}</div>
                                    </div>
                                </div>
                                <p className="line-clamp-3 flex-1 text-sm text-muted-foreground">{item.description || "Sin detalle adicional."}</p>
                                <p className="text-sm font-medium text-[#071D4F]">{priceLabel(item)}</p>
                                <div className="flex items-center justify-end gap-1 border-t pt-2">
                                    <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={disabled} onClick={() => openEdit(index)}><Pencil className="mr-1 h-3.5 w-3.5" />Editar</Button>
                                    <Button type="button" variant="ghost" size="sm" disabled={disabled} className="min-h-11 min-w-11 text-destructive hover:text-destructive" onClick={() => onChange(items.filter((_, position) => position !== index))} aria-label={`Quitar ${item.name || "ficha"}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open) close(); }}>
                <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{editingIndex == null ? "Agregar producto o servicio" : "Editar ficha"}</DialogTitle>
                        <DialogDescription>Escribe solo lo que el asistente puede afirmar frente a un cliente.</DialogDescription>
                    </DialogHeader>
                    {editor && (
                        <div className="grid gap-4 py-2 sm:grid-cols-2 [&_button]:min-h-11 [&_input]:min-h-11">
                            <div className="space-y-2 sm:col-span-2"><Label htmlFor="catalog-name">Nombre *</Label><Input className="min-h-11" id="catalog-name" value={editor.name} onChange={(event) => setEditor({ ...editor, name: event.target.value })} placeholder="Ej. Limpieza dental" autoFocus /></div>
                            <div className="space-y-2"><Label>Tipo *</Label><Select value={editor.kind} onValueChange={(kind) => setEditor({ ...editor, kind: kind as CatalogEditorItem["kind"] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="producto">Producto</SelectItem><SelectItem value="servicio">Servicio</SelectItem></SelectContent></Select></div>
                            <div className="space-y-2"><Label htmlFor="catalog-category">Categoría (opcional)</Label><Input id="catalog-category" value={editor.category || ""} onChange={(event) => setEditor({ ...editor, category: event.target.value })} /></div>
                            <div className="space-y-2 sm:col-span-2"><Label htmlFor="catalog-description">Detalle (opcional)</Label><Textarea id="catalog-description" rows={4} value={editor.description || ""} onChange={(event) => setEditor({ ...editor, description: event.target.value })} placeholder="Qué incluye, requisitos y condiciones." /></div>
                            <div className="space-y-2"><Label>Moneda</Label><Select value={editor.priceCurrency || "USD"} onValueChange={(priceCurrency) => setEditor({ ...editor, priceCurrency })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CURRENCIES.map((currency) => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}</SelectContent></Select></div>
                            <div className="space-y-2"><Label htmlFor="catalog-price-from">Precio desde (opcional)</Label><Input id="catalog-price-from" type="number" min={0} inputMode="decimal" value={editor.priceAmount ?? ""} onChange={(event) => setEditor({ ...editor, priceAmount: event.target.value === "" ? null : Number(event.target.value) })} /></div>
                            <div className="space-y-2"><Label htmlFor="catalog-price-to">Precio hasta (opcional)</Label><Input id="catalog-price-to" type="number" min={0} inputMode="decimal" value={editor.priceAmountMax ?? ""} onChange={(event) => setEditor({ ...editor, priceAmountMax: event.target.value === "" ? null : Number(event.target.value) })} /></div>
                            <div className="space-y-2"><Label htmlFor="catalog-price-note">Nota de precio (opcional)</Label><Input id="catalog-price-note" value={editor.priceNote || ""} onChange={(event) => setEditor({ ...editor, priceNote: event.target.value })} placeholder="Ej. por sesión" /></div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" className="min-h-11" onClick={close}>Cancelar</Button>
                        <Button type="button" className="min-h-11" disabled={!editor?.name.trim()} onClick={save}>Guardar ficha</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
};
