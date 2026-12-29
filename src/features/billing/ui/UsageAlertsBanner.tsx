import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { canManageOrganization } from '@/domain/auth/permissions';
import { resourceUsageStatus, type UsageAlertLevel } from '@/domain/billing/usageAlerts';
import { paymentsOnboardingClient } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';

const TONE_CLASSES: Record<Exclude<UsageAlertLevel, 'ok'>, string> = {
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    critical: 'border-amber-300 bg-amber-100 text-amber-950',
    over: 'border-red-200 bg-red-50 text-red-900',
};

const worstLevel = (levels: UsageAlertLevel[]): Exclude<UsageAlertLevel, 'ok'> | null => {
    if (levels.includes('over')) return 'over';
    if (levels.includes('critical')) return 'critical';
    if (levels.includes('warning')) return 'warning';
    return null;
};

/**
 * Aviso ligero de consumo (SQLs / WhatsApp) visible en todo el shell del
 * cliente — el detalle completo con barras y desglose vive en Facturación.
 * Se auto-gatea a company_owner/company_admin (solo ellos ven Facturación) y
 * comparte la query key con FacturacionPage para no duplicar la llamada.
 */
export const UsageAlertsBanner = () => {
    const { role } = useAuth();
    const canManage = canManageOrganization(role);
    const query = useQuery({
        queryKey: ['my-billing-periods'],
        queryFn: () => paymentsOnboardingClient.listMyBillingPeriods(),
        enabled: canManage,
        staleTime: 60_000,
    });

    if (!canManage) return null;
    const estimate = query.data?.currentEstimate;
    if (!estimate) return null;

    const leads = resourceUsageStatus(estimate.qualified_leads_count, estimate.included_qualified_leads);
    const whatsapp = resourceUsageStatus(estimate.whatsapp_messages_count, estimate.included_whatsapp_messages);
    const level = worstLevel([leads.level, whatsapp.level]);
    if (!level) return null;

    const parts = [
        leads.level !== 'ok' ? `SQLs: ${leads.used}/${leads.included} (${leads.percentage}%)` : null,
        whatsapp.level !== 'ok' ? `WhatsApp: ${whatsapp.used}/${whatsapp.included} (${whatsapp.percentage}%)` : null,
    ].filter(Boolean).join(' · ');

    return (
        <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2 text-sm sm:px-6 ${TONE_CLASSES[level]}`} role="status">
            <span className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {level === 'over'
                    ? `Ya superaste el cupo incluido de tu plan — ${parts}`
                    : `Te estás acercando al cupo incluido de tu plan — ${parts}`}
            </span>
            <Link to="/ajustes/facturacion?modulo=plan" className="whitespace-nowrap text-sm font-semibold underline underline-offset-2">
                Ver consumo
            </Link>
        </div>
    );
};

export default UsageAlertsBanner;
