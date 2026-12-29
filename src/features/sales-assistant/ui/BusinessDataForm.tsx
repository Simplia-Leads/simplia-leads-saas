import { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import {
    emptyInternalBusinessData,
    validateInternalBusinessData,
    type InternalBusinessData,
} from '@/domain/business/internalBusinessData';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { INTERNAL_INFO_SEALS } from '@/features/onboarding-bre/model/onboardingBreModel';
import {
    SALES_NUMBERS_SUB_STEPS,
    SalesNumbersEditor,
    salesNumbersSubStepHasError,
    type SalesNumbersSubStep,
} from '@/shared/ui/onboarding/SalesNumbersEditor';
import type { BotSettingsModuleKey } from '../domain/botSettings';

type SaveHandler = (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;

/**
 * «Tus números de venta» (en la app se llamaba «Datos del negocio»; el nombre y la interfaz son los del onboarding).
 * El editor es el mismo componente compartido que usa el onboarding; aquí solo se valida y se guarda como borrador.
 */
export const BusinessDataForm = ({
    internalData,
    saving,
    onSave,
}: {
    internalData: InternalBusinessData | null;
    saving: boolean;
    onSave: SaveHandler;
}) => {
    const [data, setData] = useState<InternalBusinessData>(() => internalData || emptyInternalBusinessData());
    const [errors, setErrors] = useState<Record<string, string | undefined>>({});
    const [sub, setSub] = useState<SalesNumbersSubStep>('modelo');
    const isDirty = JSON.stringify(data) !== JSON.stringify(internalData || emptyInternalBusinessData());

    const submit = () => {
        const nextErrors = validateInternalBusinessData(data);
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) {
            const first = SALES_NUMBERS_SUB_STEPS.find((key) => salesNumbersSubStepHasError(key, nextErrors));
            if (first) setSub(first);
            return;
        }
        void onSave('internal_data', { data }).catch(() => undefined);
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Tus números de venta</CardTitle>
                <CardDescription>
                    Contexto comercial que ayuda al asistente a entender el valor de cada oportunidad.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
                <Alert className="border-blue-200 bg-blue-50 text-[#071D4F]">
                    <ShieldCheck className="h-4 w-4" />
                    <AlertTitle>Información privada</AlertTitle>
                    <AlertDescription>
                        Estos datos orientan internamente la calificación comercial. El asistente no debe revelarlos a tus clientes.
                    </AlertDescription>
                </Alert>
                <SalesNumbersEditor
                    data={data}
                    onChange={(update) => {
                        setData(update);
                        setErrors({});
                    }}
                    errors={errors}
                    sub={sub}
                    onSubChange={setSub}
                    infoSeals={INTERNAL_INFO_SEALS}
                    finalAction={null}
                />
                <Button type="button" disabled={saving || !isDirty} onClick={submit} className="min-h-11">
                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Guardar como borrador
                </Button>
            </CardContent>
        </Card>
    );
};
