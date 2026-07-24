import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { Loader2 } from 'lucide-react';
import SubscriptionSuspended from '@/pages/SubscriptionSuspended';
import PaymentRequired from '@/pages/PaymentRequired';
import TrialPaymentRequired from '@/pages/TrialPaymentRequired';
import type { UserRole } from '@/context/authContextValue';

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
    } = useAuth();
    const location = useLocation();

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (!user) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    if (allowedRoles && (!role || !allowedRoles.includes(role))) {
        return <Navigate to={role === 'platform_admin' ? '/admin' : '/'} replace />;
    }

    // platform_admin has no organization of its own, so the onboarding and
    // subscription gates below can never resolve for it — Simplia staff go
    // straight to the internal portal when landing on the dashboard root.
    if (role === 'platform_admin') {
        if (location.pathname === '/') {
            return <Navigate to="/admin" replace />;
        }
        return <>{children}</>;
    }

    const isHelpRoute = location.pathname.startsWith('/ayuda');
    const isBillingRoute = location.pathname.startsWith('/facturacion');
    const isActivationPlanRoute = location.pathname.startsWith('/activar-plan');
    const isOnboardingRoute = location.pathname.startsWith('/onboarding-bre');
    const isBareOnboardingRoute = location.pathname === '/onboarding-bre';

    // Ayuda siempre permanece disponible. Facturación también queda abierta
    // para clientes suspendidos/cancelados, de modo que puedan regularizarse.
    if (subscriptionStatus === 'suspended' || subscriptionStatus === 'canceled') {
        if (isHelpRoute || isBillingRoute) return <>{children}</>;
        return <SubscriptionSuspended status={subscriptionStatus} />;
    }

    if (accessState) {
        if (accessState.status === 'payment_due' || accessState.status === 'payment_review') {
            if (isHelpRoute || isActivationPlanRoute) return <>{children}</>;
            return <TrialPaymentRequired accessState={accessState} />;
        }

        if (accessState.status === 'onboarding' || accessState.status === 'activation_pending') {
            if (isHelpRoute || isOnboardingRoute) return <>{children}</>;
            return <Navigate to="/onboarding-bre" replace />;
        }

        if (accessState.status === 'trial_active') {
            if (isBillingRoute || location.pathname.startsWith('/team')) {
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
        return <Navigate to="/onboarding-bre" replace />;
    }

    if (onboardingCompleted && isBareOnboardingRoute) {
        return <Navigate to="/" replace />;
    }

    return <>{children}</>;
};

export default ProtectedRoute;
