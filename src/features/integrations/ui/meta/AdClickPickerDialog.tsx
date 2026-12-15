import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, MousePointerClick, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAdClickList } from "@/hooks/useMetaCapiConfig";
import {
    AD_CLICK_RECENT_DAYS,
    buildAdClickLeadHref,
    buildServerPageMeta,
    formatClickAge,
    isClickTooOldForMeta,
    shortenCtwaClid,
    type AdClickItem,
} from "@/domain/meta/adClickPicker";
import { TablePaginationControls } from "@/shared/ui/dashboard/TablePaginationControls";

interface AdClickPickerDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Llena el campo «Clic del anuncio» del panel con el clic elegido. */
    onUseClick: (ctwaClid: string) => void;
}

const SEARCH_DEBOUNCE_MS = 350;

/**
 * «Consultar ctwa_clid» (dueño, 2026-12-15): las conversaciones de WhatsApp que llegaron desde un
 * anuncio, de la más reciente a la más antigua y con cuántos días hace del clic. Solo nombre,
 * teléfono y clic; filtros por 7 días / todos, rango de fechas y búsqueda; 20 por página contra el
 * servidor. «Usar este clic» llena el campo del panel y «Ver información del lead» abre la
 * conversación dentro de la app, en la pestaña de Conversaciones donde está ese lead.
 */
export const AdClickPickerDialog = ({ open, onOpenChange, onUseClick }: AdClickPickerDialogProps) => {
    const navigate = useNavigate();
    const [searchText, setSearchText] = useState("");
    const [search, setSearch] = useState("");
    const [recentOnly, setRecentOnly] = useState(false);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [page, setPage] = useState(1);

    // La búsqueda espera a que se deje de escribir; cualquier filtro nuevo vuelve a la página 1.
    useEffect(() => {
        const timer = window.setTimeout(() => {
            setSearch(searchText);
            setPage(1);
        }, SEARCH_DEBOUNCE_MS);
        return () => window.clearTimeout(timer);
    }, [searchText]);

    const query = useAdClickList(
        { search, sinceDays: recentOnly ? AD_CLICK_RECENT_DAYS : null, from, to, page },
        open,
    );
    const result = query.data;
    const items = result?.items ?? [];
    const pageMeta = buildServerPageMeta(result?.total ?? 0, page);
    const refreshing = query.isFetching && !query.isLoading;

    const changeFilter = (apply: () => void) => {
        apply();
        setPage(1);
    };

    const openLead = (item: AdClickItem) => {
        onOpenChange(false);
        navigate(buildAdClickLeadHref(item.view, item.conversationId));
    };

    const pickClick = (item: AdClickItem) => {
        onUseClick(item.ctwaClid);
        onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] w-[calc(100%-2rem)] max-w-3xl flex-col gap-4 overflow-hidden">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <MousePointerClick className="h-5 w-5 text-[#773AFB]" />
                        Clics de anuncio de tus conversaciones
                    </DialogTitle>
                    <DialogDescription>
                        Conversaciones de WhatsApp que llegaron desde un anuncio, de la más reciente a la más antigua.
                        Los días se cuentan desde el primer mensaje con ese clic. Meta solo acepta en la prueba un clic
                        de hace menos de {AD_CLICK_RECENT_DAYS} días.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-3 sm:grid-cols-[auto_1fr_1fr]">
                    <div className="grid gap-1">
                        <Label className="text-xs">Mostrar</Label>
                        <div className="flex gap-2" role="radiogroup" aria-label="Antigüedad del clic">
                            <Button
                                type="button"
                                size="sm"
                                role="radio"
                                aria-checked={recentOnly}
                                variant={recentOnly ? "default" : "outline"}
                                onClick={() => changeFilter(() => setRecentOnly(true))}
                            >
                                Últimos {AD_CLICK_RECENT_DAYS} días
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                role="radio"
                                aria-checked={!recentOnly}
                                variant={!recentOnly ? "default" : "outline"}
                                onClick={() => changeFilter(() => setRecentOnly(false))}
                            >
                                Todos
                            </Button>
                        </div>
                    </div>
                    <div className="grid gap-1">
                        <Label htmlFor="ad-click-from" className="text-xs">Desde</Label>
                        <Input
                            id="ad-click-from"
                            type="date"
                            value={from}
                            max={to || undefined}
                            onChange={(event) => changeFilter(() => setFrom(event.target.value))}
                        />
                    </div>
                    <div className="grid gap-1">
                        <Label htmlFor="ad-click-to" className="text-xs">Hasta</Label>
                        <Input
                            id="ad-click-to"
                            type="date"
                            value={to}
                            min={from || undefined}
                            onChange={(event) => changeFilter(() => setTo(event.target.value))}
                        />
                    </div>
                </div>

                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={searchText}
                        onChange={(event) => setSearchText(event.target.value)}
                        placeholder="Buscar por nombre o número de teléfono"
                        aria-label="Buscar por nombre o número de teléfono"
                        className="pl-9"
                        autoComplete="off"
                    />
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto rounded-md border">
                    {query.isLoading ? (
                        <p className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" /> Consultando tus conversaciones...
                        </p>
                    ) : query.error ? (
                        <Alert variant="destructive" className="m-3">
                            <AlertDescription>
                                {query.error instanceof Error ? query.error.message : "No se pudieron consultar los clics de anuncio."}
                            </AlertDescription>
                        </Alert>
                    ) : items.length === 0 ? (
                        <p className="p-8 text-center text-sm text-muted-foreground">
                            {search || from || to || recentOnly
                                ? "Ningún clic coincide con estos filtros. Prueba con «Todos» o cambia las fechas."
                                : "Todavía no llegó ninguna conversación de WhatsApp desde un anuncio."}
                        </p>
                    ) : (
                        <ul className={`divide-y ${refreshing ? "opacity-60" : ""}`}>
                            {items.map((item) => (
                                <li key={item.conversationId} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0 space-y-0.5 text-sm">
                                        <p className="truncate font-medium">{item.name || "Sin nombre"}</p>
                                        <p className="text-xs text-muted-foreground">{item.phone || "Sin número"}</p>
                                        <p className="text-xs">
                                            <code title="Clic completo con «Usar este clic»">{shortenCtwaClid(item.ctwaClid)}</code>{" "}
                                            <span className={isClickTooOldForMeta(item.daysAgo) ? "text-amber-700" : "text-muted-foreground"}>
                                                · clic {formatClickAge(item.daysAgo)}
                                            </span>
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 flex-wrap gap-2">
                                        <Button type="button" size="sm" onClick={() => pickClick(item)}>
                                            Usar este clic
                                        </Button>
                                        <Button type="button" size="sm" variant="outline" onClick={() => openLead(item)}>
                                            Ver información del lead
                                        </Button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                {result?.truncated ? (
                    <p className="text-xs text-muted-foreground">
                        Tu negocio tiene muchísimos clics: se muestran los más recientes.
                    </p>
                ) : null}
                <TablePaginationControls pageState={pageMeta} onPageChange={setPage} />
            </DialogContent>
        </Dialog>
    );
};
