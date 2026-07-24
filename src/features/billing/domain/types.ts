export interface BillingProfile {
    organizationId: string;
    ruc: string;
    razonSocial: string;
    direccion: string;
    telefono: string;
    billingEmail: string;
    updatedAt: string;
}

export type BillingProfileUpdate = Pick<BillingProfile, 'ruc' | 'razonSocial' | 'direccion' | 'telefono' | 'billingEmail'>;

