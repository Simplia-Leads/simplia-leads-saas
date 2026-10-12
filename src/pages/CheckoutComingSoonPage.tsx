import { Link } from 'react-router-dom';
import { Clock3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { BrandWordmark } from '@/shared/ui/brand';

const CheckoutComingSoonPage = ({ embedded = false }: { embedded?: boolean }) => (
    <main className={embedded ? 'mx-auto max-w-2xl py-8' : 'flex min-h-screen items-center justify-center bg-background px-5 py-12'}>
        <Card className="w-full max-w-2xl overflow-hidden">
            <div className="bg-[#071D4F] px-7 py-6 text-white"><BrandWordmark inverse compact /></div>
            <CardContent className="space-y-5 p-7">
                <Clock3 className="h-8 w-8 text-[#773AFB]" />
                <h1 className="font-display text-2xl font-bold text-[#071D4F]">Pagos desde la app: próximamente</h1>
                <p className="text-sm leading-relaxed text-muted-foreground">
                    La selección de transferencia bancaria y PayPhone está temporalmente deshabilitada.
                    {embedded
                        ? ' Si necesitas activar un plan o regularizar un saldo, comunícate con Simplia por el Centro de ayuda.'
                        : ' Si ya tienes una cuenta, inicia sesión y comunícate con Simplia por el Centro de ayuda.'}
                </p>
                <div className="flex flex-wrap gap-3">
                    {embedded
                        ? <Button asChild><Link to="/ayuda">Ir al Centro de ayuda</Link></Button>
                        : <Button asChild><Link to="/login">Iniciar sesión</Link></Button>}
                </div>
            </CardContent>
        </Card>
    </main>
);

export const ActivatePlanComingSoonPage = () => <CheckoutComingSoonPage embedded />;
export default CheckoutComingSoonPage;
