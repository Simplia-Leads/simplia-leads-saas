import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { Loader2 } from 'lucide-react';
import SubscriptionSuspended from '@/pages/SubscriptionSuspended';
import PaymentRequired from '@/pages/PaymentRequired';
import type { UserRole } from '@/context/authContextValue';

interface ProtectedRouteProps {
    children: React.ReactNode;
    allowedRoles?: UserRole[];
}

const ProtectedRoute = ({ children, allowedRoles }: ProtectedRouteProps) => {
    const { user, role, loading, onboardingCompleted, subscriptionStatus, paymentGateSatisfied } = useAuth();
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

    // suspended/canceled subscriptions lose dashboard access entirely;
    // past_due keeps working (collection is handled manually by Simplia).
    if (subscriptionStatus === 'suspended' || subscriptionStatus === 'canceled') {
        return <SubscriptionSuspended status={subscriptionStatus} />;
    }

    if (!paymentGateSatisfied) {
        return <PaymentRequired />;
    }

    const isOnboardingRoute = location.pathname.startsWith('/onboarding-bre');
    // Only the bare landing page (no projectId) is treated as "entering
    // onboarding" for already-onboarded users; a direct link to a specific
    // project (e.g. to reconnect Chatwoot/webhooks after onboarding) must
    // stay reachable even once onboardingCompleted is true.
    const isBareOnboardingRoute = location.pathname === '/onboarding-bre';

    if (!onboardingCompleted && !isOnboardingRoute) {
        return <Navigate to="/onboarding-bre" replace />;
    }

    if (onboardingCompleted && isBareOnboardingRoute) {
        return <Navigate to="/" replace />;
    }

    return <>{children}</>;
};

export default ProtectedRoute;
