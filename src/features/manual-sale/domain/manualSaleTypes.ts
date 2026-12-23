import type { MetaCapiSaleOrigin } from "@/domain/meta/metaCapiConfig";

export interface ManualSaleFormValues {
    nombre_completo: string;
    cedula?: string;
    celular?: string;
    fecha_monto_operacion: string;
    monto_operacion: string;
    agencia?: string;
    /**
     * Obligatorio (decisión del dueño, 2026-12-15): cada venta va al Historial de su responsable. En el formulario es el
     * `user_id` que eligió el desplegable; en el Excel, lo que escribió la persona (grupo, nombre, correo o «grupo ·
     * nombre · correo»), y `resolveResponsible` lo convierte en una persona del equipo.
     */
    responsable: string;
    // Donde se concreto la venta. Obligatorio: es lo que Meta recibe como origen del evento.
    sale_origin: MetaCapiSaleOrigin | "";
}
