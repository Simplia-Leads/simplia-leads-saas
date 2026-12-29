import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { User } from '@supabase/supabase-js';
import { AuthContext, type SignUpBillingData } from './authContextValue';
import type { UserRole } from '../domain/auth/userRole';
import { setChatwootAccountId, setChatwootBaseUrl } from '@/lib/chatwootRuntimeConfig';
import { getAdminViewTarget, setAdminViewTarget, subscribeAdminViewTarget } from '@/lib/adminViewContext';
import { queryClient } from '@/lib/queryClient';
import type { SubscriptionStatus } from '@/infrastructure/supabase/BillingClient';
import type { OrganizationAccessState } from '@/domain/billing/trialLifecycle';
import type { PlanTier } from '@/domain/billing/planTier';
import { resolvePlanTierFromAccessStatus } from '@/domain/billing/planTier';
import { paymentsOnboardingClient } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import { getMyInternalRoles } from '@/infrastructure/supabase/InternalAdminClient';
import type { InternalRoleCode } from '@/domain/auth/internalPermissions';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [role, setRole] = useState<UserRole | null>(null);
    const [organizationId, setOrganizationId] = useState<string | null>(null);
    const [onboardingCompleted, setOnboardingCompleted] = useState(false);
    const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
    const [paymentGateSatisfied, setPaymentGateSatisfied] = useState(false);
    const [accessState, setAccessState] = useState<OrganizationAccessState | null>(null);
    const [customerOpenAiKeyRequired, setCustomerOpenAiKeyRequired] = useState(false);
    const [resolvedPlanTier, setResolvedPlanTier] = useState<PlanTier | null>(null);
    const [internalRoles, setInternalRoles] = useState<InternalRoleCode[]>([]);
    const [loading, setLoading] = useState(true);
    const [adminViewOrganizationId, setAdminViewOrganizationId] = useState<string | null>(
        () => getAdminViewTarget()?.organizationId ?? null,
    );
    const lastUserIdRef = useRef<string | null>(null);

    // "Ver dashboard" (view-as): mientras un platform_admin está viendo un
    // negocio, el resto de la app (Ajustes, Facturación, Equipo, Ayuda) debe
    // operar sobre ESE negocio, no sobre el (inexistente) propio del admin.
    // adminViewContext.ts vive fuera del árbol de React (singleton), así que
    // esta suscripción es lo que hace reactivo el cambio al entrar/salir.
    useEffect(() => {
        const unsubscribe = subscribeAdminViewTarget((target) => setAdminViewOrganizationId(target?.organizationId ?? null));
        return () => { unsubscribe(); };
    }, []);
    const effectiveOrganizationId = adminViewOrganizationId ?? organizationId;
    const isAdminViewingAs = adminViewOrganizationId !== null;

    // Resolved from the EFFECTIVE organization (view-as aware) via its own
    // effect, deliberately decoupled from checkOnboardingStatus/organizationId
    // below — that flow only re-runs on the admin's own profile resolution
    // (which stays orgId=null under view-as, see the chatwootAccountId gotcha
    // in CLAUDE.md) and does not react to adminViewOrganizationId changing.
    // organization_plan_tier resolves against effectiveOrganizationId directly
    // so a platform_admin viewing a trial business sees that business's
    // gates, not their own (always-paid-by-default) state.
    useEffect(() => {
        if (!effectiveOrganizationId) {
            setResolvedPlanTier(null);
            return;
        }
        let cancelled = false;
        supabase.rpc('organization_plan_tier', { p_organization_id: effectiveOrganizationId }).then(({ data, error }) => {
            if (cancelled) return;
            if (error) {
                console.error('Error resolving plan tier:', error);
                setResolvedPlanTier(null);
                return;
            }
            setResolvedPlanTier((data as PlanTier | null) ?? null);
        });
        return () => { cancelled = true; };
    }, [effectiveOrganizationId]);

    // La caché de React Query sobrevive al componente: si cambia el usuario
    // (logout, o login con otra cuenta), los datos del anterior (estado de
    // integraciones, portal, dashboard) no deben filtrarse a la nueva sesión.
    const clearCacheOnUserChange = useCallback((nextUserId: string | null) => {
        if (lastUserIdRef.current !== nextUserId) {
            if (lastUserIdRef.current !== null) {
                queryClient.clear();
                setAdminViewTarget(null);
            }
            lastUserIdRef.current = nextUserId;
        }
    }, []);

    const checkOnboardingStatus = useCallback(async (orgId: string | null) => {
        if (!orgId) {
            setOnboardingCompleted(false);
            setSubscriptionStatus(null);
            setPaymentGateSatisfied(false);
            setAccessState(null);
            setCustomerOpenAiKeyRequired(false);
            // Un platform_admin no tiene organización propia, así que esto se
            // ejecuta con orgId=null cada vez que su perfil se re-resuelve —
            // incluido cada refresh automático del access token de Supabase.
            // Si en ese momento está en "Ver dashboard" (view-as) de un
            // negocio, no hay que pisar el chatwootAccountId de esa vista: ya
            // no es el suyo, es el del negocio que está viendo.
            if (!getAdminViewTarget()) {
                setChatwootAccountId(null);
                setChatwootBaseUrl(null);
            }
            return;
        }
        const readAccess = () => Promise.all([
            supabase.rpc('has_organization_secret', {
                p_organization_id: orgId,
                p_secret_key: 'chatwoot_api_token',
            }),
            supabase.from('organization_chatwoot_accounts').select('chatwoot_account_id, chatwoot_base_url').eq('organization_id', orgId).maybeSingle(),
            supabase.from('organization_subscriptions').select('status').eq('organization_id', orgId).maybeSingle(),
            supabase.rpc('has_approved_initial_payment', { target_organization_id: orgId }),
            supabase.rpc('get_my_access_state').then(({ data, error }) => {
                if (error) {
                    console.error('Error checking organization access state:', error);
                    return null;
                }
                return data as OrganizationAccessState;
            }),
            supabase.rpc('customer_openai_bot_key_required', { p_organization_id: orgId }),
        ] as const);
        let batch = await readAccess();
        // `get_my_access_state()` acepta al entrar una invitación que había quedado pendiente (2026-12-28): lo demás se
        // leyó en paralelo, antes de que existiera la membresía, y se vuelve a leer una sola vez con el rol nuevo.
        if (batch[4]?.invitationAccepted) {
            const acceptedRole = batch[4].acceptedRole;
            if (acceptedRole) setRole(acceptedRole as UserRole);
            batch = await readAccess();
        }
        const [secretResult, mappingResult, subscriptionResult, paymentGateResult, resolvedAccessState, openAiRequirementResult] = batch;
        if (secretResult.error) {
            console.error('Error checking onboarding status:', secretResult.error);
            setOnboardingCompleted(false);
        } else {
            setOnboardingCompleted(Boolean(secretResult.data));
        }
        setChatwootAccountId((mappingResult.data?.chatwoot_account_id as number | undefined) ?? null);
        setChatwootBaseUrl((mappingResult.data?.chatwoot_base_url as string | undefined) ?? null);
        setSubscriptionStatus((subscriptionResult.data?.status as SubscriptionStatus | undefined) ?? null);
        setAccessState(resolvedAccessState);
        if (openAiRequirementResult.error) {
            console.error('Error checking customer OpenAI key requirement:', openAiRequirementResult.error);
            setCustomerOpenAiKeyRequired(false);
        } else {
            setCustomerOpenAiKeyRequired(Boolean(openAiRequirementResult.data));
        }
        if (paymentGateResult.error) {
            console.error('Error checking payment gate:', paymentGateResult.error);
            setPaymentGateSatisfied(false);
        } else {
            setPaymentGateSatisfied(Boolean(paymentGateResult.data));
        }
    }, []);

    const refreshOnboardingStatus = useCallback(async () => {
        await checkOnboardingStatus(organizationId);
    }, [checkOnboardingStatus, organizationId]);

    useEffect(() => {
        const loadProfile = async (userId: string) => {
            try {
                const { data, error } = await supabase
                    .from('user_profiles')
                    .select('role, current_organization_id')
                    .eq('id', userId)
                    .single();

                if (error) {
                    console.error('Error fetching profile for user:', userId, error);
                    setRole('operator'); // Fallback to safe default
                    setOrganizationId(null);
                    return;
                }

                const profileRole = (data?.role as UserRole | undefined) ?? null;
                const profileOrgId = (data?.current_organization_id as string | undefined) ?? null;
                setRole(profileRole || 'operator');
                setOrganizationId(profileOrgId);
                if (profileRole === 'platform_admin') {
                    getMyInternalRoles().then(setInternalRoles).catch((rolesError) => {
                        console.error('Error fetching internal roles:', rolesError);
                        setInternalRoles([]);
                    });
                } else {
                    setInternalRoles([]);
                    // Una vista restaurada solo vale para Simplia: si esta pestaña acabó con la
                    // sesión de otra persona, se borra antes de pintar nada suyo.
                    setAdminViewTarget(null);
                }
                await checkOnboardingStatus(profileOrgId);
            } catch (err) {
                console.error('Unexpected error loading profile:', err);
                setRole('operator');
                setOrganizationId(null);
                setInternalRoles([]);
            }
        };

        supabase.auth.getSession().then(({ data: { session } }) => {
            clearCacheOnUserChange(session?.user?.id ?? null);
            setUser(session?.user ?? null);
            if (session?.user) {
                loadProfile(session.user.id).finally(() => setLoading(false));
            } else {
                setLoading(false);
            }
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            const nextUserId = session?.user?.id ?? null;
            // Detectar el cambio de usuario ANTES de que clearCacheOnUserChange
            // actualice la ref interna.
            const isNewUser = nextUserId !== null && nextUserId !== lastUserIdRef.current;
            clearCacheOnUserChange(nextUserId);
            setUser(session?.user ?? null);
            if (session?.user) {
                // Solo re-activar el gate de carga cuando cambia el usuario
                // autenticado (login / cambio de cuenta). Mientras loadProfile
                // resuelve rol + paymentGateSatisfied, ProtectedRoute debe ver
                // loading=true, o renderiza sus pantallas de bloqueo contra el
                // estado por defecto stale (paymentGateSatisfied=false) y
                // parpadea "Pago inicial pendiente" antes de redirigir.
                // Un refresh de token del MISMO usuario NO debe tocar loading:
                // checkOnboardingStatus conserva el gate ya resuelto y un
                // spinner de pantalla completa desmontaría el dashboard (p. ej.
                // en una sesión "Ver dashboard" / view-as de /admin).
                if (isNewUser) setLoading(true);
                loadProfile(session.user.id).finally(() => setLoading(false));
            } else {
                setRole(null);
                setOrganizationId(null);
                setOnboardingCompleted(false);
                setSubscriptionStatus(null);
                setPaymentGateSatisfied(false);
                setAccessState(null);
                setInternalRoles([]);
                setChatwootAccountId(null);
                setChatwootBaseUrl(null);
                // La vista de «Entrar como administrador» sobrevive a recargar la pestaña, así que
                // sin sesión hay que borrarla a mano: antes moría sola con la carga de la página.
                setAdminViewTarget(null);
                setLoading(false);
            }
        });

        return () => subscription.unsubscribe();
    }, [checkOnboardingStatus, clearCacheOnUserChange]);

    const signIn = async (email: string, password: string) => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return { error };
    };

    const signUp = async (email: string, password: string, businessName: string, billing: SignUpBillingData) => {
        // handle_new_user (SECURITY DEFINER trigger) reads these metadata keys
        // to provision organization + subscription + billing profile atomically.
        const { error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                data: {
                    business_name: businessName,
                    plan_code: billing.planCode,
                    onboarding_fee_option: billing.onboardingFeeOption ?? '',
                    checkout_token: billing.checkoutToken ?? '',
                    tax_id: billing.taxId,
                    tax_id_country: billing.taxIdCountry,
                    razon_social: billing.razonSocial,
                    direccion: billing.direccion ?? '',
                    telefono: billing.telefono ?? '',
                    billing_email: billing.billingEmail ?? '',
                },
                emailRedirectTo: `${window.location.origin}/login`,
            },
        });
        return { error };
    };

    const signUpTrial = async (
        email: string,
        password: string,
        businessName: string,
        termsDocumentId: string,
        turnstileToken: string,
    ) => {
        try {
            const registration = await paymentsOnboardingClient.createTrialRegistration({
                businessName,
                adminEmail: email,
                termsDocumentId,
                turnstileToken,
            });
            const { error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        business_name: registration.businessName,
                        trial_registration_token: registration.registrationToken,
                    },
                    emailRedirectTo: `${window.location.origin}/login`,
                },
            });
            return { error };
        } catch (error) {
            return { error: error instanceof Error ? error : new Error(String(error)) };
        }
    };

    const signOut = async () => {
        await supabase.auth.signOut();
    };

    const resetPassword = async (email: string) => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/reset-password`,
        });
        return { error };
    };

    const updatePassword = async (newPassword: string) => {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        return { error };
    };

    const updateEmail = async (newEmail: string) => {
        // Supabase manda un correo de confirmación al NUEVO correo (plantilla
        // AUTH-EMAIL-CHANGE) — auth.users.email no cambia hasta que se confirma.
        const { error } = await supabase.auth.updateUser({ email: newEmail });
        return { error };
    };

    const businessPlanTier: PlanTier = resolvedPlanTier ?? resolvePlanTierFromAccessStatus(accessState?.status);

    return (
        <AuthContext.Provider
            value={{
                user,
                role,
                organizationId: effectiveOrganizationId,
                isAdminViewingAs,
                internalRoles,
                onboardingCompleted,
                subscriptionStatus,
                paymentGateSatisfied,
                accessState,
                customerOpenAiKeyRequired,
                // Simplia entrando como administrador no tiene las restricciones de la prueba
                // (2026-10-27); el negocio sí. El backend aplica la misma regla.
                planTier: isAdminViewingAs ? 'paid' : businessPlanTier,
                businessPlanTier,
                loading,
                signIn,
                signUp,
                signUpTrial,
                signOut,
                resetPassword,
                updatePassword,
                updateEmail,
                refreshOnboardingStatus,
                refreshAccessState: refreshOnboardingStatus,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};
