import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { partnersClient } from "@/features/partners/infrastructure/PartnersClient";
import type { OrganizationSearchResult } from "@/features/partners/model/types";

interface OrganizationPickerProps {
    value: OrganizationSearchResult | null;
    onChange: (organization: OrganizationSearchResult | null) => void;
    placeholder?: string;
    disabled?: boolean;
}

/**
 * Selector de UNA organización, respaldado por búsqueda server-side
 * (`admin_search_organizations`) en vez de filtrar un array en memoria —
 * mismo esqueleto Popover+Command que ChannelSelector.tsx, pero asíncrono.
 * No existía hoy en el repo un "buscar y elegir UNA organización".
 */
export const OrganizationPicker = ({ value, onChange, placeholder = "Buscar negocio...", disabled }: OrganizationPickerProps) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [debouncedQuery, setDebouncedQuery] = useState("");

    useEffect(() => {
        const timeout = setTimeout(() => setDebouncedQuery(query), 250);
        return () => clearTimeout(timeout);
    }, [query]);

    const searchQuery = useQuery({
        queryKey: ["partners", "search-organizations", debouncedQuery],
        queryFn: () => partnersClient.adminSearchOrganizations(debouncedQuery),
        enabled: open,
    });

    const results = searchQuery.data ?? [];

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    disabled={disabled}
                    className="w-full justify-between font-normal"
                >
                    {value ? value.name : placeholder}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                <Command shouldFilter={false}>
                    <CommandInput placeholder="Escribe el nombre del negocio..." value={query} onValueChange={setQuery} />
                    <CommandList>
                        {searchQuery.isFetching && (
                            <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
                                <Loader2 className="h-4 w-4 animate-spin" /> Buscando...
                            </div>
                        )}
                        {!searchQuery.isFetching && <CommandEmpty>No se encontraron negocios.</CommandEmpty>}
                        <CommandGroup>
                            {results.map((organization) => (
                                <CommandItem
                                    key={organization.id}
                                    value={organization.id}
                                    onSelect={() => {
                                        onChange(organization);
                                        setOpen(false);
                                    }}
                                >
                                    <Check className={cn("mr-2 h-4 w-4", value?.id === organization.id ? "opacity-100" : "opacity-0")} />
                                    <div>
                                        <p className="text-sm font-medium">{organization.name}</p>
                                        <p className="text-xs text-muted-foreground">{organization.status}</p>
                                    </div>
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
};

export default OrganizationPicker;
