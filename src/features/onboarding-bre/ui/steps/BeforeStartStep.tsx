import { Bot, CalendarDays, ChevronRight, Facebook, FileText, Globe2, Receipt, ShieldCheck, Wifi } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { POLISHED_CARD_CLASS, IconBadge, staggerDelay } from "@/features/onboarding-bre/ui/shared/wizardShared";

export const BeforeStartStep = ({ onContinue }: { onContinue: () => void }) => (
    <div className="mx-auto max-w-5xl space-y-6">
        <div>
            <h2 className="text-2xl font-bold">Antes de empezar</h2>
            <p className="mt-1 text-muted-foreground">Prepara estos accesos y datos para completar la configuración sin pausas operativas.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
            {[
                { icon: Globe2, title: "Navegador y equipo", text: "Usa Chrome, Edge, Safari o Firefox actualizado. Para configurar claves, archivos y cuentas externas, recomendamos computador de escritorio o laptop." },
                { icon: Wifi, title: "Conexión estable", text: "El análisis público y la carga de documentos funcionan mejor con internet estable. Las redes sociales pueden tardar o bloquear lectura pública." },
                { icon: Globe2, title: "Sitio web y redes públicas", text: "Ten listo tu sitio oficial y perfiles públicos. LinkedIn sigue marcado como Próximamente dentro del flujo." },
                { icon: Receipt, title: "Datos internos", text: "Necesitarás ticket promedio, LTV, CAC y modelo de negocio. Estos datos no se pueden obtener de internet." },
                { icon: CalendarDays, title: "Correo y calendario", text: "Prepara una cuenta empresarial de Google o Microsoft 365, además del cliente OAuth cuando llegues a Activación." },
                { icon: Bot, title: "OpenAI del asistente", text: "Tu negocio debe traer su API key de OpenAI con saldo para que el asistente conversacional responda." },
                { icon: Facebook, title: "Meta y WhatsApp", text: "Si usarás canales de Meta, prepara Business Manager, permisos de administrador, número de WhatsApp liberado y tokens permanentes." },
                { icon: FileText, title: "Catálogo", text: "Si tienes productos o servicios, trae Excel, PDF, Word, CSV, TXT o MD con texto seleccionable, no escaneos." },
            ].map(({ icon: Icon, title, text }, index) => (
                <Card key={title} className={POLISHED_CARD_CLASS} style={staggerDelay(index)}>
                    <CardContent className="flex gap-3 p-4">
                        <IconBadge icon={Icon} variant="primary" />
                        <div>
                            <p className="font-semibold">{title}</p>
                            <p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p>
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
        <Alert>
            <ShieldCheck className="h-4 w-4" />
            <AlertTitle>Las claves se pegan solo en la plataforma</AlertTitle>
            <AlertDescription>No envíes contraseñas, API keys ni tokens por WhatsApp, correo o documentos. Los campos seguros aparecerán cuando correspondan.</AlertDescription>
        </Alert>
        <div className="flex justify-end">
            <Button size="lg" onClick={onContinue}>Comenzar configuración <ChevronRight className="ml-2 h-4 w-4" /></Button>
        </div>
    </div>
);
