import { BarChart3 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const MetricsTab = () => (
    <Card className="border-dashed">
        <CardHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <BarChart3 className="h-5 w-5 text-primary" />
            </div>
            <CardTitle>Métricas</CardTitle>
            <CardDescription>Próximamente</CardDescription>
        </CardHeader>
        <CardContent>
            <p className="text-sm text-muted-foreground">
                Este espacio reunirá los indicadores financieros cuando se defina su alcance. Todavía no consulta ni muestra datos.
            </p>
        </CardContent>
    </Card>
);

export default MetricsTab;
