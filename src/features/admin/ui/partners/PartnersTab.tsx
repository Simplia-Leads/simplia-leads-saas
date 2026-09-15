import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Link2, Loader2, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { partnersClient } from "@/features/partners/infrastructure/PartnersClient";
import type { PartnerReferral, PartnerSignup } from "@/features/partners/model/types";
import { PARTNER_REWARD_STATUS_LABELS, partnerRewardStatusVariant } from "@/features/admin/model/statusLabels";
import { PartnerLinkDialog } from "./PartnerLinkDialog";
import { PartnerReferralDialog } from "./PartnerReferralDialog";

const dateFormatter = new Intl.DateTimeFormat("es-EC", { dateStyle: "medium" });
const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

const SIGNUPS_QUERY_KEY = ["admin", "partner-signups"];
const REFERRALS_QUERY_KEY = ["admin", "partner-referrals"];

type SignupLinkFilter = "all" | "linked" | "unlinked";

const NewSignupsPanel = () => {
    const queryClient = useQueryClient();
    const [linking, setLinking] = useState<PartnerSignup | null>(null);
    const [linkFilter, setLinkFilter] = useState<SignupLinkFilter>("all");
    const query = useQuery({ queryKey: SIGNUPS_QUERY_KEY, queryFn: () => partnersClient.adminListPartnerSignups() });
    const allRows = useMemo(() => query.data ?? [], [query.data]);
    const linkedCount = useMemo(() => allRows.filter((row) => row.linked).length, [allRows]);
    const unlinkedCount = allRows.length - linkedCount;
    const rows = useMemo(() => {
        if (linkFilter === "linked") return allRows.filter((row) => row.linked);
        if (linkFilter === "unlinked") return allRows.filter((row) => !row.linked);
        return allRows;
    }, [allRows, linkFilter]);

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando registros...
            </div>
        );
    }

    if (query.error) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar los registros de partners</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
            </Alert>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                    Solicitudes de partner de la landing pública, leídas en vivo — solo las que ya completaron su onboarding (logo, contrato y descripción subidos). Vincula cada una al negocio de SimpliaLeads que refirió, usando la columna "Negocio referido" que el propio partner describió.
                </p>
                <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
                    <RefreshCw className="mr-2 h-4 w-4" /> Actualizar
                </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant={linkFilter === "all" ? "default" : "outline"} onClick={() => setLinkFilter("all")}>
                    Todos ({allRows.length})
                </Button>
                <Button size="sm" variant={linkFilter === "unlinked" ? "default" : "outline"} onClick={() => setLinkFilter("unlinked")}>
                    Sin vincular ({unlinkedCount})
                </Button>
                <Button size="sm" variant={linkFilter === "linked" ? "default" : "outline"} onClick={() => setLinkFilter("linked")}>
                    Vinculados ({linkedCount})
                </Button>
            </div>

            {rows.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground">
                        {allRows.length === 0 ? "No hay registros de partners todavía." : "Ningún registro coincide con este filtro."}
                    </CardContent>
                </Card>
            ) : (
                <Card>
                    <CardContent className="overflow-x-auto pt-6">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Empresa</TableHead>
                                    <TableHead>Contacto</TableHead>
                                    <TableHead>Negocio referido</TableHead>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Acción</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((row) => (
                                    <TableRow key={row.id}>
                                        <TableCell>
                                            <p className="font-medium">{row.company}</p>
                                            <p className="text-xs text-muted-foreground">{row.email} · {row.city} · {row.partnerType}</p>
                                        </TableCell>
                                        <TableCell>{row.contactName}</TableCell>
                                        <TableCell className="max-w-xs">
                                            <p className="whitespace-pre-wrap text-sm">{row.potentialClient || "—"}</p>
                                        </TableCell>
                                        <TableCell>{dateFormatter.format(new Date(row.createdAt))}</TableCell>
                                        <TableCell>
                                            {row.linked ? (
                                                <div className="space-y-1">
                                                    <Badge variant="default">Vinculado</Badge>
                                                    <p className="text-xs text-muted-foreground">a {row.linkedOrganizationName ?? "(negocio)"}</p>
                                                </div>
                                            ) : (
                                                <Badge variant="secondary">Sin vincular</Badge>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button size="sm" variant="outline" disabled={row.linked} onClick={() => setLinking(row)}>
                                                <Link2 className="mr-2 h-4 w-4" /> Vincular
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {linking && (
                <PartnerLinkDialog
                    signup={linking}
                    open={Boolean(linking)}
                    onOpenChange={(open) => { if (!open) setLinking(null); }}
                    onSaved={() => {
                        void queryClient.invalidateQueries({ queryKey: SIGNUPS_QUERY_KEY });
                        void queryClient.invalidateQueries({ queryKey: REFERRALS_QUERY_KEY });
                    }}
                />
            )}
        </div>
    );
};

const LinkedReferralsPanel = () => {
    const queryClient = useQueryClient();
    const [selected, setSelected] = useState<PartnerReferral | null>(null);
    const query = useQuery({ queryKey: REFERRALS_QUERY_KEY, queryFn: () => partnersClient.adminListPartnerReferrals() });
    const rows = useMemo(() => query.data ?? [], [query.data]);

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando referidos...
            </div>
        );
    }

    if (query.error) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar los referidos</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
            </Alert>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                    Negocios ya vinculados a un partner. Cuando un negocio completa su 2º mes pagado, queda "Recompensa por decidir" y llega un aviso interno por correo.
                </p>
                <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
                    <RefreshCw className="mr-2 h-4 w-4" /> Actualizar
                </Button>
            </div>

            {rows.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground">Todavía no hay negocios vinculados a un partner.</CardContent>
                </Card>
            ) : (
                <Card>
                    <CardContent className="overflow-x-auto pt-6">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Negocio</TableHead>
                                    <TableHead>Partner</TableHead>
                                    <TableHead>Datos de cobro</TableHead>
                                    <TableHead>Recompensa</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Acción</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((row) => (
                                    <TableRow key={row.id}>
                                        <TableCell className="font-medium">{row.organizationName ?? "(negocio)"}</TableCell>
                                        <TableCell>
                                            <p>{row.partnerCompany}</p>
                                            <p className="text-xs text-muted-foreground">{row.partnerContactName} · {row.partnerEmail}</p>
                                        </TableCell>
                                        <TableCell className="text-xs text-muted-foreground">
                                            {row.partnerPayoutBank && <p>{row.partnerPayoutBank}</p>}
                                            {row.partnerPayoutAccountNumber && <p>{row.partnerPayoutAccountNumber}</p>}
                                            {!row.partnerPayoutBank && !row.partnerPayoutAccountNumber && !row.partnerPayoutPaymentLink && "—"}
                                        </TableCell>
                                        <TableCell>{row.rewardAmountUsd !== null ? money.format(row.rewardAmountUsd) : "—"}</TableCell>
                                        <TableCell>
                                            <Badge variant={partnerRewardStatusVariant(row.rewardStatus)}>{PARTNER_REWARD_STATUS_LABELS[row.rewardStatus]}</Badge>
                                            {row.pendingApprovalRequestId && (
                                                <p className="mt-1 text-xs text-muted-foreground">
                                                    Pendiente de aprobación
                                                    {row.pendingApprovalRewardStatus
                                                        ? ` → ${PARTNER_REWARD_STATUS_LABELS[row.pendingApprovalRewardStatus]}`
                                                        : ""} (Seguridad → Aprobaciones)
                                                </p>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button size="sm" variant="outline" onClick={() => setSelected(row)}>
                                                Decidir recompensa
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {selected && (
                <PartnerReferralDialog
                    referral={selected}
                    open={Boolean(selected)}
                    onOpenChange={(open) => { if (!open) setSelected(null); }}
                    onSaved={() => void queryClient.invalidateQueries({ queryKey: REFERRALS_QUERY_KEY })}
                />
            )}
        </div>
    );
};

export const PartnersTab = () => {
    return (
        <Tabs defaultValue="signups">
            <TabsList className="mb-5">
                <TabsTrigger value="signups">Nuevos registros</TabsTrigger>
                <TabsTrigger value="linked">Vinculados</TabsTrigger>
            </TabsList>
            <TabsContent value="signups"><NewSignupsPanel /></TabsContent>
            <TabsContent value="linked"><LinkedReferralsPanel /></TabsContent>
        </Tabs>
    );
};

export default PartnersTab;
