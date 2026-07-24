import { AlertTriangle, CheckCircle2, Clock3, LifeBuoy } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { SupportMetrics } from '@/domain/support/types';

const metricCards = (metrics: SupportMetrics) => [
    { label: 'Tickets abiertos', value: metrics.openTickets, icon: LifeBuoy, color: 'text-blue-700 bg-blue-50' },
    { label: 'P0 / P1 abiertos', value: metrics.criticalTickets, icon: AlertTriangle, color: 'text-rose-700 bg-rose-50' },
    { label: 'Tickets vencidos', value: metrics.overdueTickets, icon: Clock3, color: 'text-amber-700 bg-amber-50' },
    { label: 'Resueltos', value: metrics.resolvedTickets, icon: CheckCircle2, color: 'text-emerald-700 bg-emerald-50' },
];

const EVENT_LABELS: Record<string, string> = {
    help_center_viewed: 'Visitas al Centro de Ayuda',
    tutorial_video_clicked: 'Tutoriales abiertos',
    faq_category_opened: 'Categorías de FAQ abiertas',
    faq_item_opened: 'Preguntas abiertas',
    support_contact_clicked: 'Contactos a soporte',
};

export const SupportOverview = ({ metrics }: { metrics: SupportMetrics }) => (
    <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {metricCards(metrics).map((item) => (
                <Card key={item.label}>
                    <CardContent className="flex items-center gap-4 p-5">
                        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${item.color}`}><item.icon className="h-5 w-5" /></div>
                        <div><p className="text-sm text-muted-foreground">{item.label}</p><p className="text-2xl font-bold">{item.value}</p></div>
                    </CardContent>
                </Card>
            ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
            <Card>
                <CardHeader><CardTitle className="text-base">Tiempos promedio</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-2 gap-4">
                    <div><p className="text-xs text-muted-foreground">Primera respuesta</p><p className="mt-1 text-xl font-bold">{metrics.averageFirstResponseHours === null ? 'Sin datos' : `${metrics.averageFirstResponseHours} h`}</p></div>
                    <div><p className="text-xs text-muted-foreground">Resolución</p><p className="mt-1 text-xl font-bold">{metrics.averageResolutionHours === null ? 'Sin datos' : `${metrics.averageResolutionHours} h`}</p></div>
                </CardContent>
            </Card>
            <Card>
                <CardHeader><CardTitle className="text-base">Uso de Ayuda - últimos 30 días</CardTitle></CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader><TableRow><TableHead>Evento</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                        <TableBody>{Object.entries(metrics.helpEventsLast30Days).map(([name, value]) => <TableRow key={name}><TableCell>{EVENT_LABELS[name] ?? name}</TableCell><TableCell className="text-right font-semibold">{value}</TableCell></TableRow>)}</TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    </div>
);

