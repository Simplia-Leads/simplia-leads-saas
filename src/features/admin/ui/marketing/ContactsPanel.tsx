import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, RefreshCw, Upload } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import {
    addSuppressionEntry,
    bulkImportContacts,
    createContact,
    listContactSources,
    listContacts,
    listSuppressionEntries,
    removeSuppressionEntry,
    updateContact,
    type ContactRow,
} from "@/infrastructure/supabase/MarketingClient";

const STATUS_LABELS: Record<string, string> = { active: "Activo", unsubscribed: "Dado de baja", bounced: "Rebotado", complained: "Marcó como spam" };
const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = { active: "default", unsubscribed: "secondary", bounced: "destructive", complained: "destructive" };
const REASON_LABELS: Record<string, string> = { unsubscribed: "Baja voluntaria", hard_bounce: "Rebote duro", complaint: "Queja/spam", manual: "Manual" };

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

const BulkImportDialog = ({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) => {
    const { data: sources } = useQuery({ queryKey: ["marketing", "sources"], queryFn: listContactSources });
    const [sourceId, setSourceId] = useState("");
    const [csvText, setCsvText] = useState("");

    const parsedContacts = useMemo(() => {
        return csvText.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
            const [email, firstName, lastName, companyName] = line.split(",").map((p) => p.trim());
            return { email, firstName, lastName, companyName };
        });
    }, [csvText]);

    const mutation = useMutation({
        mutationFn: () => bulkImportContacts(sourceId, parsedContacts),
        onSuccess: (result) => {
            toast.success(`Importados ${result.imported}, omitidos ${result.skipped}.`);
            setCsvText("");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo importar."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Importar contactos</DialogTitle>
                    <DialogDescription>Una línea por contacto: correo,nombre,apellido,empresa (los tres últimos son opcionales).</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <div className="space-y-2">
                        <Label>Fuente</Label>
                        <Select value={sourceId} onValueChange={setSourceId} disabled={mutation.isPending}>
                            <SelectTrigger><SelectValue placeholder="Selecciona una fuente" /></SelectTrigger>
                            <SelectContent>
                                {sources?.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="bulk-csv">Contactos ({parsedContacts.length})</Label>
                        <Textarea id="bulk-csv" rows={8} value={csvText} onChange={(e) => setCsvText(e.target.value)} placeholder={"ana@empresa.com,Ana,Pérez,Empresa SA\nluis@otra.com,Luis"} disabled={mutation.isPending} />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button disabled={!sourceId || !parsedContacts.length || mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                        Importar {parsedContacts.length}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

const ContactsList = () => {
    const queryClient = useQueryClient();
    const queryKey = ["marketing", "contacts"];
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [createOpen, setCreateOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const query = useQuery({
        queryKey: [...queryKey, search, statusFilter],
        queryFn: () => listContacts({ search: search || undefined, status: statusFilter === "all" ? undefined : statusFilter, limit: 100 }),
    });
    const refresh = () => queryClient.invalidateQueries({ queryKey });

    const statusMutation = useMutation({
        mutationFn: ({ contactId, status }: { contactId: string; status: string }) => updateContact(contactId, { status }),
        onSuccess: () => { toast.success("Contacto actualizado"); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar."),
    });

    const contacts: ContactRow[] = query.data?.items ?? [];

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                    <Input placeholder="Buscar por correo, nombre o empresa..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-64" />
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
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Correo</TableHead>
                                    <TableHead>Nombre</TableHead>
                                    <TableHead>Empresa</TableHead>
                                    <TableHead>Fuente</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Total: {query.data?.total ?? 0}</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {contacts.length === 0 && (
                                    <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">No hay contactos.</TableCell></TableRow>
                                )}
                                {contacts.map((contact) => (
                                    <TableRow key={contact.id}>
                                        <TableCell className="font-medium">{contact.email}</TableCell>
                                        <TableCell>{[contact.first_name, contact.last_name].filter(Boolean).join(" ") || "—"}</TableCell>
                                        <TableCell>{contact.company_name || "—"}</TableCell>
                                        <TableCell className="text-sm text-muted-foreground">{contact.mkt_contact_sources?.label ?? "—"}</TableCell>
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
                                        <TableCell />
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
            <CreateContactDialog open={createOpen} onOpenChange={setCreateOpen} onSaved={refresh} />
            <BulkImportDialog open={importOpen} onOpenChange={setImportOpen} onSaved={refresh} />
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
