import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import ProtectedRoute from "@/components/ProtectedRoute";
import { DashboardDataProvider } from "@/context/DashboardDataContext";
import LegacyOnboardingRedirect from "@/app/LegacyOnboardingRedirect";
import { LEGACY_ONBOARDING_PATH, ONBOARDING_PATH } from "@/app/routes";

const Login = lazy(() => import("@/pages/Login"));
const Register = lazy(() => import("@/pages/Register"));
const CheckoutPage = lazy(() => import("@/pages/CheckoutPage"));
const ActivatePlanPage = lazy(() => import("@/pages/CheckoutPage")
    .then((module) => ({ default: module.ActivatePlanPage })));
const CheckoutLookupPage = lazy(() => import("@/pages/CheckoutLookupPage"));
const CheckoutStatusPage = lazy(() => import("@/pages/CheckoutStatusPage"));
const TermsPage = lazy(() => import("@/pages/TermsPage"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const Team = lazy(() => import("@/pages/Team"));
const FacturacionPage = lazy(() => import("@/pages/FacturacionPage"));
const HelpCenterPage = lazy(() => import("@/features/help-center/ui/HelpCenterPage"));
const SettingsPage = lazy(() => import("@/features/settings/ui/SettingsPage"));
const IntegrationsPage = lazy(() => import("@/features/integrations/ui/IntegrationsPage"));
const CampaignsPage = lazy(() => import("@/features/campaigns/ui/CampaignsPage"));
const DashboardLayout = lazy(() => import("@/components/DashboardLayout"));
const CustomerAppShell = lazy(() => import("@/components/CustomerAppShell"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const OnboardingBreRoute = lazy(() => import("@/features/onboarding-bre/ui/OnboardingBreRoute")
    .then((module) => ({ default: module.OnboardingBreRoute })));
const AdminPortalPage = lazy(() => import("@/features/admin/ui/AdminPortalPage"));
const AdminOrgDashboardView = lazy(() => import("@/features/admin/ui/AdminOrgDashboardView"));

const RouteFallback = () => (
    <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Cargando...
    </div>
);

export const AppRouter = () => (
    <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/checkout/status" element={<CheckoutLookupPage />} />
                <Route path="/checkout/status/:token" element={<CheckoutStatusPage />} />
                <Route path="/terminos" element={<TermsPage />} />
                <Route
                    path="/activar-plan"
                    element={
                        <ProtectedRoute allowedRoles={['company_owner', 'company_admin']}>
                            <ActivatePlanPage />
                        </ProtectedRoute>
                    }
                />
                <Route path="/register" element={<Register />} />
                <Route path="/register/:token" element={<Register />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route
                    path="/team"
                    element={
                        <ProtectedRoute allowedRoles={['company_owner', 'company_admin']}>
                            <CustomerAppShell><Team /></CustomerAppShell>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/facturacion"
                    element={
                        <ProtectedRoute allowedRoles={['company_owner', 'company_admin']}>
                            <CustomerAppShell><FacturacionPage /></CustomerAppShell>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/ayuda"
                    element={
                        <ProtectedRoute>
                            <CustomerAppShell><HelpCenterPage /></CustomerAppShell>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/ajustes"
                    element={
                        <ProtectedRoute>
                            <CustomerAppShell><SettingsPage /></CustomerAppShell>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/integraciones"
                    element={
                        <ProtectedRoute allowedRoles={['company_owner', 'company_admin']}>
                            <CustomerAppShell><IntegrationsPage /></CustomerAppShell>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/campanas"
                    element={
                        <ProtectedRoute allowedRoles={['company_owner', 'company_admin']}>
                            <CustomerAppShell><CampaignsPage /></CustomerAppShell>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/admin"
                    element={
                        <ProtectedRoute>
                            <AdminPortalPage />
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/admin/organizations/:organizationId/dashboard"
                    element={
                        <ProtectedRoute>
                            <AdminOrgDashboardView />
                        </ProtectedRoute>
                    }
                />
                <Route
                    path={ONBOARDING_PATH}
                    element={
                        <ProtectedRoute allowedRoles={['platform_admin', 'company_owner', 'company_admin', 'project_admin']}>
                            <OnboardingBreRoute />
                        </ProtectedRoute>
                    }
                />
                <Route
                    path={`${ONBOARDING_PATH}/:projectId`}
                    element={
                        <ProtectedRoute allowedRoles={['platform_admin', 'company_owner', 'company_admin', 'project_admin']}>
                            <OnboardingBreRoute />
                        </ProtectedRoute>
                    }
                />
                {/* Enlaces antiguos (correos ya enviados, marcadores). No se eliminan. */}
                <Route path={LEGACY_ONBOARDING_PATH} element={<LegacyOnboardingRedirect />} />
                <Route path={`${LEGACY_ONBOARDING_PATH}/:projectId`} element={<LegacyOnboardingRedirect />} />
                <Route
                    path="/"
                    element={
                        <ProtectedRoute>
                            <CustomerAppShell>
                                <DashboardDataProvider>
                                    <DashboardLayout />
                                </DashboardDataProvider>
                            </CustomerAppShell>
                        </ProtectedRoute>
                    }
                />
                <Route path="*" element={<NotFound />} />
            </Routes>
        </Suspense>
    </BrowserRouter>
);
