export interface BillingProfile {
    organizationId: string;
    taxId: string;
    taxIdCountry: string;
    razonSocial: string;
    direccion: string;
    telefono: string;
    billingEmail: string;
    updatedAt: string;
}

export type BillingProfileUpdate = Pick<BillingProfile, 'taxId' | 'taxIdCountry' | 'razonSocial' | 'direccion' | 'telefono' | 'billingEmail'>;
