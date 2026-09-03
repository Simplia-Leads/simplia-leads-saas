import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, Plus, RefreshCw, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    addSuppressionEntry,
    createContact,
    listContactSources,
    listContacts,
    listSuppressionEntries,
    removeSuppressionEntry,
    updateContact,
    type ContactRow,
} from "@/infrastructure/supabase/MarketingClient";
import { ContactImportDialog } from "./ContactImportDialog";

const STATUS_LABELS: Record<string, string> = { active: "Activo", unsubscribed: "Dado de baja", bounced: "Rebotado", complained: "Marcó como spam" };
const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = { active: "default", unsubscribed: "secondary", bounced: "destructive", complained: "destructive" };
const REASON_LABELS: Record<string, string> = { unsubscribed: "Baja voluntaria", hard_bounce: "Rebote duro", complaint: "Queja/spam", manual: "Manual" };
const PAGE_SIZE = 50;

const CreateContactDialog = ({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) => {
    const { data: sources } = useQuery({ queryKey: ["marketing", "sources"], queryFn: listContactSources });
    const [email, setEmail] = useState("");
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [companyName, setCompanyName] = useState("");
    const [sourceId, setSourceId] = useState("");

    const mutation = useMutation({
        mutationFn: () => createContact({ email: email.trim(), sourceId, firstName: firstName.trim() || undefined, lastName: lastName.trim() || undefined, companyName: companyName.trim() || undefined }),
        onSuccess: () => {
            toast.success("Contacto creado");
            setEmail(""); setFirstName(""); setLastName(""); setCompanyName("");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo crear el contacto."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Nuevo contacto</DialogTitle>
                    <DialogDescription>Queda registrado con consentimiento por importación manual.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <div className="space-y-2">
                        <Label htmlFor="contact-email">Correo</Label>
                        <Input id="contact-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={mutation.isPending} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <Label htmlFor="contact-first">Nombre</Label>
                            <Input id="contact-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} disabled={mutation.isPending} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="contact-last">Apellido</Label>
                            <Input id="contact-last" value={lastName} onChange={(e) => setLastName(e.target.value)} disabled={mutation.isPending} />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="contact-company">Empresa</Label>
                        <Input id="contact-company" value={companyName} onChange={(e) => setCompanyName(e.target.value)} disabled={mutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label>Fuente</Label>
                        <Select value={sourceId} onValueChange={setSourceId} disabled={mutation.isPending}>
                            <SelectTrigger><SelectValue placeholder="Selecciona una fuente" /></SelectTrigger>
                            <SelectContent>
                                {sources?.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button disabled={!email.trim() || !sourceId || mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Crear
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

const ContactsList = () => {
    const queryClient = useQueryClient();
    const queryKey = ["marketing", "contacts"];
    const [searchInput, setSearchInput] = useState("");
    // Retardo de 350ms antes de disparar la búsqueda: sin esto cada tecla
    // pulsada era una petición nueva a la Edge Function.
    const [search, setSearch] = useState("");
    useEffect(() => {
        const timeout = setTimeout(() => setSearch(searchInput), 350);
        return () => clearTimeout(timeout);
    }, [searchInput]);
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [page, setPage] = useState(0);
    useEffect(() => { setPage(0); }, [search, statusFilter]);
    const [createOpen, setCreateOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const offset = page * PAGE_SIZE;
    const query = useQuery({
        queryKey: [...queryKey, search, statusFilter, page],
        queryFn: () => listContacts({ search: search || undefined, status: statusFilter === "all" ? undefined : statusFilter, limit: PAGE_SIZE, offset }),
    });
    const refresh = () => queryClient.invalidateQueries({ queryKey });

    const statusMutation = useMutation({
        mutationFn: ({ contactId, status }: { contactId: string; status: string }) => updateContact(contactId, { status }),
        onSuccess: () => { toast.success("Contacto actualizado"); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar."),
    });

    const contacts: ContactRow[] = query.data?.items ?? [];
    const total = query.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                    <Input placeholder="Buscar por correo, nombre o empresa..." value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="w-64" />
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todos los estados</SelectItem>
                            {Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}><Upload className="mr-2 h-4 w-4" />Importar</Button>
                    <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />Nuevo contacto</Button>
                    <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="h-4 w-4" /></Button>
                </div>
            </div>
            <Card>
                <CardContent className="overflow-x-auto pt-6">
                    {query.isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando...</div>
                    ) : total === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            Todavía no hay contactos{search || statusFilter !== "all" ? " con este filtro" : ""}. Importa un archivo o crea uno a mano para poder armar un segmento y una campaña.
                        </p>
                    ) : (
                        <>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Correo</TableHead>
                                        <TableHead>Nombre</TableHead>
                                        <TableHead>Empresa</TableHead>
                                        <TableHead>Fuente</TableHead>
                                        <TableHead>Etiquetas</TableHead>
                                        <TableHead>Estado</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {contacts.map((contact) => (
                                        <TableRow key={contact.id}>
                                            <TableCell className="font-medium">{contact.email}</TableCell>
                                            <TableCell>{[contact.first_name, contact.last_name].filter(Boolean).join(" ") || "—"}</TableCell>
                                            <TableCell>{contact.company_name || "—"}</TableCell>
                                            <TableCell className="text-sm text-muted-foreground">{contact.mkt_contact_sources?.label ?? "—"}</TableCell>
                                            <TableCell>
                                                {contact.tags.length
                                                    ? <div className="flex flex-wrap gap-1">{contact.tags.map((tag) => <Badge key={tag} variant="outline" className="text-[10px]">{tag}</Badge>)}</div>
                                                    : <span className="text-xs text-muted-foreground">—</span>}
                                            </TableCell>
                                            <TableCell>
                                                <Select value={contact.status} onValueChange={(status) => statusMutation.mutate({ contactId: contact.id, status })} disabled={statusMutation.isPending}>
                                                    <SelectTrigger className="h-7 w-36 text-xs">
                                                        <Badge variant={STATUS_VARIANT[contact.status]} className="text-[10px]">{STATUS_LABELS[contact.status]}</Badge>
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                            <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
                                <span>{total} contacto(s) · página {page + 1} de {totalPages}</span>
                                <div className="flex gap-1">
                                    <Button size="icon" variant="outline" className="h-7 w-7" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}><ChevronLeft className="h-4 w-4" /></Button>
                                    <Button size="icon" variant="outline" className="h-7 w-7" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
                                </div>
                            </div>
                        </>
                    )}
                </CardContent>
            </Card>
            <CreateContactDialog open={createOpen} onOpenChange={setCreateOpen} onSaved={refresh} />
            <ContactImportDialog open={importOpen} onOpenChange={setImportOpen} onImported={refresh} />
        </div>
    );
};

const SuppressionList = () => {
    const queryClient = useQueryClient();
    const queryKey = ["marketing", "suppression"];
    const query = useQuery({ queryKey, queryFn: listSuppressionEntries });
    const [email, setEmail] = useState("");
    const [detail, setDetail] = useState("");
    const refresh = () => queryClient.invalidateQueries({ queryKey });

    const addMutation = useMutation({
        mutationFn: () => addSuppressionEntry(email.trim().toLowerCase(), detail.trim() || undefined),
        onSuccess: () => { toast.success("Correo suprimido"); setEmail(""); setDetail(""); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo suprimir."),
    });
    const removeMutation = useMutation({
        mutationFn: (targetEmail: string) => removeSuppressionEntry(targetEmail),
        onSuccess: () => { toast.success("Quitado de la supresión"); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo quitar."),
    });

    return (
        <div className="space-y-4">
            <Card>
                <CardContent className="flex flex-wrap items-end gap-2 pt-6">
                    <div className="space-y-1">
                        <Label htmlFor="suppress-email">Suprimir un correo manualmente</Label>
                        <Input id="suppress-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-64" />
                    </div>
                    <Input placeholder="Motivo (opcional)" value={detail} onChange={(e) => setDetail(e.target.value)} className="w-64" />
                    <Button disabled={!email.trim() || addMutation.isPending} onClick={() => addMutation.mutate()}>
                        {addMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Suprimir
                    </Button>
                </CardContent>
            </Card>
            <Card>
                <CardContent className="overflow-x-auto pt-6">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Correo</TableHead>
                                <TableHead>Motivo</TableHead>
                                <TableHead>Detalle</TableHead>
                                <TableHead className="text-right">Acción</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {(query.data?.length ?? 0) === 0 && (
                                <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground">No hay correos suprimidos.</TableCell></TableRow>
                            )}
                            {query.data?.map((entry) => (
                                <TableRow key={entry.id}>
                                    <TableCell className="font-medium">{entry.email}</TableCell>
                                    <TableCell><Badge variant="outline" className="text-[10px]">{REASON_LABELS[entry.reason]}</Badge></TableCell>
                                    <TableCell className="text-sm text-muted-foreground">{entry.detail || "—"}</TableCell>
                                    <TableCell className="text-right">
                                        {entry.reason === "manual" && (
                                            <Button size="sm" variant="ghost" disabled={removeMutation.isPending} onClick={() => removeMutation.mutate(entry.email)}>Quitar</Button>
                                        )}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
};

export const ContactsPanel = () => (
    <Tabs defaultValue="contacts">
        <TabsList className="mb-4">
            <TabsTrigger value="contacts">Contactos</TabsTrigger>
            <TabsTrigger value="suppression">Consentimiento / Supresión</TabsTrigger>
        </TabsList>
        <TabsContent value="contacts"><ContactsList /></TabsContent>
        <TabsContent value="suppression"><SuppressionList /></TabsContent>
    </Tabs>
);

export default ContactsPanel;
