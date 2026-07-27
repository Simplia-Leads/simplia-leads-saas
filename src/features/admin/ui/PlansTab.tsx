import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2, Plus, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listAllPlans } from "@/infrastructure/supabase/AdminPortalClient";
import type { AdminPlanRow } from "@/features/admin/model/types";
import { PlanEditDialog } from "./PlanEditDialog";
import { DiscountsPanel } from "./DiscountsPanel";
import { NotificationSettingsPanel } from "./NotificationSettingsPanel";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

type PlanDialogState = { mode: "create" } | { mode: "edit"; plan: AdminPlanRow };

const PlansPanel = () => {
    const queryClient = useQueryClient();
    const queryKey = ["admin", "all-plans"];
    const query = useQuery({ queryKey, queryFn: listAllPlans });
    const [dialogState, setDialogState] = useState<PlanDialogState | null>(null);

    const rows: AdminPlanRow[] = useMemo(() => query.data ?? [], [query.data]);

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando planes...
            </div>
        );
    }

    if (query.error) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar los planes</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
            </Alert>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                    Catálogo completo de planes de suscripción, incluidos los inactivos. Los cambios de precio/cupos
                    no afectan facturación retroactiva de negocios ya suscritos.
                </p>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
                        <RefreshCw className="mr-2 h-4 w-4" />
                        Actualizar
                    </Button>
                    <Button size="sm" onClick={() => setDialogState({ mode: "create" })}>
                        <Plus className="mr-2 h-4 w-4" />
                        Nuevo plan
                    </Button>
                </div>
            </div>

            {rows.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground">
                        Todavía no hay planes en el catálogo.
                    </CardContent>
                </Card>
            ) : (
                <Card>
                    <CardContent className="pt-6 overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Nombre</TableHead>
                                    <TableHead>Precio mensual</TableHead>
                                    <TableHead>SQLs incluidos</TableHead>
                                    <TableHead>Precio extra SQL</TableHead>
                                    <TableHead>WhatsApp incluidos</TableHead>
                                    <TableHead>Precio extra WhatsApp</TableHead>
                                    <TableHead>Descuento anual %</TableHead>
                                    <TableHead>Destacado</TableHead>
                                    <TableHead>Activo</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((row) => (
                                    <TableRow key={row.id}>
                                        <TableCell className="font-medium">{row.name}</TableCell>
                                        <TableCell>{money.format(row.monthlyPriceUsd)}</TableCell>
                                        <TableCell>{row.includedQualifiedLeads}</TableCell>
                                        <TableCell>{money.format(row.extraLeadPriceUsd)}</TableCell>
                                        <TableCell>{row.includedWhatsappMessages.toLocaleString("es-EC")}</TableCell>
                                        <TableCell>{money.format(row.extraWhatsappMessagePriceUsd)}</TableCell>
                                        <TableCell>{row.annualDiscountPercent}%</TableCell>
                                        <TableCell>
                                            <Badge variant={row.isPopular ? "default" : "outline"}>
                                                {row.isPopular ? "Sí" : "No"}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant={row.isActive ? "default" : "secondary"}>
                                                {row.isActive ? "Sí" : "No"}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => setDialogState({ mode: "edit", plan: row })}
                                            >
                                                Editar
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {dialogState && (
                <PlanEditDialog
                    key={dialogState.mode === "edit" ? dialogState.plan.id : "create"}
                    plan={dialogState.mode === "edit" ? dialogState.plan : null}
                    open
                    onOpenChange={(open) => { if (!open) setDialogState(null); }}
                    onSaved={() => {
                        setDialogState(null);
                        void queryClient.invalidateQueries({ queryKey });
                    }}
                />
            )}
        </div>
    );
};

export const PlansTab = () => (
    <Tabs defaultValue="plans">
        <TabsList className="mb-4">
            <TabsTrigger value="plans">Planes</TabsTrigger>
            <TabsTrigger value="discounts">Descuentos</TabsTrigger>
            <TabsTrigger value="notifications">Notificaciones</TabsTrigger>
        </TabsList>
        <TabsContent value="plans">
            <PlansPanel />
        </TabsContent>
        <TabsContent value="discounts">
            <DiscountsPanel />
        </TabsContent>
        <TabsContent value="notifications">
            <NotificationSettingsPanel />
        </TabsContent>
    </Tabs>
);

export default PlansTab;
