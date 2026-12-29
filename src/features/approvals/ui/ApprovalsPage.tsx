import { useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/useAuth';
import { approvalCategoryLabel } from '@/domain/lead/leadWorkflowRules';
import { APPROVALS_INTRO, approvalCategoryDescription } from '@/domain/lead/inboxDescriptions';
import { useApprovalCounts } from '@/hooks/useApprovals';
import { useActingForMember } from '@/hooks/useActingForMember';
import {
    APPROVAL_STATUS_FILTERS,
    APPROVAL_TABS,
    APPROVALS_STATUS_PARAM,
    APPROVALS_TAB_PARAM,
    approvalStatusParam,
    parseApprovalStatusFilter,
    parseApprovalTab,
    type ApprovalStatusFilter,
} from '../model/approvalsModel';
import { ApprovalsList } from './ApprovalsList';
import { AvailabilityApprovalsPanel } from './AvailabilityApprovalsPanel';

/**
 * Módulo «Aprobaciones» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): lo que los asesores piden y un administrador
 * decide. Una pestaña por categoría, con su contador de pendientes. La pestaña y el filtro viven en la URL
 * (`/aprobaciones?tab=cola&estado=todas`) para que el enlace se pueda compartir.
 */
export const ApprovalsPage = () => {
    const { isAdminViewingAs } = useAuth();
    const actingFor = useActingForMember();
    const [searchParams, setSearchParams] = useSearchParams();
    const tab = parseApprovalTab(searchParams.get(APPROVALS_TAB_PARAM));
    const status = parseApprovalStatusFilter(searchParams.get(APPROVALS_STATUS_PARAM));
    const { counts } = useApprovalCounts(true);

    const updateParams = (next: { tab?: string; status?: ApprovalStatusFilter }) => {
        const params = new URLSearchParams(searchParams);
        if (next.tab !== undefined) params.set(APPROVALS_TAB_PARAM, next.tab);
        if (next.status !== undefined) {
            const value = approvalStatusParam(next.status);
            if (value) params.set(APPROVALS_STATUS_PARAM, value);
            else params.delete(APPROVALS_STATUS_PARAM);
        }
        setSearchParams(params, { replace: true });
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                    <h2 className="flex items-center gap-2 text-xl font-bold text-[#071D4F]">
                        <ShieldCheck className="h-5 w-5" /> Aprobaciones
                    </h2>
                    <p className="max-w-2xl text-sm text-muted-foreground">{APPROVALS_INTRO}</p>
                </div>
                <label className="flex items-center gap-2 text-sm">
                    <span className="font-medium">Mostrar</span>
                    <Select value={status} onValueChange={(value) => updateParams({ status: parseApprovalStatusFilter(value) })}>
                        <SelectTrigger className="h-9 w-40 bg-background" aria-label="Estado de las solicitudes">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {APPROVAL_STATUS_FILTERS.map((filter) => (
                                <SelectItem key={filter.value} value={filter.value}>{filter.label}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </label>
            </div>

            {isAdminViewingAs ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    {/* Simplia decide a nombre del administrador elegido en la banda (TXT del dueño, 2026-12-27). */}
                    Estás viendo esto como Simplia. Lo que decidas queda a nombre de{' '}
                    <strong>{actingFor?.name ?? 'el administrador que elijas arriba'}</strong>; la auditoría guarda que fuiste tú.
                    Lo que se aprueba sigue contando para quien lo pidió.
                </p>
            ) : null}

            <Tabs value={tab} onValueChange={(value) => updateParams({ tab: value })} className="space-y-4">
                <TabsList className="h-auto w-full flex-wrap justify-start gap-1 lg:w-auto">
                    {APPROVAL_TABS.map((category) => {
                        const pending = counts?.byCategory?.[category] ?? 0;
                        return (
                            <TabsTrigger key={category} value={category} className="gap-2">
                                {approvalCategoryLabel(category)}
                                {pending > 0 ? (
                                    <Badge variant="secondary" className="h-5 min-w-5 justify-center rounded-full px-1.5 text-[11px]" aria-label={`${pending} pendientes`}>
                                        {pending}
                                    </Badge>
                                ) : null}
                            </TabsTrigger>
                        );
                    })}
                </TabsList>
                {/* Qué llega a esta pestaña (decisión del dueño, 2026-12-22). */}
                <p className="rounded-lg border border-[#DFDDED] bg-white px-3 py-2 text-sm text-muted-foreground">
                    <span className="font-medium text-[#071D4F]">Qué llega aquí: </span>
                    {approvalCategoryDescription(tab)}
                </p>
                {/* La lista se monta con `key`: al cambiar de pestaña o de filtro vuelve a la página 1. */}
                {tab === 'disponibilidad'
                    ? <AvailabilityApprovalsPanel key={`${tab}:${status}`} status={status} />
                    : <ApprovalsList key={`${tab}:${status}`} category={tab} status={status} />}
            </Tabs>
        </div>
    );
};

export default ApprovalsPage;
