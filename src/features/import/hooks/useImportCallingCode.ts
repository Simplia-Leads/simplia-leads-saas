import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import { fetchWhatsappCloudAccount } from "@/infrastructure/supabase/CampaignsClient";
import { inferCallingCode } from "@/domain/phone/phoneNormalization";

/**
 * El código de país con el que se completan los teléfonos escritos sin él. Arranca con el del WhatsApp del negocio
 * (como en Campañas) y la persona lo puede cambiar. Ninguna regla de país vive en el código: sin WhatsApp conectado
 * queda vacío y los teléfonos locales se piden completos, con «+».
 */
export const useImportCallingCode = () => {
    const { organizationId } = useAuth();
    const account = useQuery({
        queryKey: ["import-calling-code", organizationId],
        queryFn: async () => {
            try {
                return inferCallingCode((await fetchWhatsappCloudAccount(organizationId as string))?.displayPhoneNumber ?? "");
            } catch {
                // Un asesor puede no poder leer la cuenta de WhatsApp: se queda sin código y lo escribe.
                return "";
            }
        },
        enabled: Boolean(organizationId),
        staleTime: 10 * 60 * 1000,
    });
    const [override, setOverride] = useState<string | null>(null);
    const inferred = account.data ?? "";
    const callingCode = override ?? inferred;
    return { callingCode, setCallingCode: (value: string) => setOverride(value.replace(/\D/g, "")) };
};
