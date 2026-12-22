import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DateRange } from 'react-day-picker';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supportClient } from '@/infrastructure/supabase/SupportClient';
import { HelpContentPanel } from './HelpContentPanel';
import { SqlObjectionsPanel } from './SqlObjectionsPanel';
import { SupportChannelsPanel } from './SupportChannelsPanel';
import { SupportOverview } from './SupportOverview';
import { SupportTicketsPanel } from './SupportTicketsPanel';
import { AdminDateRangeFilter, toAdminDateParams } from '../shared/AdminDateRangeFilter';

export const SupportTab = () => {
    const [dateRange, setDateRange] = useState<DateRange | undefined>();
    const dateParams = toAdminDateParams(dateRange);
    const query = useQuery({
        queryKey: ['admin-support-workspace', dateParams.dateFrom ?? '', dateParams.dateTo ?? ''],
        queryFn: () => supportClient.getAdminWorkspace(dateParams),
    });

    if (query.isLoading) return <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Cargando soporte...</div>;
    if (query.isError) return <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>No se pudo cargar Soporte</AlertTitle><AlertDescription>{query.error.message}</AlertDescription></Alert>;
    if (!query.data) return null;

    const refresh = async () => { await query.refetch(); };
    const data = query.data;

    return (
        <div className="space-y-5">
            <div><h2 className="text-xl font-bold">Soporte</h2><p className="text-sm text-muted-foreground">Tickets, canales y publicación del Centro de Ayuda.</p></div>
            <AdminDateRangeFilter value={dateRange} onChange={setDateRange} />
            <Tabs defaultValue="overview">
                <TabsList className="h-auto flex-wrap justify-start">
                    <TabsTrigger value="overview">Resumen</TabsTrigger>
                    <TabsTrigger value="tickets">Tickets</TabsTrigger>
                    <TabsTrigger value="objections">Objeciones de SQL</TabsTrigger>
                    <TabsTrigger value="channels">Canales</TabsTrigger>
                    <TabsTrigger value="content">Contenido</TabsTrigger>
                </TabsList>
                <TabsContent value="overview" className="mt-5"><SupportOverview metrics={data.metrics} /></TabsContent>
                <TabsContent value="tickets" className="mt-5"><SupportTicketsPanel tickets={data.tickets} organizations={data.organizations} staff={data.staff} updates={data.updates} attachments={data.attachments} onSaved={refresh} /></TabsContent>
                <TabsContent value="objections" className="mt-5"><SqlObjectionsPanel /></TabsContent>
                <TabsContent value="channels" className="mt-5"><SupportChannelsPanel channels={data.channels} organizations={data.organizations} onSaved={refresh} /></TabsContent>
                <TabsContent value="content" className="mt-5"><HelpContentPanel settings={data.settings} videos={data.videos} faqs={data.faqs} onSaved={refresh} /></TabsContent>
            </Tabs>
        </div>
    );
};
