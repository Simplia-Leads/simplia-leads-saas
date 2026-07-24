import { supabase } from '@/lib/supabase';
import type { BillingProfile, BillingProfileUpdate } from '@/features/billing/domain/types';

interface BillingProfileRow {
    organization_id: string;
    ruc: string;
    razon_social: string;
    direccion: string | null;
    telefono: string | null;
    billing_email: string | null;
    updated_at: string;
}

const mapProfile = (row: BillingProfileRow): BillingProfile => ({
    organizationId: row.organization_id,
    ruc: row.ruc,
    razonSocial: row.razon_social,
    direccion: row.direccion ?? '',
    telefono: row.telefono ?? '',
    billingEmail: row.billing_email ?? '',
    updatedAt: row.updated_at,
});

const normalizeProfile = (input: BillingProfileUpdate): BillingProfileUpdate => ({
    ruc: input.ruc.trim(),
    razonSocial: input.razonSocial.trim().replace(/\s+/g, ' '),
    direccion: input.direccion.trim().replace(/\s+/g, ' '),
    telefono: input.telefono.trim().replace(/\s+/g, ' '),
    billingEmail: input.billingEmail.trim().toLowerCase(),
});

export const billingProfileClient = {
    async get(organizationId: string): Promise<BillingProfile> {
        const { data, error } = await supabase
            .from('organization_billing_profiles')
            .select('organization_id, ruc, razon_social, direccion, telefono, billing_email, updated_at')
            .eq('organization_id', organizationId)
            .single();
        if (error) throw new Error(`No se pudieron cargar los datos de facturación: ${error.message}`);
        return mapProfile(data as BillingProfileRow);
    },

    async update(organizationId: string, input: BillingProfileUpdate): Promise<BillingProfile> {
        const normalized = normalizeProfile(input);
        const { data, error } = await supabase
            .from('organization_billing_profiles')
            .update({
                ruc: normalized.ruc,
                razon_social: normalized.razonSocial,
                direccion: normalized.direccion,
                telefono: normalized.telefono,
                billing_email: normalized.billingEmail,
            })
            .eq('organization_id', organizationId)
            .select('organization_id, ruc, razon_social, direccion, telefono, billing_email, updated_at')
            .single();
        if (error) throw new Error(`No se pudieron actualizar los datos de facturación: ${error.message}`);
        return mapProfile(data as BillingProfileRow);
    },
};

