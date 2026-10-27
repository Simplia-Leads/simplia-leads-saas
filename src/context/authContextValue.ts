import { createContext } from 'react';
import type { AuthError, User } from '@supabase/supabase-js';
import type { SubscriptionStatus } from '@/infrastructure/supabase/BillingClient';
import type { OrganizationAccessState } from '@/domain/billing/trialLifecycle';
import type { PlanTier } from '@/domain/billing/planTier';
import type { InternalRoleCode } from '@/domain/auth/internalPermissions';

export type UserRole = 'platform_admin' | 'company_owner' | 'company_admin' | 'project_admin' | 'marketing' | 'operator' | 'viewer';

/** Billing fields collected at registration; stored via handle_new_user. */
export interface SignUpBillingData {
    planCode: string;
    onboardingFeeOption?: string;
    checkoutToken?: string;
    taxId: string;
    taxIdCountry: string;
    razonSocial: string;
    direccion?: string;
    telefono?: string;
    billingEmail?: string;
}

export interface AuthContextType {
    user: User | null;
    role: UserRole | null;
    organizationId: string | null;
    /** true while a platform_admin has an active "Ver dashboard"/view-as session (src/lib/adminViewContext.ts). */
    isAdminViewingAs: boolean;
    /**
     * Roles internos FINOS del staff de Simplia (public.internal_role_assignments),
     * asignados por encima del gate grueso role==='platform_admin'. Vacío para
     * cualquier usuario que no sea platform_admin. Ver src/domain/auth/internalPermissions.ts.
     */
    internalRoles: InternalRoleCode[];
    onboardingCompleted: boolean;
    subscriptionStatus: SubscriptionStatus | null;
    paymentGateSatisfied: boolean;
    accessState: OrganizationAccessState | null;
    /** Tras convertir un trial, bloquea la app hasta reemplazar la key temporal de Simplia. */
    customerOpenAiKeyRequired: boolean;
    /**
     * trial | paid — resolved via public.organization_plan_tier for the
     * EFFECTIVE organization (view-as aware, unlike accessState/onboardingCompleted/
     * subscriptionStatus which are a known gap — see PROJECT_STATUS.md §14.7).
     * Defaults to 'paid' (resolvePlanTierFromAccessStatus) until the RPC resolves.
     *
     * Since 2026-10-27 this is the tier that GATES the UI for whoever is using it:
     * a platform_admin viewing a business as admin gets 'paid' (no trial locks), so
     * Simplia can configure a trial business fully. The business itself still gets
     * its real tier. Use businessPlanTier to SHOW which plan the business is on.
     */
    planTier: PlanTier;
    /** The business's real tier, unaffected by view-as. For display only, never for gating. */
    businessPlanTier: PlanTier;
    loading: boolean;
    signIn: (email: string, pass: string) => Promise<{ error: AuthError | null }>;
    signUp: (email: string, pass: string, businessName: string, billing: SignUpBillingData) => Promise<{ error: AuthError | null }>;
    signUpTrial: (
        email: string,
        pass: string,
        businessName: string,
        termsDocumentId: string,
        turnstileToken: string,
    ) => Promise<{ error: Error | AuthError | null }>;
    signOut: () => Promise<void>;
    resetPassword: (email: string) => Promise<{ error: AuthError | null }>;
    updatePassword: (newPassword: string) => Promise<{ error: AuthError | null }>;
    updateEmail: (newEmail: string) => Promise<{ error: AuthError | null }>;
    refreshOnboardingStatus: () => Promise<void>;
    refreshAccessState: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
