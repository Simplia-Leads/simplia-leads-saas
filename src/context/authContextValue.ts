import { createContext } from 'react';
import type { AuthError, User } from '@supabase/supabase-js';

export type UserRole = 'platform_admin' | 'company_owner' | 'company_admin' | 'project_admin' | 'marketing' | 'operator' | 'viewer';

export interface AuthContextType {
    user: User | null;
    role: UserRole | null;
    organizationId: string | null;
    onboardingCompleted: boolean;
    loading: boolean;
    signIn: (email: string, pass: string) => Promise<{ error: AuthError | null }>;
    signUp: (email: string, pass: string, businessName: string) => Promise<{ error: AuthError | null }>;
    signOut: () => Promise<void>;
    resetPassword: (email: string) => Promise<{ error: AuthError | null }>;
    updatePassword: (newPassword: string) => Promise<{ error: AuthError | null }>;
    refreshOnboardingStatus: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
