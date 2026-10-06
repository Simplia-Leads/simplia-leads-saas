import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Ayuda del campo `whatsapp_business_account_id`.
 *
 * Quien llena este campo es el dueño del negocio, no un técnico: por eso el texto habla de
 * anuncios y de ventas, nunca de datasets ni de action_source. Los únicos términos en inglés
 * son los que la persona va a tener que buscar literalmente dentro de Meta.
 *
 * Es el mismo texto en los cuatro despliegues, para que Soporte explique una sola cosa.
 */
export const MetaWhatsAppAttributionInfo = () => (
    <Popover>
        <PopoverTrigger asChild>
            <button
                type="button"
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Qué es esto y de dónde se obtiene"
            >
                <Info className="h-4 w-4" />
            </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-[70vh] w-[22rem] overflow-y-auto text-sm">
            <div className="space-y-3">
                <div>
                    <p className="font-medium">¿Para qué sirve?</p>
                    <p className="mt-1 text-muted-foreground">
                        Para saber qué anuncio te trajo a cada cliente. Si alguien ve tu anuncio en Facebook o
                        Instagram, toca "Enviar mensaje" y después te compra, Meta puede contar esa venta como
                        resultado de ese anuncio.
                    </p>
                </div>

                <div className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Ejemplo:</span> este mes cerraste 10 ventas. Sin
                    esto, Meta solo sabe que fueron 10. Con esto, Meta sabe que 7 salieron del anuncio que pusiste
                    el lunes y 3 del otro, y puede buscarte más clientes parecidos a los que sí te compran.
                </div>

                <div>
                    <p className="font-medium">¿De dónde lo saco?</p>
                    <p className="mt-1 text-muted-foreground">
                        Es el número de la cuenta de WhatsApp con la que atiendes a tus clientes, la misma donde
                        agregaste tu número. En Meta Business Suite:
                    </p>
                    <p className="mt-1 text-muted-foreground">
                        Configuración del negocio → Cuentas de WhatsApp → elige tu cuenta. El ID aparece debajo del
                        nombre: son unos 15 números seguidos.
                    </p>
                </div>

                <div>
                    <p className="font-medium">Si al guardar dice que no se pudo</p>
                    <p className="mt-1 text-muted-foreground">
                        Es el permiso del token. En Meta Business Suite → Configuración del negocio → Usuarios →
                        Usuarios del sistema:
                    </p>
                    <ol className="mt-1 list-decimal space-y-1 pl-4 text-muted-foreground">
                        <li>
                            <span className="font-medium text-foreground">Agregar activos</span>: asigna la cuenta
                            de WhatsApp con control total.
                        </li>
                        <li>
                            <span className="font-medium text-foreground">Generar token</span>: elige la app con la
                            que funciona tu WhatsApp y marca <code className="text-xs">whatsapp_business_management</code>,{" "}
                            <code className="text-xs">whatsapp_business_messaging</code> y{" "}
                            <code className="text-xs">whatsapp_business_manage_events</code>.
                        </li>
                        <li>Pega ese token nuevo aquí arriba y guarda otra vez.</li>
                    </ol>
                </div>

                <div>
                    <p className="font-medium">¿Es obligatorio?</p>
                    <p className="mt-1 text-muted-foreground">
                        No. Si lo dejas vacío todo sigue funcionando igual: las citas y ventas se le avisan a Meta
                        como hasta ahora, solo que sin saber de qué anuncio vinieron. Lo puedes agregar o cambiar
                        cuando quieras.
                    </p>
                </div>
            </div>
        </PopoverContent>
    </Popover>
);
