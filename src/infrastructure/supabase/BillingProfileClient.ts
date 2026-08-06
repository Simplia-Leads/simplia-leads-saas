import { supabase } from '@/lib/supabase';
import type { BillingProfile, BillingProfileUpdate } from '@/features/billing/domain/types';
import { normalizeTaxId } from '@/domain/billing/taxId';

interface BillingProfileRow {
    organization_id: string;
    tax_id: string;
    tax_id_country: string;
    razon_social: string;
    direccion: string | null;
    telefono: string | null;
    billing_email: string | null;
    updated_at: string;
}

const mapProfile = (row: BillingProfileRow): BillingProfile => ({
    organizationId: row.organization_id,
    taxId: row.tax_id,
    taxIdCountry: row.tax_id_country || 'EC',
    razonSocial: row.razon_social,
    direccion: row.direccion ?? '',
    telefono: row.telefono ?? '',
    billingEmail: row.billing_email ?? '',
    updatedAt: row.updated_at,
});

const normalizeProfile = (input: BillingProfileUpdate): BillingProfileUpdate => ({
    taxId: normalizeTaxId(input.taxId, input.taxIdCountry),
    taxIdCountry: (input.taxIdCountry || 'EC').toUpperCase(),
    razonSocial: input.razonSocial.trim().replace(/\s+/g, ' '),
    direccion: input.direccion.trim().replace(/\s+/g, ' '),
    telefono: input.telefono.trim().replace(/\s+/g, ' '),
    billingEmail: input.billingEmail.trim().toLowerCase(),
});

const SELECT_COLUMNS = 'organization_id, tax_id, tax_id_country, razon_social, direccion, telefono, billing_email, updated_at';

export const billingProfileClient = {
    async get(organizationId: string): Promise<BillingProfile> {
        const { data, error } = await supabase
            .from('organization_billing_profiles')
            .select(SELECT_COLUMNS)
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
                tax_id: normalized.taxId,
                tax_id_country: normalized.taxIdCountry,
                razon_social: normalized.razonSocial,
                direccion: normalized.direccion,
                telefono: normalized.telefono,
                billing_email: normalized.billingEmail,
            })
            .eq('organization_id', organizationId)
            .select(SELECT_COLUMNS)
            .single();
        if (error) throw new Error(`No se pudieron actualizar los datos de facturación: ${error.message}`);
        return mapProfile(data as BillingProfileRow);
    },
};
