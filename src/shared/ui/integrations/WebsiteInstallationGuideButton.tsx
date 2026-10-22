import { useState } from "react";
import { BookOpen, CheckCircle2, Code2, Globe2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const WebsiteInstallationGuideButton = ({
    className,
    label = "Ver manual de instalación",
}: {
    className?: string;
    label?: string;
}) => {
    const [open, setOpen] = useState(false);

    return (
        <>
            <Button
                type="button"
                variant="outline"
                size="sm"
                className={cn("min-h-10 gap-2", className)}
                onClick={() => setOpen(true)}
            >
                <BookOpen className="h-4 w-4" aria-hidden />
                {label}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="z-[100] max-h-[90dvh] max-w-2xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Manual para activar el chat en tu sitio web</DialogTitle>
                        <DialogDescription>
                            Durante la configuración inicial dejas preparado el canal. Cuando Simplia active tu cuenta,
                            podrás copiar el código del chat desde Integraciones e instalarlo en tu página.
                        </DialogDescription>
                    </DialogHeader>

                    <ol className="space-y-3" aria-label="Pasos para instalar el chat del sitio web">
                        {[
                            {
                                icon: Globe2,
                                title: "1. Registra tu página",
                                text: "Escribe el nombre del canal y la dirección completa de tu sitio, por ejemplo https://tunegocio.com. Luego guarda el sitio web.",
                            },
                            {
                                icon: CheckCircle2,
                                title: "2. Espera la activación de Simplia",
                                text: "Nuestro equipo crea el canal junto con tu bandeja de conversaciones. No necesitas instalar nada mientras la activación siga pendiente.",
                            },
                            {
                                icon: Code2,
                                title: "3. Copia el código de instalación",
                                text: "Cuando tu cuenta esté activa, entra a Integraciones, abre Sitio web y pulsa Ver código de instalación.",
                            },
                            {
                                icon: Code2,
                                title: "4. Pégalo en tu página",
                                text: "Copia el fragmento completo y pégalo justo antes de la etiqueta </body>. Si usas WordPress, Shopify u otro constructor, colócalo en el área de código global del sitio.",
                            },
                            {
                                icon: CheckCircle2,
                                title: "5. Haz una prueba",
                                text: "Abre tu web en una ventana privada, envía un mensaje desde el chat y confirma que aparezca en tu bandeja de conversaciones.",
                            },
                        ].map(({ icon: Icon, title, text }) => (
                            <li key={title} className="flex gap-3 rounded-xl border border-border bg-muted/25 p-4">
                                <span className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-primary/10 text-primary">
                                    <Icon className="h-4 w-4" aria-hidden />
                                </span>
                                <div>
                                    <p className="font-semibold text-[#071D4F]">{title}</p>
                                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p>
                                </div>
                            </li>
                        ))}
                    </ol>

                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
                        Si no administras el código de tu página, envía el fragmento a la persona o agencia que mantiene
                        tu sitio. El código identifica tu canal, pero no contiene la clave privada de tu cuenta.
                    </div>

                    <DialogFooter>
                        <Button type="button" onClick={() => setOpen(false)}>Entendido</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
};
