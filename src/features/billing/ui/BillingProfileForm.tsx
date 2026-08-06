import { useEffect, useMemo, useState } from 'react';
import { Loader2, Save, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { validateTaxId } from '@/domain/billing/taxId';
import { TaxIdField } from '@/shared/ui/billing/TaxIdField';
import { useAuth } from '@/context/useAuth';
import { useBillingProfile } from '@/features/billing/model/useBillingProfile';
import type { BillingProfileUpdate } from '@/features/billing/domain/types';

const EMPTY_FORM: BillingProfileUpdate = {
    taxId: '',
    taxIdCountry: 'EC',
    razonSocial: '',
    direccion: '',
    telefono: '',
    billingEmail: '',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const BillingProfileForm = () => {
    const { organizationId } = useAuth();
    const { query, updateMutation } = useBillingProfile(organizationId);
    const [form, setForm] = useState<BillingProfileUpdate>(EMPTY_FORM);
    const [error, setError] = useState('');
    const [confirmOpen, setConfirmOpen] = useState(false);

    useEffect(() => {
        if (!query.data) return;
        setForm({
            taxId: query.data.taxId,
            taxIdCountry: query.data.taxIdCountry,
            razonSocial: query.data.razonSocial,
            direccion: query.data.direccion,
            telefono: query.data.telefono,
            billingEmail: query.data.billingEmail,
        });
    }, [query.data]);

    const legalIdentityChanged = useMemo(() => Boolean(query.data && (
        query.data.taxId !== form.taxId.trim()
        || query.data.razonSocial !== form.razonSocial.trim().replace(/\s+/g, ' ')
    )), [form.razonSocial, form.taxId, query.data]);

    const updateField = (field: keyof BillingProfileUpdate, value: string) => {
        setForm((current) => ({ ...current, [field]: value }));
    };

    const validate = () => {
        const taxIdValidation = validateTaxId(form.taxId, form.taxIdCountry);
        if (!taxIdValidation.valid) return taxIdValidation.error ?? 'La identificación fiscal no es válida.';
        if (form.razonSocial.trim().length < 2) return 'Ingresa la razón social.';
        if (!form.direccion.trim()) return 'Ingresa la dirección fiscal.';
        if (!form.telefono.trim()) return 'Ingresa el teléfono de contacto.';
        if (!EMAIL_PATTERN.test(form.billingEmail.trim())) return 'Ingresa un correo de facturación válido.';
        return '';
    };

    const requestSave = () => {
        const validationError = validate();
        setError(validationError);
        if (validationError) return;
        if (legalIdentityChanged) {
            setConfirmOpen(true);
            return;
        }
        void save();
    };

    const save = async () => {
        try {
            await updateMutation.mutateAsync(form);
            setConfirmOpen(false);
            setError('');
            toast.success('Datos de facturación actualizados.');
        } catch (saveError) {
            const message = saveError instanceof Error ? saveError.message : 'No se pudieron actualizar los datos.';
            setError(message);
            toast.error(message);
        }
    };

    if (query.isLoading) {
        return <div className="flex min-h-44 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
    }

    if (query.isError) {
        return <Alert variant="destructive"><AlertTitle>No se pudieron cargar los datos</AlertTitle><AlertDescription>{query.error.message}</AlertDescription></Alert>;
    }

    return (
        <div className="space-y-5">
            <Alert className="border-blue-200 bg-blue-50/70 text-blue-950">
                <ShieldCheck className="h-4 w-4" />
                <AlertTitle>Información para documentos futuros</AlertTitle>
                <AlertDescription>Los cambios se aplican a nuevas facturas y no modifican documentos ya emitidos.</AlertDescription>
            </Alert>

            {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}

            <div className="grid gap-4 md:grid-cols-2">
                <TaxIdField
                    idPrefix="billing"
                    taxId={form.taxId}
                    taxIdCountry={form.taxIdCountry}
                    onTaxIdChange={(value) => updateField('taxId', value)}
                    onCountryChange={(value) => updateField('taxIdCountry', value)}
                />
                <div className="space-y-2">
                    <Label htmlFor="billing-name">Razón social</Label>
                    <Input id="billing-name" value={form.razonSocial} onChange={(event) => updateField('razonSocial', event.target.value)} />
                </div>
                <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="billing-address">Dirección fiscal</Label>
                    <Input id="billing-address" value={form.direccion} onChange={(event) => updateField('direccion', event.target.value)} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="billing-phone">Teléfono de contacto</Label>
                    <Input id="billing-phone" type="tel" value={form.telefono} onChange={(event) => updateField('telefono', event.target.value)} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="billing-email">Correo de facturación</Label>
                    <Input id="billing-email" type="email" value={form.billingEmail} onChange={(event) => updateField('billingEmail', event.target.value)} />
                </div>
            </div>

            <div className="flex justify-end">
                <Button onClick={requestSave} disabled={updateMutation.isPending}>
                    {updateMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar cambios
                </Button>
            </div>

            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confirmar cambio de identidad fiscal</AlertDialogTitle>
                        <AlertDialogDescription>
                            Estás cambiando la identificación fiscal o la razón social. Esta información se utilizará en documentos futuros y el cambio quedará registrado.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={updateMutation.isPending}>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={(event) => { event.preventDefault(); void save(); }} disabled={updateMutation.isPending}>
                            Confirmar y guardar
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};

