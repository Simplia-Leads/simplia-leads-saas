import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { Loader2 } from 'lucide-react';
import SubscriptionSuspended from '@/pages/SubscriptionSuspended';
import PaymentRequired from '@/pages/PaymentRequired';
import TrialPaymentRequired from '@/pages/TrialPaymentRequired';
import type { UserRole } from '@/domain/auth/userRole';
import { isSimpliaPortalRoute } from '@/domain/auth/permissions';
import { ONBOARDING_PATH, isBareOnboardingPath, isOnboardingPath } from '@/shared/navigation/routes';

interface ProtectedRouteProps {
    children: React.ReactNode;
    allowedRoles?: UserRole[];
}

const ProtectedRoute = ({ children, allowedRoles }: ProtectedRouteProps) => {
    const {
        user,
        role,
        loading,
        onboardingCompleted,
        subscriptionStatus,
        paymentGateSatisfied,
        accessState,
        customerOpenAiKeyRequired,
        isAdminViewingAs,
    } = useAuth();
    const location = useLocation();

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-muted/35">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (!user) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    // platform_admin has no organization of its own, so the onboarding and
    // subscription gates below can never resolve for it — Simplia staff go
    // straight to the internal portal, EXCEPT while an active "Ver dashboard"
    // (view-as) session is open: then it's treated as having full customer
    // capability for that one business, on every route (allowedRoles included),
    // so the entire customer app (dashboard, facturación, equipo, ajustes, ayuda)
    // is reachable exactly as that business would see it.
    if (role === 'platform_admin' && !isAdminViewingAs) {
        // Sin vista armada no hay negocio que mirar: cualquier ruta del cliente se pintaría vacía
        // (menú de 3 módulos y lecturas sin filas). Solo se queda donde Simplia tiene sitio propio:
        // el portal y las rutas que lo declaran (`/administracion/contactos`, la configuración
        // inicial). Antes se quedaba en toda ruta distinta de «/», y volver de PayPhone o pulsar
        // Atrás tras salir de la vista lo dejaba ahí (2026-12-21).
        if (allowedRoles?.includes('platform_admin')) return <>{children}</>;
        if (isSimpliaPortalRoute(location.pathname)) return <>{children}</>;
        return <Navigate to="/admin" replace />;
    }

    if (allowedRoles && (!role || !allowedRoles.includes(role)) && !(role === 'platform_admin' && isAdminViewingAs)) {
        return <Navigate to={role === 'platform_admin' ? '/admin' : '/'} replace />;
    }

    if (role === 'platform_admin') {
        return <>{children}</>;
    }

    const isHelpRoute = location.pathname.startsWith('/ayuda');
    const isSettingsRoot = location.pathname === '/ajustes' || location.pathname === '/ajustes/';
    const isBillingRoute = location.pathname.startsWith('/ajustes/facturacion')
        || location.pathname.startsWith('/facturacion');
    const isTeamRoute = location.pathname.startsWith('/ajustes/equipo')
        || location.pathname.startsWith('/team');
    const isActivationPlanRoute = location.pathname.startsWith('/ajustes/elegir-plan')
        || location.pathname.startsWith('/activar-plan');
    // Aceptan también la ruta antigua para que un enlace viejo no rebote antes
    // de que `LegacyOnboardingRedirect` lo traduzca.
    const isOnboardingRoute = isOnboardingPath(location.pathname);
    const isBareOnboardingRoute = isBareOnboardingPath(location.pathname);

    if (customerOpenAiKeyRequired) {
        const isOwnKeyStep = isOnboardingRoute && new URLSearchParams(location.search).get('paso') === 'activate.openai';
        if (isHelpRoute || isOwnKeyStep) return <>{children}</>;
        return <Navigate to={`${ONBOARDING_PATH}?paso=activate.openai`} replace />;
    }

    // Ayuda siempre permanece disponible. Facturación también queda abierta
    // para clientes suspendidos/cancelados, de modo que puedan regularizarse.
    if (subscriptionStatus === 'suspended' || subscriptionStatus === 'canceled') {
        if (isHelpRoute || isBillingRoute || isSettingsRoot) return <>{children}</>;
        return <SubscriptionSuspended status={subscriptionStatus} />;
    }

    if (accessState) {
        if (accessState.status === 'payment_due' || accessState.status === 'payment_review') {
            if (isHelpRoute || isActivationPlanRoute || isSettingsRoot) return <>{children}</>;
            return <TrialPaymentRequired accessState={accessState} />;
        }

        if (accessState.status === 'onboarding' || accessState.status === 'activation_pending') {
            if (isHelpRoute || isOnboardingRoute) return <>{children}</>;
            return <Navigate to={ONBOARDING_PATH} replace />;
        }

        if (accessState.status === 'trial_active') {
            if (isBillingRoute || isTeamRoute) {
                return <Navigate to="/" replace />;
            }
            if (onboardingCompleted && isBareOnboardingRoute) {
                return <Navigate to="/" replace />;
            }
            return <>{children}</>;
        }

        if (
            (accessState.status === 'active' || accessState.status === 'past_due') &&
            isActivationPlanRoute
        ) {
            return <Navigate to="/" replace />;
        }
    } else if (!paymentGateSatisfied) {
        // Fallback compatible con altas anteriores a la migración.
        return <PaymentRequired />;
    }

    if (!onboardingCompleted && !isOnboardingRoute) {
        return <Navigate to={ONBOARDING_PATH} replace />;
    }

    if (onboardingCompleted && isBareOnboardingRoute) {
        return <Navigate to="/" replace />;
    }

    return <>{children}</>;
};

export default ProtectedRoute;
