import { useAuth } from '@/context/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PauseCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandPattern, BrandWordmark } from '@/shared/ui/brand';

interface SubscriptionSuspendedProps {
    status: 'suspended' | 'canceled';
}

const SubscriptionSuspended = ({ status }: SubscriptionSuspendedProps) => {
    const { signOut } = useAuth();

    return (
        <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background p-5">
            <BrandPattern className="right-8 top-8 -z-10" />
            <Card className="w-full max-w-md text-center">
                <CardHeader className="space-y-1">
                    <BrandWordmark className="mb-5 items-center" compact />
                    <div className="flex justify-center mb-6">
                        <div className="p-4 rounded-full bg-amber-500/10 ring-1 ring-amber-500/50">
                            <PauseCircle className="w-10 h-10 text-amber-400" />
                        </div>
                    </div>
                    <CardTitle className="text-2xl font-bold">
                        {status === 'suspended' ? 'Suscripción suspendida' : 'Suscripción cancelada'}
                    </CardTitle>
                    <CardDescription>
                        {status === 'suspended'
                            ? 'Mientras tanto, tu asistente no responde a tus clientes y tu equipo (asesores, marketing y demás) no puede entrar a la app. Si tienes un pago pendiente, págalo en Facturación: apenas se confirme, todo vuelve a funcionar.'
                            : 'Tu asistente no responde a tus clientes y tu equipo no puede entrar a la app. Escríbenos si deseas reactivar el servicio.'}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    <Button asChild className="w-full">
                        <Link to="/ajustes/facturacion?modulo=pagos">Ir a Facturación y pagar</Link>
                    </Button>
                    <Button asChild variant="secondary" className="w-full">
                        <Link to="/ayuda">Abrir Centro de Ayuda</Link>
                    </Button>
                    <p className="text-sm text-muted-foreground">
                        Escríbenos a{' '}
                        <a href="mailto:soporte@simplialeads.com" className="text-primary hover:underline">
                            soporte@simplialeads.com
                        </a>
                    </p>
                    <Button variant="outline" className="w-full" onClick={() => void signOut()}>
                        Cerrar sesión
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
};

export default SubscriptionSuspended;
