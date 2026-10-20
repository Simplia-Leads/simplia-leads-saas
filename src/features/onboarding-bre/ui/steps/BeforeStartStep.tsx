import { Bot, Building2, CalendarDays, ChevronRight, Facebook, FileText, Globe2, Plug, Receipt, ShieldCheck, Wifi } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { POLISHED_CARD_CLASS, IconBadge, staggerDelay } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { StepFrame } from "@/features/onboarding-bre/ui/shared/StepFrame";

const PARTS = [
    { icon: Building2, title: "1. Tu negocio", text: "Nos dices tu página web, revisas lo que encontramos, tus números de venta y lo que vendes." },
    { icon: Bot, title: "2. Tu embudo de ventas", text: "Eliges si agenda citas o reuniones, tus horarios, qué pregunta antes y cómo conversa." },
    { icon: Plug, title: "3. Conecta y activa", text: "Conectas tu correo, creas tu cuenta de OpenAI con nuestra guía y eliges tus avisos. Con eso, Simplia activa tu asistente." },
];

// Same eight preparation cards the wizard always had — now collapsed so the
// first screen shows the path, not a wall of requirements.
const MATERIALS = [
    { icon: Globe2, title: "Navegador y equipo", text: "Usa Chrome, Edge, Safari o Firefox actualizado. Para configurar claves, archivos y cuentas externas, recomendamos computador de escritorio o laptop." },
    { icon: Wifi, title: "Conexión estable", text: "El análisis público y la carga de documentos funcionan mejor con internet estable. Las redes sociales pueden tardar o bloquear lectura pública." },
    { icon: Globe2, title: "Sitio web y redes públicas", text: "Ten listo tu sitio oficial y perfiles públicos. LinkedIn sigue marcado como Próximamente dentro del flujo." },
    { icon: Receipt, title: "Datos internos", text: "Necesitarás ticket promedio, LTV, CAC y modelo de negocio. Estos datos no se pueden obtener de internet." },
    { icon: CalendarDays, title: "Correo y calendario", text: "Prepara una cuenta empresarial de Google o Microsoft 365, además del cliente OAuth cuando llegues a Activación." },
    { icon: Bot, title: "Tu cuenta de OpenAI", text: "Tu asistente redacta sus respuestas con una cuenta de OpenAI de tu propio negocio. La creas en un par de minutos siguiendo nuestra guía paso a paso dentro de la plataforma, queda siempre a tu nombre y solo pagas el consumo real de tus conversaciones." },
    { icon: Facebook, title: "Meta y WhatsApp", text: "Si usarás canales de Meta, prepara Business Manager, permisos de administrador, número de WhatsApp liberado y tokens permanentes." },
    { icon: FileText, title: "Catálogo", text: "Si tienes productos o servicios, trae Excel, PDF, Word, CSV, TXT o MD con texto seleccionable, no escaneos." },
];

export const BeforeStartStep = ({ onContinue }: { onContinue: () => void }) => (
    <StepFrame showHelp={false}>
        <div className="space-y-5">
            <ol className="grid gap-3 md:grid-cols-3">
                {PARTS.map(({ icon: Icon, title, text }, index) => (
                    <li key={title}>
                        <Card className={`h-full ${POLISHED_CARD_CLASS}`} style={staggerDelay(index)}>
                            <CardContent className="space-y-2 p-4">
                                <IconBadge icon={Icon} variant="primary" />
                                <p className="font-semibold text-[#071D4F]">{title}</p>
                                <p className="text-sm leading-6 text-muted-foreground">{text}</p>
                            </CardContent>
                        </Card>
                    </li>
                ))}
            </ol>

            <Accordion type="single" collapsible className="rounded-2xl border border-border bg-white px-4">
                <AccordionItem value="materials" className="border-b-0">
                    <AccordionTrigger className="min-h-12 text-sm font-semibold text-[#071D4F] hover:no-underline">
                        Qué tener a mano (8 cosas)
                    </AccordionTrigger>
                    <AccordionContent>
                        <div className="grid gap-3 md:grid-cols-2">
                            {MATERIALS.map(({ icon: Icon, title, text }) => (
                                <div key={title} className="flex gap-3 rounded-xl border border-border p-3">
                                    <IconBadge icon={Icon} variant="primary" />
                                    <div>
                                        <p className="font-semibold">{title}</p>
                                        <p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </AccordionContent>
                </AccordionItem>
            </Accordion>

            <Alert>
                <ShieldCheck className="h-4 w-4" />
                <AlertTitle>Las claves se pegan solo en la plataforma</AlertTitle>
                <AlertDescription>No envíes contraseñas, API keys ni tokens por WhatsApp, correo o documentos. Los campos seguros aparecerán cuando correspondan.</AlertDescription>
            </Alert>

            <div className="flex justify-end">
                <Button size="lg" onClick={onContinue} className="min-h-12">
                    Comenzar configuración <ChevronRight className="ml-2 h-4 w-4" />
                </Button>
            </div>
        </div>
    </StepFrame>
);
