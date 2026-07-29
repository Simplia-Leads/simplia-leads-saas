import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { getActiveCustomerServiceNotice } from "@/infrastructure/supabase/ProviderStatusClient";

export const CustomerServiceNoticeBanner = () => {
    const query = useQuery({
        queryKey: ["customer", "active-service-notice"],
        queryFn: getActiveCustomerServiceNotice,
        refetchInterval: 60_000,
        staleTime: 30_000,
        retry: 1,
    });

    if (!query.data) return null;

    return (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-amber-950 sm:px-6" role="status">
            <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div className="min-w-0">
                    <p className="font-semibold">{query.data.title}</p>
                    <p className="whitespace-pre-wrap text-sm leading-6">{query.data.message}</p>
                    <p className="mt-1 text-xs text-amber-800">
                        Publicado {new Intl.DateTimeFormat("es-EC", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "America/Guayaquil",
                        }).format(new Date(query.data.publishedAt))}
                    </p>
                </div>
            </div>
        </div>
    );
};

export default CustomerServiceNoticeBanner;
