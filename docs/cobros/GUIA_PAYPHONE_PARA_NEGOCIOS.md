# Guía: crear una aplicación de PayPhone para Cobros

**v1.0 · 9 de septiembre de 2026**

Documento paso a paso para crear una aplicación en el portal de PayPhone Developers y obtener las credenciales (`storeId` + token) que el módulo de Cobros necesita. Sirve para dos audiencias distintas, con un solo cambio entre ellas:

- **Uso interno de Simplia**, para probar el módulo antes de liberarlo a clientes reales.
- **Un negocio real**, cuando active links de pago en `/integraciones → Cobros`. La única diferencia: el negocio hace estos mismos pasos **en su propia cuenta de PayPhone Developers**, la que abrió al registrarse como comercio con su propio RUC — nunca en la cuenta de Simplia.

El diseño completo de por qué esto hace falta está en `docs/business/SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0.md`, sección 5.10.

---

## 1. Antes de empezar: qué app usar y cuál no

**Nunca reutilices una aplicación que ya esté procesando pagos reales de otra cosa.** Si tu cuenta de PayPhone ya tiene una aplicación en producción (por ejemplo, la que cobra las suscripciones de SimpliaLeads a sus propios clientes), **no la toques**. Crea una nueva, separada, específica para Cobros.

Por qué importa: mezclar tráfico de prueba con una app de producción activa arriesga confundir reportes, y si algo sale mal en la integración nueva, no debe poder afectar un flujo de cobro que ya funciona.

---

## 2. Crear la aplicación

En el portal de PayPhone Developers (`Configuración` en el menú lateral), botón **"+ Agregar"** en la barra superior. Se abre el formulario "Crear Aplicación".

| Campo | Qué poner | Por qué |
|---|---|---|
| **Seleccione un archivo de imagen** *(obligatorio)* | Cualquier PNG o JPG cuadrado, menos de 2 MB, sin logo de un tercero | Solo es la miniatura en el listado de aplicaciones de tu cuenta. No afecta nada técnico. Puedes usar tu propio logo o un cuadrado de color liso |
| **Nombre(s)** *(obligatorio)* | Un nombre que la distinga claramente de cualquier otra app, por ejemplo `<Negocio> - Cobros` | Vas a tener más de una aplicación en la lista. Un nombre ambiguo es la forma más fácil de tomar la credencial equivocada meses después |
| **Descripción** *(obligatorio)* | Un texto simple, ejemplo: *"Aplicación para el módulo de Cobros de SimpliaLeads: genera links de pago para que los clientes finales paguen dentro de una conversación de WhatsApp."* | Solo tiene que explicar para qué es. No hay formato especial |
| **Plataforma Desarrollo** *(obligatorio)* | Cualquiera; por ejemplo, **Java** | El backend de SimpliaLeads corre en funciones de borde de Supabase (Deno, que es TypeScript), y la lista de PayPhone no ofrece JavaScript, Node.js ni Deno: solo .Net, Android, iOS, Java, PHP, Prestashop, Python, Virtual Mart y WordPress (revisado el 2026-12-10). Es un campo informativo para PayPhone y no cambia nada de cómo funciona la integración |
| **Tipo de Aplicación** *(obligatorio)* | **Api** | El módulo de Cobros llama a la API de PayPhone desde el servidor para crear links de pago — no es una página web que el cliente visita y que PayPhone opera directamente. La opción "Web" corresponde al Botón de Pago con redirección, que es un producto distinto |
| **Categorías** *(obligatorio)* | La más cercana a **Tecnología / Software / SaaS**, según lo que ofrezca el desplegable | Descriptivo, no afecta la integración |

Botón **"Guardar"**.

---

## 3. Poner la aplicación en modo Prueba, si vas a probar antes de ir en serio

Arriba a la derecha del panel de la aplicación hay un interruptor **Producción / Prueba**. Si es la primera vez que se va a usar, déjalo en **Prueba** hasta confirmar que todo funciona.

> ⚠️ **No confirmado con PayPhone:** no está verificado qué garantiza exactamente el modo "Prueba" — si es un entorno aislado donde no se mueve dinero real, o solo una etiqueta de reporte dentro de la misma cuenta. Antes de mover una transacción real bajo este modo, confírmalo con soporte de PayPhone o su documentación oficial. No lo des por sentado solo porque el interruptor existe.

Cuando el negocio (o Simplia) esté listo para cobrar de verdad, se pasa el mismo interruptor a **Producción**.

---

## 4. Obtener las credenciales

Dentro de la aplicación recién creada, pestaña **"Credenciales"**. Ahí aparecen el `storeId` (identificador de sucursal) y el token de autorización que el módulo de Cobros necesita.

**Estas credenciales son las que se pegan en `/integraciones → Cobros → PayPhone`**, nunca las de ninguna otra aplicación.

---

## 5. Qué NO hacer

- **No reutilizar el `storeId`/token de una aplicación que ya procesa otro cobro en producción.** Cada integración nueva merece su propia aplicación, aunque sea de la misma cuenta de PayPhone.
- **No pegar estas credenciales en ningún chat, documento compartido o repositorio de código.** Van directo al almacén cifrado por organización (`organization_integration_secrets`), nunca a texto plano en ningún otro lugar.
- **No asumir que "modo Prueba" es gratis o sin riesgo sin haberlo confirmado con PayPhone.**

---

## 6. Para un negocio real: la única diferencia

Todo lo anterior es idéntico. La única diferencia es **de quién es la cuenta**: un negocio real hace estos pasos en su propia cuenta de PayPhone Developers, abierta cuando se registró como comercio con su propio RUC y su propia cuenta bancaria de destino — nunca dentro de la cuenta de Simplia. El dinero que ese negocio cobre a sus clientes finales llega a **su** cuenta bancaria, no a la de Simplia. Ver SL-PMO-016, regla RN-01.

---

## Control del documento

| Control | Valor |
|---|---|
| Versión | v1.0 |
| Fecha | 9 de septiembre de 2026 |
| Estado | Guía operativa. Verificada contra el flujo real del portal de PayPhone Developers |
| Documento de diseño relacionado | `docs/business/SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0.md` §5.10 |
| Pendiente de confirmar | Qué garantiza exactamente el modo "Prueba" de PayPhone (sección 3) |
