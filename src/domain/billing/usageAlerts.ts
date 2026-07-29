/**
 * Alertas de consumo de SQLs calificados y mensajes de WhatsApp (Video 18 /
 * SL-PMO-009 C05). El backend no manda correo en 70% — solo lo muestra en la
 * app; el correo solo va en 90% y 100% (ver enqueue_usage_alerts en
 * supabase/migrations/20260729170000_usage_alerts.sql), para no generar la
 * fatiga de notificaciones que un aviso en los tres umbrales produciría.
 * Este módulo cubre el lado in-app: los tres umbrales, siempre visibles.
 */

export type UsageAlertLevel = 'ok' | 'warning' | 'critical' | 'over';

export interface UsageStatus {
    included: number;
    used: number;
    available: number;
    extra: number;
    /** Porcentaje consumido, sin techo (150 = 150% del cupo). */
    percentage: number;
    level: UsageAlertLevel;
}

/** included <= 0 se trata como "sin cupo definido": nunca dispara alerta, cualquier uso es simplemente "disponible". */
export const usageAlertLevel = (used: number, included: number): UsageAlertLevel => {
    if (included <= 0) return 'ok';
    const percentage = (used / included) * 100;
    if (percentage >= 100) return 'over';
    if (percentage >= 90) return 'critical';
    if (percentage >= 70) return 'warning';
    return 'ok';
};

export const resourceUsageStatus = (used: number, included: number): UsageStatus => {
    const safeUsed = Math.max(0, used);
    const safeIncluded = Math.max(0, included);
    return {
        included: safeIncluded,
        used: safeUsed,
        available: Math.max(0, safeIncluded - safeUsed),
        extra: Math.max(0, safeUsed - safeIncluded),
        percentage: safeIncluded > 0 ? Math.round((safeUsed / safeIncluded) * 1000) / 10 : 0,
        level: usageAlertLevel(safeUsed, safeIncluded),
    };
};

export const USAGE_ALERT_LABELS: Record<UsageAlertLevel, string> = {
    ok: 'Dentro del cupo',
    warning: 'Acercándote al cupo',
    critical: 'Cerca de generar excedentes',
    over: 'Ya generaste excedentes',
};
