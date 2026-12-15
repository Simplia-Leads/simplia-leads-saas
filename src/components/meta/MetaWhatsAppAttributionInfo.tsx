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
                        Para ayudar a Meta a relacionar una cita o venta con el anuncio que llevó a la persona a
                        escribirte por WhatsApp. La relación depende también de que Meta reciba los datos del clic.
                    </p>
                </div>

                <div className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Ejemplo:</span> si una persona llega desde un
                    anuncio que abre WhatsApp y luego agenda, Meta puede atribuir esa cita al anuncio cuando conserva
                    el identificador del clic. No todas las conversaciones tendrán esa información.
                </div>

                <div>
                    <p className="font-medium">¿De dónde lo saco?</p>
                    <p className="mt-1 text-muted-foreground">
                        Es el ID de la cuenta de WhatsApp Business (WABA) donde registraste tu número. No es el
                        número telefónico ni el ID del portafolio empresarial. En Meta Business Suite:
                    </p>
                    <p className="mt-1 text-muted-foreground">
                        Configuración del negocio → Cuentas → Cuentas de WhatsApp → elige tu cuenta. Copia el ID
                        que aparece debajo del nombre.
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
                            de WhatsApp con control total, además de la cuenta publicitaria y el conjunto de datos.
                        </li>
                        <li>
                            <span className="font-medium text-foreground">Generar token</span>: con WhatsApp son{" "}
                            <span className="font-medium text-foreground">6 permisos</span> en total —{" "}
                            <code className="text-xs">ads_read</code>, <code className="text-xs">ads_management</code>,{" "}
                            <code className="text-xs">business_management</code>,{" "}
                            <code className="text-xs">whatsapp_business_management</code>,{" "}
                            <code className="text-xs">whatsapp_business_manage_events</code> y{" "}
                            <code className="text-xs">whatsapp_business_messaging</code> (este último recomendado, no
                            obligatorio). La lista completa está en «Ver qué permisos usa».
                        </li>
                        <li>
                            Pega ese token nuevo en <span className="font-medium text-foreground">«Tu conexión con
                            Meta»</span> y guarda otra vez.
                        </li>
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
