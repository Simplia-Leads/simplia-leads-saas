import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { User } from '@supabase/supabase-js';
import { AuthContext, type UserRole } from './authContextValue';
import { setChatwootAccountId } from '@/lib/chatwootRuntimeConfig';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [role, setRole] = useState<UserRole | null>(null);
    const [organizationId, setOrganizationId] = useState<string | null>(null);
    const [onboardingCompleted, setOnboardingCompleted] = useState(false);
    const [loading, setLoading] = useState(true);

    const checkOnboardingStatus = useCallback(async (orgId: string | null) => {
        if (!orgId) {
            setOnboardingCompleted(false);
            setChatwootAccountId(null);
            return;
        }
        const [secretResult, mappingResult] = await Promise.all([
            supabase.rpc('has_organization_secret', {
                p_organization_id: orgId,
                p_secret_key: 'chatwoot_api_token',
            }),
            supabase.from('organization_chatwoot_accounts').select('chatwoot_account_id').eq('organization_id', orgId).maybeSingle(),
        ]);
        if (secretResult.error) {
            console.error('Error checking onboarding status:', secretResult.error);
            setOnboardingCompleted(false);
        } else {
            setOnboardingCompleted(Boolean(secretResult.data));
        }
        setChatwootAccountId((mappingResult.data?.chatwoot_account_id as number | undefined) ?? null);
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
                await checkOnboardingStatus(profileOrgId);
            } catch (err) {
                console.error('Unexpected error loading profile:', err);
                setRole('operator');
                setOrganizationId(null);
            }
        };

        supabase.auth.getSession().then(({ data: { session } }) => {
            setUser(session?.user ?? null);
            if (session?.user) {
                loadProfile(session.user.id).finally(() => setLoading(false));
            } else {
                setLoading(false);
            }
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            setUser(session?.user ?? null);
            if (session?.user) {
                loadProfile(session.user.id).finally(() => setLoading(false));
            } else {
                setRole(null);
                setOrganizationId(null);
                setOnboardingCompleted(false);
                setChatwootAccountId(null);
                setLoading(false);
            }
        });

        return () => subscription.unsubscribe();
    }, [checkOnboardingStatus]);

    const signIn = async (email: string, password: string) => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return { error };
    };

    const signUp = async (email: string, password: string, businessName: string) => {
        const { error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                data: { business_name: businessName },
                emailRedirectTo: `${window.location.origin}/login`,
            },
        });
        return { error };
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

    return (
        <AuthContext.Provider
            value={{
                user,
                role,
                organizationId,
                onboardingCompleted,
                loading,
                signIn,
                signUp,
                signOut,
                resetPassword,
                updatePassword,
                refreshOnboardingStatus,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};
