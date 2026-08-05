import { useAuth } from '@/context/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PauseCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

interface SubscriptionSuspendedProps {
    status: 'suspended' | 'canceled';
}

const SubscriptionSuspended = ({ status }: SubscriptionSuspendedProps) => {
    const { signOut } = useAuth();

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 p-4">
            <Card className="w-full max-w-md border-slate-700 bg-slate-900/50 backdrop-blur-xl text-slate-100 shadow-2xl text-center">
                <CardHeader className="space-y-1">
                    <div className="flex justify-center mb-6">
                        <div className="p-4 rounded-full bg-amber-500/10 ring-1 ring-amber-500/50">
                            <PauseCircle className="w-10 h-10 text-amber-400" />
                        </div>
                    </div>
                    <CardTitle className="text-2xl font-bold">
                        {status === 'suspended' ? 'Suscripción suspendida' : 'Suscripción cancelada'}
                    </CardTitle>
                    <CardDescription className="text-slate-400">
                        {status === 'suspended'
                            ? 'El acceso al dashboard está pausado temporalmente. Contacta a Simplia Consulting para reactivar tu suscripción.'
                            : 'Esta suscripción fue cancelada. Contacta a Simplia Consulting si deseas reactivar el servicio.'}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    <Button asChild className="w-full">
                        <Link to="/ajustes/facturacion">Ir a Facturación y pagar</Link>
                    </Button>
                    <Button asChild variant="secondary" className="w-full">
                        <Link to="/ayuda">Abrir Centro de Ayuda</Link>
                    </Button>
                    <p className="text-sm text-slate-400">
                        Escríbenos a{' '}
                        <a href="mailto:soporte@simpliaconsulting.com" className="text-primary hover:underline">
                            soporte@simpliaconsulting.com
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
