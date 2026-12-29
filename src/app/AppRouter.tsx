import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import ProtectedRoute from "@/components/ProtectedRoute";
import { DashboardDataProvider } from "@/context/DashboardDataContext";
import LegacyOnboardingRedirect from "@/app/LegacyOnboardingRedirect";
import PreservingRedirect from "@/app/PreservingRedirect";
import AppUpdateWatcher from "@/app/AppUpdateWatcher";
import { LEGACY_ONBOARDING_PATH, ONBOARDING_PATH } from "@/shared/navigation/routes";
import { loadCustomerAppShell, loadDashboardLayout } from "@/app/lazyRoutes";
import { BrandMonogram } from "@/shared/ui/brand";

const Login = lazy(() => import("@/pages/Login"));
const Register = lazy(() => import("@/pages/Register"));
const CheckoutPage = lazy(() => import("@/pages/CheckoutPage"));
const ActivatePlanPage = lazy(() => import("@/pages/CheckoutPage")
    .then((module) => ({ default: module.ActivatePlanPage })));
const CheckoutLookupPage = lazy(() => import("@/pages/CheckoutLookupPage"));
const CheckoutStatusPage = lazy(() => import("@/pages/CheckoutStatusPage"));
const TermsPage = lazy(() => import("@/pages/TermsPage"));
// Pública: la abre el enlace de baja de las Campañas por correo (docs/campaigns/CAMPANAS_POR_CORREO.md §7).
const UnsubscribePage = lazy(() => import("@/pages/UnsubscribePage"));
// Pública: la abre el enlace que llega al correo nuevo cuando un administrador lo cambia en Equipo
// (docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md §1 ter).
const ConfirmEmailChangePage = lazy(() => import("@/pages/ConfirmEmailChangePage"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const Team = lazy(() => import("@/pages/Team"));
const FacturacionPage = lazy(() => import("@/pages/FacturacionPage"));
const ApprovalsPage = lazy(() => import("@/features/approvals/ui/ApprovalsPage"));
const HelpCenterPage = lazy(() => import("@/features/help-center/ui/HelpCenterPage"));
const SettingsPage = lazy(() => import("@/features/settings/ui/SettingsPage"));
const SettingsIndexRedirect = lazy(() => import("@/features/settings/ui/SettingsPage")
    .then((module) => ({ default: module.SettingsIndexRedirect })));
const AccountSection = lazy(() => import("@/features/settings/ui/sections/AccountSection")
    .then((module) => ({ default: module.AccountSection })));
const NotificationsSection = lazy(() => import("@/features/settings/ui/sections/NotificationsSection")
    .then((module) => ({ default: module.NotificationsSection })));
const ActivityLogSection = lazy(() => import("@/features/settings/ui/sections/ActivityLogSection")
    .then((module) => ({ default: module.ActivityLogSection })));
const SalesAssistantPage = lazy(() => import("@/features/sales-assistant/ui/SalesAssistantPage")
    .then((module) => ({ default: module.SalesAssistantPage })));
const IntegrationsPage = lazy(() => import("@/features/integrations/ui/IntegrationsPage"));
const CampaignsPage = lazy(() => import("@/features/campaigns/ui/CampaignsPage"));
// Los mismos cargadores que precarga «Entrar como administrador» (`preloadCustomerApp`).
const DashboardLayout = lazy(loadDashboardLayout);
const CustomerAppShell = lazy(loadCustomerAppShell);
const NotFound = lazy(() => import("@/pages/NotFound"));
const OnboardingBreRoute = lazy(() => import("@/features/onboarding-bre/ui/OnboardingBreRoute")
    .then((module) => ({ default: module.OnboardingBreRoute })));
const AdminPortalPage = lazy(() => import("@/features/admin/ui/AdminPortalPage"));
const AdminOrgDashboardView = lazy(() => import("@/features/admin/ui/AdminOrgDashboardView"));
const AdminContactPurgePage = lazy(() => import("@/features/admin/ui/AdminContactPurgePage"));

const RouteFallback = () => (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background text-sm text-muted-foreground" role="status" aria-live="polite">
        <BrandMonogram className="animate-pulse" />
        <span>Cargando...</span>
    </div>
);

export const AppRouter = () => (
    <BrowserRouter>
        <AppUpdateWatcher />
        <Suspense fallback={<RouteFallback />}>
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/checkout/status" element={<CheckoutLookupPage />} />
                <Route path="/checkout/status/:token" element={<CheckoutStatusPage />} />
                <Route path="/terminos" element={<TermsPage />} />
                <Route path="/baja" element={<UnsubscribePage />} />
                <Route path="/confirmar-correo" element={<ConfirmEmailChangePage />} />
                <Route path="/activar-plan" element={<PreservingRedirect to="/ajustes/elegir-plan" />} />
                <Route path="/register" element={<Register />} />
                <Route path="/register/:token" element={<Register />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/team" element={<PreservingRedirect to="/ajustes/equipo" />} />
                <Route path="/facturacion" element={<PreservingRedirect to="/ajustes/facturacion" />} />
                <Route
                    path="/aprobaciones"
                    element={
                        <ProtectedRoute allowedRoles={['company_owner', 'company_admin', 'project_admin']}>
                            <CustomerAppShell><ApprovalsPage /></CustomerAppShell>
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
                >
                    <Route index element={<SettingsIndexRedirect />} />
                    <Route path="cuenta" element={<AccountSection />} />
                    <Route path="actividad" element={<ActivityLogSection />} />
                    <Route path="notificaciones" element={<NotificationsSection />} />
                    <Route path="elegir-plan" element={<ActivatePlanPage />} />
                    <Route path="facturacion" element={<FacturacionPage />} />
                    <Route path="equipo" element={<Team />} />
                    <Route path="bot" element={<PreservingRedirect to="/asistente-de-ventas" />} />
                    <Route path="*" element={<SettingsIndexRedirect />} />
                </Route>
                <Route
                    path="/asistente-de-ventas"
                    element={
                        <ProtectedRoute allowedRoles={['company_owner', 'company_admin']}>
                            <CustomerAppShell><SalesAssistantPage /></CustomerAppShell>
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
                    path="/administracion/contactos"
                    element={
                        <ProtectedRoute allowedRoles={['platform_admin']}>
                            <CustomerAppShell><AdminContactPurgePage /></CustomerAppShell>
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
