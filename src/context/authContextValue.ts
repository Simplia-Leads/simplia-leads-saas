import { createContext } from 'react';
import type { AuthError, User } from '@supabase/supabase-js';
import type { SubscriptionStatus } from '@/infrastructure/supabase/BillingClient';
import type { OrganizationAccessState } from '@/domain/billing/trialLifecycle';

export type UserRole = 'platform_admin' | 'company_owner' | 'company_admin' | 'project_admin' | 'marketing' | 'operator' | 'viewer';

/** Billing fields collected at registration; stored via handle_new_user. */
export interface SignUpBillingData {
    planCode: string;
    onboardingFeeOption?: string;
    checkoutToken?: string;
    ruc: string;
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
    onboardingCompleted: boolean;
    subscriptionStatus: SubscriptionStatus | null;
    paymentGateSatisfied: boolean;
    accessState: OrganizationAccessState | null;
    loading: boolean;
    signIn: (email: string, pass: string) => Promise<{ error: AuthError | null }>;
    signUp: (email: string, pass: string, businessName: string, billing: SignUpBillingData) => Promise<{ error: AuthError | null }>;
    signUpTrial: (
        email: string,
        pass: string,
        businessName: string,
        ruc: string,
        termsDocumentId: string,
    ) => Promise<{ error: Error | AuthError | null }>;
    signOut: () => Promise<void>;
    resetPassword: (email: string) => Promise<{ error: AuthError | null }>;
    updatePassword: (newPassword: string) => Promise<{ error: AuthError | null }>;
    refreshOnboardingStatus: () => Promise<void>;
    refreshAccessState: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
