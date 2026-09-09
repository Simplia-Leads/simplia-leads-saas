# Venta de Productos en el Chat

**SL-PMO-017 · v1.0 · 8 de septiembre de 2026**

Documento de investigación y decisión sobre vender **productos físicos** por el bot conversacional: qué haría falta, qué se puede y qué no, cómo se resuelve el inventario, y qué tendría que entregar cada negocio. Complementa SL-PMO-016 (cobros de servicios), que es su prerrequisito.

---

## 1. Resumen ejecutivo

### 1.1 Veredicto

| Pregunta | Respuesta |
|---|---|
| ¿Es posible vender productos por el bot? | **Sí**, pero condicionado. Ver la fila siguiente |
| ¿Cuál es el bloqueante real? | **El inventario. No la conversación.** Y no se resuelve leyendo una API |
| ¿Es un objetivo nuevo del bot? | **Sí.** A diferencia de los cobros de servicios, aquí la conversación cambia de forma |
| ¿Se puede hacer sin que el negocio tenga API? | **Sí, en modo degradado**, y hay que ser honesto sobre lo que eso significa |
| ¿Se recomienda construirlo ahora? | **No.** Primero SL-PMO-016. Ver sección 19 |
| ¿Hay una oportunidad de mercado real? | **Sí, y es notable.** Ver 1.4 |

### 1.2 El hallazgo central

**Una API de catálogo de solo lectura no puede manejar inventario.**

Si el negocio expone `GET /productos` devolviendo `stock: 5`, dos clientes leen 5 al mismo tiempo y ambos compran la última unidad. No es un caso raro: es el comportamiento normal de un sistema con dos usuarios simultáneos.

Esto no es una opinión de diseño. Es lo que hacen **todas** las plataformas de comercio serias:

| Plataforma | Mecanismo de reserva |
|---|---|
| **Shopify** | `reserveInventoryUntil` en la creación de pedidos borrador. Su estado `committed` **no es escribible** por API |
| **WooCommerce** | `reserve_stock_for_order($order, $minutes = 60)`, con ajuste "Retener stock (minutos)" |
| **VTEX** | Máquina de estados de reserva: autorizada, confirmada, reconocida, cancelada |

**El negocio tiene que exponer tres verbos —reservar, confirmar y liberar— no un `GET`.** Sin ellos, lo honesto es vender "catálogo conversacional sin garantía de stock", no "venta con inventario".

### 1.3 El segundo hallazgo, que es de arquitectura

**[VERIFICADO]** **Chatwoot no soporta los mensajes de catálogo ni de pedido de WhatsApp. Llegan vacíos: sin contenido y sin adjuntos.**

Está reportado en el repositorio de Chatwoot desde el 8 de diciembre de 2024, sigue abierto, sin respuesta de los mantenedores y sin propuesta de corrección. Su matriz oficial de funciones soportadas documenta tamaños, adjuntos y la regla de 24 horas, y **no menciona en absoluto** mensajes interactivos, de producto, de pedido ni formularios nativos.

**Consecuencia:** el carrito nativo de Meta es **invisible** para SimpliaLeads, porque todo el tráfico de WhatsApp pasa por Chatwoot. Un cliente podría armar un carrito, enviarlo, y el sistema recibiría un mensaje vacío.

**Y eso resulta ser una buena noticia**, porque la salida correcta a ese problema es la misma que resuelve el inventario: **el carrito lo tiene que llevar SimpliaLeads en su propia base de datos, no Meta.**

### 1.4 La oportunidad de mercado

**[VERIFICADO por revisión de la documentación pública de nueve competidores]** **Ninguno documenta reserva real de inventario.**

| Competidor | Qué hace de verdad |
|---|---|
| **Yalo** (México) | Comercio B2B empresarial real, pero para distribución a escala, no PyMEs de autoservicio |
| **Botmaker** (Argentina) | La integración de catálogo más concreta: importa desde Shopify, Magento y VTEX. **Pero no documenta que escriba el pedido de vuelta** |
| **Jelou** (Ecuador) | Monta sobre el catálogo de Meta, que no tiene stock |
| **Zenvia, Treble, Cliengo, Keybe, Leadsales, Mercately** | Leads, conversaciones y CRM. Catálogo como vitrina, no como inventario |

**Nadie ocupa el espacio de "una PyME con 60 referencias que no debe sobrevender".** Es una apertura real, y la sección 5 explica exactamente por qué está vacía: requiere una máquina de estados de reservas que nadie quiere construir.

### 1.5 El argumento comercial para hacerlo bien

**[VERIFICADO — Contentsquare, 2.000 consumidores, septiembre de 2026]** Tras una recomendación de inteligencia artificial que decepciona, solo el **3 % completa la compra** y el **23 % se va a un competidor**.

**Traducido: un bot que vende con confianza algo que no hay en stock es peor que no haber vendido nunca.** Ése es el argumento, comercial y no técnico, para construir reservas de verdad en lugar de un catálogo de escaparate.

---

## 2. Por qué productos no es lo mismo que servicios

En SL-PMO-016 el cobro es una compuerta que se inserta antes de un paso que ya existía. Aquí la conversación cambia de forma.

| Dimensión | Servicios con cobro | Productos |
|---|---|---|
| Ítems por conversación | **1** | **N**: carrito, "¿algo más?" |
| Precio | Fijo o por ficha | Por ítem, con descuentos e impuestos por línea |
| Disponibilidad | Cupo de agenda, que **ya existe en el producto** | **Stock externo que se mueve solo** |
| Entrega | El cliente va, o se agenda una reunión | Retiro, domicilio, envío nacional o internacional |
| Datos que hay que pedir | Nombre y contacto | Más dirección, ciudad, referencias, cobertura |
| Posventa | Asistencia | **Devoluciones, reembolsos, garantía, cambios** |
| Estado terminal | `cita_agendada` | **No hay cita. Hay un pedido** |
| Qué pasa si falla | El cliente reagenda | **Hay dinero cobrado y mercadería comprometida** |

Las tres filas decisivas son la disponibilidad, la entrega y la posventa. Ninguna existe en el modelo actual del bot.

**Conclusión: `objective = citas | reuniones | ventas`**, donde `ventas` es productos. Y **el módulo de Cobros de SL-PMO-016 lo comparten los tres**, así que construir servicios primero no es trabajo desechable: es el cimiento.

---

## 3. Investigación: qué ofrece Meta de verdad

### 3.1 Los mensajes de producto y sus límites

**[VERIFICADO]** El catálogo vive en el administrador comercial de Meta y se conecta a la cuenta de WhatsApp. Hay tres tipos de mensaje: producto único, multi-producto (con secciones), y mensaje de catálogo (abre la tienda completa).

**Límites verificados y contrastados en tres fuentes independientes de proveedores de la plataforma:**

| Límite | Valor |
|---|---|
| **Productos por mensaje multi-producto** | **30** |
| Secciones por plantilla multi-producto | 10 |
| Texto del cuerpo | 1.024 caracteres |
| Unidades por ítem en un carrito | 99 |
| Ítems distintos en un carrito | Sin límite |
| Tamaño del catálogo en WhatsApp | Sin límite duro; **~100 ítems recomendados** por experiencia de uso |
| Catálogos por cuenta de WhatsApp | **1** |
| API de lotes del catálogo | 5.000 ítems por lote, **100 peticiones por hora y catálogo** |
| Frecuencia de refresco del feed | Cada 24 h como mínimo; horaria disponible |

**El tope de 30 es la trampa operativa.** Se pueden tener 500 referencias pero solo mostrar 30 en un mensaje. Para una PyME con catálogo real eso obliga a **conversar para filtrar antes de mostrar**, que es exactamente lo que el sistema de recuperación aumentada por búsqueda que SimpliaLeads ya tiene hace hoy con su catálogo. El encaje es directo: conversar para acotar, y luego un multi-producto de treinta o menos.

### 3.2 Meta no maneja inventario

**[VERIFICADO]** El catálogo tiene un campo `availability` que acepta exactamente cinco valores: `in stock`, `out of stock`, `available for order`, `discontinued`, `preorder`.

> **Detalle que rompe integraciones:** **Meta usa espacios; Google usa guiones bajos** (`in_stock`). Enviar valores con el formato de Google hace que los productos se rechacen.

Meta **sí** hace cumplir el indicador en la capa de presentación: un producto marcado sin stock se muestra como no disponible, y si estaba en un carrito se retira mostrando un aviso al cliente.

**Pero eso es imposición visual de un indicador que nosotros empujamos, no gestión de inventario.** Concretamente, WhatsApp:

- **no** guarda una cantidad
- **no** descuenta nada al recibir un pedido
- **no** reserva ni retiene
- **no** tiene ningún control de concurrencia: dos clientes pueden enviar carritos por la última unidad simultáneamente y **ambos tendrán éxito**
- refleja el indicador con hasta 24 h de retraso, y el camino en tiempo real está topado a 100 peticiones por hora y catálogo

Y el precio que llega en el webhook del pedido es **el que vio el cliente**, no el que hay que cobrar sin revalidar.

**Conclusión: stock, reservas, prevención de sobreventa y validación de precio son cien por cien nuestro problema.** Meta aporta una superficie de exhibición y un mensaje.

El tope de 100 peticiones por hora significa además que **no se puede espejar un inventario que se mueve rápido en tiempo casi real**: el indicador irá con retraso, siempre.

### 3.3 Formularios nativos de WhatsApp

**[VERIFICADO]** Los formularios nativos son pantallas estructuradas que se renderizan dentro de WhatsApp. Hay dos clases: estáticos, y conectados a un servidor propio. **Para un pago que debe mostrar stock y totales en vivo hace falta el segundo.**

**Y el costo escondido está ahí.** Meta exige cifrado de extremo a extremo por encima de HTTPS:

- par de claves RSA de 2.048 bits, con **la clave pública firmada por número de teléfono**
- la clave de la petición se descifra con `RSA/ECB/OAEPWithSHA-256AndMGF1Padding`, obteniendo una clave AES de 128 bits
- el contenido se descifra con AES-GCM, **con la etiqueta de autenticación de 128 bits al final** del texto cifrado
- verificación de salud: la acción `ping` debe responder `{"data": {"status": "active"}}`

Piso de dispositivos: Android 6.0 o superior, iOS 12 o superior.

> ⚠️ **Advertencia práctica: no todos los proveedores de la plataforma soportan formularios con servidor.** Al menos uno lo declara explícitamente en su documentación. **Hay que verificarlo con el proveedor antes de diseñar sobre esto.**

### 3.4 Pago dentro de WhatsApp por país

**[VERIFICADO]**

| País | Estado |
|---|---|
| India | Sí, mediante la red de pagos inmediatos local |
| **Brasil** | Sí (Pix y boleto). **Las tarjetas se descontinuaron el 15 de enero de 2026** |
| Singapur | Solo pagos a negocios |
| México e Indonesia | **[NO VERIFICADO]** Afirmado solo por fuentes secundarias |
| **Ecuador** | **Nada. No hay pago dentro de WhatsApp** |
| Estados Unidos, Canadá, Europa | No disponible, sin fecha anunciada |

**Para Ecuador esto es decisivo:** no existe primitiva de pago en el chat. El pago tiene que ser un enlace externo o transferencia con comprobante, que es el patrón dominante en la región de todos modos y el que SL-PMO-016 ya diseña.

### 3.4-bis El carrito no existe en la Cloud API (verificado 2026-09-08)

**Tercera razón independiente para no depender del carrito nativo, y probablemente la más simple.**

Además de que Chatwoot no ve los mensajes de pedido (1.3) y de que Meta no gestiona inventario (3.2), se encontró que **los catálogos servidos a través de la Cloud API no muestran el icono de carrito en absoluto**. El carrito en el chat depende de la región *y* del camino de integración.

SimpliaLeads usa la Cloud API, a través de Chatwoot. **Así que el carrito nativo no es una función degradada para nosotros: no está.**

> **[NO VERIFICADO]** Este hallazgo proviene de documentación de proveedores de la plataforma, no de una página primaria de Meta. **Pero apunta en la misma dirección que los otros dos hallazgos**, y los tres son independientes entre sí. La decisión de llevar el carrito en Postgres (§9.3) queda respaldada tres veces, así que ya no depende de que este punto se confirme.

**Y sobre la incidencia de Chatwoot, reverificada hoy:** la incidencia 10560 **sigue abierta**, abierta el 8 de diciembre de 2024, con etiquetas `feature-request`, `channel/whatsapp`, `developers/api` e `integration/webhooks`, **sin ninguna respuesta de mantenedores, sin propuesta de corrección vinculada y sin hito asignado**. Nueve meses sin movimiento. No es razonable planificar sobre la expectativa de que se resuelva.

### 3.5 Lo que no se pudo verificar sobre Meta

> **[NO VERIFICADO]** **Si las funciones de catálogo y carrito están disponibles para una cuenta de WhatsApp registrada en Ecuador.** La lista de países que todo el mundo cita proviene de un anuncio de **2019** sobre la aplicación WhatsApp Business, **no sobre la API en la nube**, y está desactualizada. **Hay que probarlo con una cuenta ecuatoriana real antes de diseñar sobre catálogo nativo.**

> **[NO VERIFICADO]** **La estructura exacta del webhook de pedido.** Los nombres de campo coinciden en tres fuentes secundarias, pero no se pudo consultar la referencia primaria de Meta. **Hay que capturar un webhook real antes de escribir el analizador**, porque es exactamente la clase de error que ya costó tres días en este producto cuando cambió la profundidad de un campo del historial de chat y tres consumidores quedaron leyendo vacío sin ningún error visible.

---

## 4. Investigación: cómo se resuelve el inventario de verdad

### 4.1 Shopify, con detalle

**[VERIFICADO]** Ocho estados de inventario: `available`, `on_hand`, `incoming`, `committed`, `reserved`, `damaged`, `safety_stock`, `quality_control`.

De ésos, **`committed` y `on_hand` los gestiona Shopify y no son escribibles**. Es decir: incluso la plataforma más abierta del mercado **no deja que un tercero manipule el inventario comprometido**.

La reserva se hace en los pedidos borrador, con el parámetro `reserveInventoryUntil`. La documentación es explícita: por defecto **no se reserva nada**; hay que pedirlo.

**Su arquitectura interna es la parte más valiosa de esta investigación.** Shopify publicó cómo migraron las reservas de Redis a MySQL:

- Antes: contadores en Redis, inventario permanente en MySQL. *"Esas escrituras ocurrían en bases de datos distintas, así que no podían confirmarse juntas"*. Una caída entre ambas podía esconder inventario o vender dos veces la misma unidad.
- Ahora: todo en MySQL, atómico. En vez de un contador, **una fila por unidad reservable**, con `SELECT ... FOR UPDATE SKIP LOCKED` para que los compradores concurrentes bloqueen filas *distintas* en paralelo en lugar de pelearse por una sola.
- **El tiempo de vida es una fecha límite almacenada, no una expiración de clave.** Las reservas vencidas simplemente dejan de contar.
- Retención típica: **unos 10 minutos**.

**Ese último punto es el que hay que copiar literalmente:** significa que **nunca hace falta un proceso de limpieza para que el sistema sea correcto**. El barrido es higiene, no corrección. Es la misma idea que la regla RN-09 de SL-PMO-016.

### 4.2 VTEX

**[VERIFICADO]** Máquina de estados explícita, atada al estado del pedido:

| Estado | Significado |
|---|---|
| **Reserva autorizada** | Pedido creado. Unidad reservada. **Sujeta a expiración** |
| **Reserva confirmada** | Pago aprobado. **Ya no expira** |
| **Reserva reconocida** | El pedido pasó a manipulación de envío |
| **Cancelada** | Reserva cancelada, la unidad vuelve al stock |

La expiración es la suma del plazo de pago más el plazo de reserva de inventario.

**Salvedad importante:** VTEX **no descuenta inventario automáticamente**; los sistemas de gestión lo mantienen al día por API. Y cancelar *después* de iniciada la manipulación exige corrección manual de inventario.

### 4.3 WooCommerce

**[VERIFICADO]** La API más directamente copiable por lo simple:

```php
ReserveStock::reserve_stock_for_order( WC_Order $order, int $minutes = 60 )
ReserveStock::release_stock_for_order( WC_Order $order )
ReserveStock::get_reserved_stock( WC_Product $product, int $exclude_order_id )
```

Lanza excepción cuando no hay suficiente. El ajuste visible para el comerciante se llama "Retener stock (minutos)", **recomendado 60**, y vacío lo desactiva. Aplica solo a pedidos pendientes de pago.

### 4.4 Los patrones, nombrados

| Patrón | Qué es | Cuándo aplica aquí |
|---|---|---|
| **Reserva con tiempo de vida** | Se escribe una retención con fecha de expiración. Disponible = en mano menos retenciones vigentes | **El mecanismo central.** Entre "el cliente dijo que sí" y "el pago se confirmó" |
| **Bloqueo pesimista con `SKIP LOCKED`** | Una fila por unidad; los solicitantes concurrentes bloquean filas distintas | Referencias muy disputadas. **Este repositorio ya usa esa forma** en el motor de campañas |
| **Concurrencia optimista** | Se lee la versión, se escribe condicionalmente, se reintenta al conflictuar | Sincronizar stock desde el sistema del negocio, donde los conflictos son raros |
| **Saga orquestada** | Una transacción de negocio larga como secuencia de pasos locales, cada uno con su compensación | **El ciclo del pedido completo.** Orquestada, no coreografiada: se quiere un único lugar que conozca el estado |
| **Transacción compensatoria** | El inverso lógico de un paso completado | Liberar la reserva si falla el pago. Devolver si falla la entrega |
| **Claves de idempotencia** | Cada paso seguro de reejecutar | **Obligatorio.** El motor de n8n reejecuta desde el primer nodo tras una caída |

**Sobre las transacciones compensatorias hay una advertencia que la documentación de referencia hace explícita y que aquí es literal:** no son una reversión de base de datos. Son **una operación nueva**, son eventualmente consistentes, **pueden fallar ellas mismas**, y pueden ejecutarse más de una vez, así que cada paso debe ser idempotente.

**Y en este caso pueden fallar de forma permanente**, que es lo que hace este diseño difícil: el reembolso de PayPhone muere a las 20:00 del mismo día (sección 12).

### 4.5 Campos mínimos para crear un pedido real

Es útil verlos porque marcan cuántos datos hay que recoger.

**Shopify (pedido borrador):** líneas obligatorias con variante y cantidad; opcionalmente correo, dirección de envío y `reserveInventoryUntil`.

**VTEX (siete pasos):** simulación del carrito con identificador, cantidad, vendedor, país y código postal o coordenadas; datos del cliente con nombre, apellido, documento, tipo de documento y teléfono; dirección con calle, ciudad, provincia, país y código postal; información logística con el servicio elegido y su precio; datos de pago con sistema, valor y número de cuotas.

**La unión de ambos es el mínimo que una conversación tiene que recoger:** identidad, dirección entregable, servicio de envío elegido con su precio, líneas con cantidad, y método de pago con importe.

**Eso son muchos campos para un chat.** Y es precisamente el argumento para usar un formulario nativo de WhatsApp como superficie de recolección en lugar de ocho turnos de conversación.

---

## 5. El problema del stock, explicado

### 5.1 La carrera, con un ejemplo concreto

Una tienda tiene **1 unidad** de una referencia. Dos clientes conversan a la vez.

```
t=0s   Cliente A: "¿tienen la silla ergonómica negra?"
t=1s   Sistema  → GET /productos/SKU-001 → { stock: 1 }
t=1s   Bot a A  : "Sí, tenemos disponible. ¿Te la reservo?"

t=2s   Cliente B: "quiero la silla ergonómica negra"
t=3s   Sistema  → GET /productos/SKU-001 → { stock: 1 }   ← sigue diciendo 1
t=3s   Bot a B  : "Sí, tenemos disponible. ¿Te la reservo?"

t=20s  Cliente A paga.  ✓
t=45s  Cliente B paga.  ✓   ← el sistema aceptó dos pagos por una unidad
```

**Nadie hizo nada mal. El diseño está mal.** Leer no reserva. Entre la lectura y el cobro hay una ventana, y en esa ventana cabe otro cliente.

Y lo peor no es el error técnico: **es que ya hay dinero cobrado a dos personas por una cosa.** Una de ellas va a recibir una llamada incómoda, y el negocio queda expuesto a la obligación legal de devolver (sección 12.3).

### 5.2 Por qué "consultar otra vez antes de cobrar" no lo arregla

Es la primera solución que se propone y no funciona: solo hace la ventana más pequeña.

```
consulta → sigue habiendo 1 → cobrar
                            ↑
                    aquí cabe otro cliente
```

Cerrar la ventana requiere que **la lectura y la retención sean una sola operación atómica**. Eso es, literalmente, la definición de reservar.

### 5.3 Qué garantiza cada nivel de solución

| Solución | Garantiza | Sirve para |
|---|---|---|
| Leer stock | **Nada** | Informar, con la advertencia de que puede cambiar |
| Leer y volver a leer antes de cobrar | Nada. Ventana más corta | Reducir la frecuencia del problema, no eliminarlo |
| **Reserva con expiración** | **No sobrevender**, dentro del tiempo de vida | El mecanismo correcto |
| Reserva más confirmación atómica | No sobrevender y no perder ventas | Volumen alto o referencias disputadas |

### 5.4 Y el problema simétrico: el precio

El mismo razonamiento aplica al precio, y se olvida más a menudo.

El precio que el bot mencionó en el turno 3 puede no ser el precio del turno 12. Si la tienda cambió precios en medio, cobrar el viejo es una pérdida y cobrar el nuevo sin avisar es un incumplimiento de lo ofrecido.

**Regla: el precio se congela al reservar.** La reserva guarda el precio, y ése es el que se cobra. Si el negocio lo cambia, las reservas vivas conservan el suyo. Es lo mismo que hace el snapshot de cuenta bancaria en SL-PMO-016.

---

## 6. Contrato de la API del negocio

Ésta es la sección que se le entrega al cliente. Existe también como documento independiente, `docs/cobros/CONTRATO_API_NEGOCIO_PRODUCTOS.md`, para poder compartirla sin el resto.

### 6.1 Principio

**El negocio expone; SimpliaLeads consume.** No se le pide adaptarse a un formato nuestro más allá de lo mínimo: si su respuesta trae más campos de los que necesitamos, **los ignoramos**. Si le faltan los obligatorios, no se puede operar en modo con inventario.

### 6.2 Autenticación y forma general

| Aspecto | Requisito |
|---|---|
| Transporte | HTTPS obligatorio. TLS 1.2 o superior |
| Autenticación | Cabecera `Authorization: Bearer <token>`. El token lo emite el negocio y se guarda en el almacén cifrado por organización |
| Formato | JSON, `Content-Type: application/json`, codificación UTF-8 |
| Versionado | En la ruta: `/v1/...`. **Obligatorio.** Sin versión, cualquier cambio del negocio nos rompe sin avisar |
| Zona horaria | Todas las marcas de tiempo en ISO 8601 **con desplazamiento explícito**: `2026-09-08T14:30:00-05:00`. Nunca hora local sin zona |
| Moneda | Código ISO 4217 de tres letras: `USD`, `COP`, `PEN` |
| **Importes** | **Enteros en la unidad mínima** (centavos). `1550` son 15,50. **Nunca decimales** |
| Límite de peticiones | Se declara. Si no se declara, asumimos 60 por minuto y lo respetamos |
| Tiempo de espera | Debe responder en menos de 3 s. Más allá degradamos (7.3) |

**La regla de los importes no es un capricho.** El dinero en coma flotante acumula errores de redondeo que después nadie sabe explicar, y en una factura eso es un problema contable.

### 6.3 Consultar catálogo

```
GET /v1/productos?updated_since=2026-09-08T00:00:00-05:00&page=1&page_size=100
```

Respuesta:

```json
{
  "items": [
    {
      "sku": "SKU-001",
      "name": "Silla ergonómica negra",
      "category": "Muebles de oficina",
      "price_cents": 15550,
      "currency": "USD",
      "available": true,
      "stock": 12,
      "description": "Respaldo de malla, altura regulable, apoyabrazos ajustables.",
      "images": ["https://ejemplo.com/img/silla-001.jpg"],
      "attributes": { "color": "negro", "material": "malla" },
      "variant_of": null,
      "tax_rate_bps": 1500,
      "weight_grams": 12500,
      "updated_at": "2026-09-08T09:12:00-05:00"
    }
  ],
  "page": 1,
  "page_size": 100,
  "total": 1,
  "has_more": false
}
```

### 6.4 Campos: obligatorios, opcionales e ignorados

**Obligatorios.** Sin ellos no se puede operar:

| Campo | Tipo | Por qué es obligatorio |
|---|---|---|
| `sku` | string, único, estable | Es la clave. **Si cambia entre consultas, todo se rompe** |
| `name` | string | Es lo que el bot le dice al cliente |
| `price_cents` | entero > 0 | Es lo que se cobra |
| `currency` | ISO 4217 | Sin ella el importe es ambiguo |
| `available` | booleano | Decisión de si se puede ofrecer |

**Obligatorios solo en modo con inventario:**

| Campo | Tipo | Por qué |
|---|---|---|
| `stock` | entero >= 0 | Cantidad disponible |
| `updated_at` | ISO 8601 con zona | Detectar datos rancios |

**Opcionales, pero cada uno mejora la conversación:**

| Campo | Qué aporta |
|---|---|
| `category` | Agrupar y filtrar. **Con más de 30 referencias es casi imprescindible** por el tope de Meta (3.1) |
| `description` | Alimenta la búsqueda semántica. Sin ella el bot solo puede emparejar por nombre |
| `images` | El cliente compra con los ojos |
| `attributes` | Talla, color, material. Habilita variantes |
| `variant_of` | El `sku` del producto padre. Sin esto, las variantes son productos sueltos |
| `tax_rate_bps` | Impuesto en puntos base (1500 = 15 %). Sin él, se asume el del país |
| `weight_grams` | Calcular envío |
| `min_order_quantity` | Venta por mayor |

**Ignorados:** cualquier otro campo. **No hay que limpiar la respuesta antes de dárnosla.** Es deliberado: pedirle a un negocio que transforme su salida es la causa más común de que una integración no se haga nunca.

### 6.5 Consultar un producto

```
GET /v1/productos/{sku}
```

Devuelve un solo objeto con la misma forma. **Debe reflejar el stock en el momento de la consulta**, no una caché de horas.

### 6.6 Errores

Forma única para todos:

```json
{
  "error": {
    "code": "SKU_NOT_FOUND",
    "message": "No existe el producto solicitado",
    "details": { "sku": "SKU-999" }
  }
}
```

| Código HTTP | Cuándo | Qué hacemos |
|---|---|---|
| 200 | Todo bien | Continuar |
| 400 | Petición mal formada | Registrar y alertar al negocio. **Error nuestro** |
| 401 / 403 | Token inválido o revocado | Desactivar el modo con inventario y alertar |
| 404 | El `sku` no existe | Tratar como no disponible |
| 409 | Conflicto de reserva | Ver 7.2 |
| 422 | Datos inválidos | Registrar y alertar |
| 429 | Demasiadas peticiones | Reintentar con espera creciente, respetando `Retry-After` |
| 5xx | Fallo del negocio | Reintentar 3 veces, luego degradar (7.3) |

**El código de error debe ser una cadena estable**, no un número que cambie de significado entre versiones.

---

## 7. Los tres verbos

### 7.1 Reservar

```
POST /v1/reservas
Idempotency-Key: 8f14e45f-ea45-4b12-9f2a-3c1d5e7a9b01

{
  "reservation_id": "8f14e45f-ea45-4b12-9f2a-3c1d5e7a9b01",
  "expires_at": "2026-09-08T15:00:00-05:00",
  "items": [ { "sku": "SKU-001", "quantity": 2 } ]
}
```

Respuesta correcta:

```json
{
  "reservation_id": "8f14e45f-ea45-4b12-9f2a-3c1d5e7a9b01",
  "status": "reserved",
  "expires_at": "2026-09-08T15:00:00-05:00",
  "items": [
    { "sku": "SKU-001", "quantity": 2, "price_cents": 15550, "currency": "USD" }
  ]
}
```

Semántica exigida:

1. **Atómica.** Todas las líneas o ninguna. Una reserva parcial es peor que un rechazo, porque deja al cliente con medio pedido y al negocio con stock retenido sin venta.
2. **Idempotente por `reservation_id`.** Repetir la misma petición devuelve la misma reserva, **no crea una segunda**.
3. **Devuelve el precio congelado** (sección 5.4).
4. **Respeta `expires_at`.** Si el negocio no puede sostener el tiempo pedido, devuelve el que sí puede y nosotros nos ajustamos.
5. **Si no hay stock, responde 409** con el detalle de qué falta y cuánto hay.

### 7.2 Confirmar

```
POST /v1/reservas/{reservation_id}/confirmar
Idempotency-Key: <la misma>

{ "order_reference": "SL-000123", "paid_at": "2026-09-08T14:52:00-05:00" }
```

Convierte la reserva en descuento definitivo de inventario. Debe ser **idempotente**: confirmar dos veces no descuenta dos veces.

**El caso peor y cómo se maneja:** si la reserva ya expiró y llega la confirmación —porque el pago se aprobó tarde—, el negocio responde 409. **En ese momento hay dinero cobrado y no hay mercadería.** El sistema abre un incidente y escala a un humano de inmediato. No se resuelve solo, y pretender lo contrario sería peor. Ver caso 24 de la sección 10.

### 7.3 Liberar

```
POST /v1/reservas/{reservation_id}/liberar
Idempotency-Key: <la misma>

{ "reason": "payment_expired" }
```

Devuelve el stock. Idempotente. Motivos: `payment_expired`, `payment_failed`, `customer_canceled`, `system_error`.

### 7.4 Qué hace SimpliaLeads si el negocio implementa mal los verbos

Esto importa: no se puede asumir que la implementación del cliente será correcta.

| Fallo del negocio | Cómo lo detectamos | Qué hacemos |
|---|---|---|
| Reservar no es idempotente | Dos reservas con la misma clave | Alerta al negocio. **No reintentar** la reserva: es peor duplicar que fallar |
| Reservar es parcial pese al contrato | Faltan líneas en la respuesta | Liberar de inmediato y tratar como sin stock |
| Confirmar descuenta dos veces | No lo podemos detectar desde fuera | **Se documenta como riesgo del negocio.** Nuestra clave de idempotencia es la única defensa |
| Liberar no libera | El stock no vuelve | Alerta. **No lo podemos arreglar** |
| `expires_at` no se respeta | El stock desaparece antes de tiempo | Se detecta al confirmar. Se degrada el negocio a modo sin inventario y se avisa |
| El `sku` cambió entre consultas | Un `sku` conocido devuelve 404 | Resincronización completa del catálogo y alerta. **Es el fallo más destructivo** |

**El último merece énfasis: si los identificadores no son estables, nada funciona**, y hay que decírselo al negocio en la primera conversación, no cuando ya vendió mal.

### 7.5 Tiempo de vida recomendado

| Escenario | Tiempo |
|---|---|
| Pago con link | **15 min**, alineado con la validez del formulario de la pasarela |
| Transferencia con comprobante | **60 min**, tiempo real de hacer una transferencia |
| Referencia muy disputada | **10 min**, el valor que usa Shopify |

**El tiempo de vida de la reserva debe ser mayor que el tiempo esperado de pago y menor que la paciencia del negocio con su stock bloqueado.** Es un ajuste comercial, no técnico, y por eso es configurable.

---

## 8. Modo degradado: el negocio sin API

**La mayoría de las PyMEs no tiene API y no la va a tener.** Ignorarlo dejaría el módulo sin mercado; fingir que funciona igual sería deshonesto. Hay una tercera vía.

### 8.1 Qué se ofrece

Catálogo manual, usando la tabla de fichas de catálogo que **ya existe** en el producto, con las descripciones y la búsqueda semántica que ya funcionan.

**Sin garantía de stock.**

### 8.2 Cómo cambia la conversación

El bot **no afirma disponibilidad**. La diferencia es concreta:

| Modo | Lo que dice el bot |
|---|---|
| Con inventario | "Sí, tenemos 3 disponibles. Te reservo una por 15 minutos." |
| **Degradado** | "Tenemos ese producto en catálogo. **Confirmo disponibilidad con la tienda y te aviso**, ¿te parece?" |

Y en el momento del pago:

| Modo | Antes de cobrar |
|---|---|
| Con inventario | Cobra: el stock está reservado |
| **Degradado** | **Avisa: "sujeto a confirmación de disponibilidad"**, y el negocio confirma antes de que se cobre, o se cobra con derecho explícito a devolución inmediata |

### 8.3 Qué riesgo asume el negocio, dicho por escrito

Al activar el modo degradado, el negocio acepta explícitamente:

1. El bot puede ofrecer algo agotado.
2. La confirmación de disponibilidad es **manual y suya**.
3. Si cobró y no tiene, **la obligación de devolver es suya** (sección 12.3).

**No es letra pequeña. Es una casilla que hay que marcar**, con el texto visible, igual que la política de devolución en SL-PMO-016.

### 8.4 Por qué esto es defendible y no una excusa

Volviendo al dato del 3 % y el 23 % (sección 1.5): el daño no lo causa vender sin garantía de stock, **lo causa prometer certeza que no se tiene**. Un bot que dice "confirmo y te aviso" gestiona la expectativa; uno que dice "sí, tengo" y luego no, la rompe.

**El modo degradado es honesto. Un catálogo que finge tener inventario no lo es.**

### 8.5 El camino de salida

Si el negocio crece y quiere garantía, implementa los tres verbos y cambia de modo **sin migrar datos**: las fichas manuales se mantienen como respaldo cuando su API no responde.

---

## 9. Flujo conversacional

### 9.1 El recorrido completo

```
1. Descubrimiento     "¿tienen sillas de oficina?"
                      → búsqueda semántica sobre el catálogo (YA EXISTE)
2. Acotamiento        "¿de qué color? ¿con apoyabrazos?"
                      → filtra hasta <= 30 resultados (tope de Meta, 3.1)
3. Presentación       lista de productos con precio
4. Selección          "quiero la negra"
                      → RESERVA (7.1). Precio congelado
5. "¿Algo más?"       ← EL PASO QUE DEFINE PRODUCTOS
   ├─ sí  → volver a 1, se acumula en el carrito
   └─ no  → continuar
6. Entrega            retiro / domicilio / envío  → datos según el caso (sección 10)
7. Total desglosado   subtotal + impuestos + envío = TOTAL
                      ← RN-03 de SL-PMO-016: el total completo ANTES de pedir pagar
8. Método de pago     → módulo de Cobros de SL-PMO-016, sin cambios
9. Pago               → espera, con la reserva viva
10. Confirmación      → CONFIRMAR la reserva (7.2) → pedido creado
11. Facturación       → datos después del pago (sección 15)
12. Seguimiento       → estados del pedido hasta la entrega
```

**Los pasos 1 a 3 ya existen** en el producto: el catálogo, su índice en el prompt y la búsqueda semántica están construidos y en producción desde agosto de 2026. Lo nuevo empieza en el paso 4.

### 9.2 El paso 5 es el que define productos

En servicios no existe. Aquí es el centro, y tiene tres reglas que no son obvias:

1. **Se pregunta explícitamente, no se adivina.** Un bot que asume que terminó pierde ventas; uno que asume que sigue resulta insistente.
2. **Se resume el carrito antes de preguntar.** "Llevas la silla negra por USD 155,50. ¿Deseas algo más?" El cliente necesita ver lo acumulado para decidir.
3. **Cada ítem añadido reserva por separado, con su propia expiración.** No se reserva el carrito completo al final: si el cliente tarda diez minutos eligiendo el segundo producto, el primero ya se le fue.

Ese tercer punto es el que hace que el paso 5 sea difícil, y la razón de que el tiempo de vida de la reserva tenga que ser generoso.

### 9.3 Por qué no se usa el carrito nativo de Meta

**Dos razones independientes, cada una suficiente:**

1. **Chatwoot no lo ve** (sección 1.3). El mensaje de pedido llega vacío. Es un impedimento absoluto mientras el tráfico pase por Chatwoot.
2. **No reserva nada** (sección 3.2). Aunque lo viéramos, sería un carrito sin garantía de stock, y habría que reconstruir la reserva por nuestra cuenta de todos modos.

**Decisión: el carrito vive en Postgres.** Se usa el catálogo de Meta solo para *exhibición* (mensajes de producto de hasta 30 ítems, alimentados por el acotamiento conversacional), y el estado lo lleva SimpliaLeads.

Beneficio adicional: **funciona igual en Telegram y en el widget web**, que no tienen carrito nativo. Atarse al carrito de Meta habría dejado productos como una función exclusiva de WhatsApp.

### 9.4 Cuándo conviene un formulario nativo

Los pasos 6 y 7 piden muchos datos (sección 4.5). Hay dos formas:

| Vía | Ventaja | Costo |
|---|---|---|
| **Conversación** (8+ turnos) | Cero desarrollo nuevo. Funciona en todos los canales | Fricción alta. El abandono crece con cada turno |
| **Formulario nativo** | Una pantalla, validación en el momento | Cifrado de extremo a extremo, clave firmada por número, **solo WhatsApp**, y puede que el proveedor no lo soporte (3.3) |

**Recomendación:** empezar con conversación, e introducir el formulario nativo solo si se mide abandono alto en el paso de dirección. Es la parte más cara de construir y la que más depende de terceros.

---

## 10. Casos de uso

Sesenta y dos casos. Los de pago puro no se repiten: están en SL-PMO-016, sección 8. Aquí van los específicos de productos. Los **★** son los que más se olvidan.

### 10.1 Descubrimiento y catálogo

| # | Caso | Comportamiento |
|---|---|---|
| 1 | Pregunta por algo que no vende | Se dice que no y se ofrece lo más cercano de la misma categoría |
| 2 | Pregunta vagamente ("algo para la oficina") | Se acota con preguntas antes de mostrar |
| 3 | Pide algo con más de 30 coincidencias | **Se acota primero**, nunca se muestra una lista truncada sin avisar (3.1) |
| 4 | Pide "todo el catálogo" | Se ofrece por categorías. Un volcado de 500 ítems es inútil |
| 5 ★ | El catálogo tiene el `sku` pero no descripción | La búsqueda semántica degrada a emparejar por nombre. **Funciona peor y hay que decirlo al negocio** |
| 6 | Pregunta por un producto descontinuado | No disponible, con alternativas |
| 7 ★ | El negocio cambió el `sku` de un producto | **El fallo más destructivo** (7.4). Resincronización y alerta |
| 8 | Pide un producto por foto | No se soporta en v1. Se pide describirlo |
| 9 | Pregunta el precio y nada más | Se responde y **no se presiona**. Preguntar precio no es intención de compra |

### 10.2 Stock

| # | Caso | Comportamiento |
|---|---|---|
| 10 ★ | **Dos clientes por la última unidad** | El primero que llega al paso 4 reserva. El segundo ve "no disponible" **antes de pagar** |
| 11 | Pide más unidades de las que hay | Se ofrece la cantidad disponible. **No se reserva parcialmente sin decirlo** |
| 12 ★ | Se agota mientras elige el segundo producto | La reserva del primero lo protege. Ésa es la razón de reservar por ítem (9.2) |
| 13 | Abandona con reserva activa | Expira sola y el stock vuelve. **Sin proceso de limpieza necesario** (4.1) |
| 14 ★ | **Paga y el stock ya no está** | Confirmar devuelve 409. **Incidente inmediato a humano.** Ver 10.7 |
| 15 | La API del negocio dice que hay pero no hay | No lo podemos detectar. Se descubre al entregar. **Riesgo del negocio** (7.4) |
| 16 | Stock negativo en la respuesta | Se trata como cero y se alerta: indica un problema en su sistema |
| 17 | En modo degradado, pide algo agotado | El bot **no afirma disponibilidad**. Confirmación manual del negocio (8.2) |

### 10.3 Precio

| # | Caso | Comportamiento |
|---|---|---|
| 18 ★ | **Cambia el precio entre la consulta y el pago** | Se cobra **el precio congelado en la reserva** (5.4) |
| 19 | Cambia el precio y la reserva expiró | Precio nuevo, avisando del cambio |
| 20 | Pide descuento | El bot **no negocia**. Ofrece cupón si existe, o traspaso a humano |
| 21 | Cupón válido | Se aplica al total y se muestra desglosado |
| 22 | Cupón vencido o inválido | Se dice el motivo. No se aplica en silencio |
| 23 | No alcanza la compra mínima | Se informa cuánto falta antes de pedir pagar |
| 24 | El precio de la API viene con decimales | **Se rechaza la respuesta y se alerta.** El contrato exige enteros (6.2) |

### 10.4 Carrito

| # | Caso | Comportamiento |
|---|---|---|
| 25 | Añade varios productos | Se acumula. Reserva independiente por ítem |
| 26 | Quiere quitar un ítem | Se libera esa reserva. El resto sigue |
| 27 | Cambia la cantidad | Se libera y se vuelve a reservar con la nueva. **No se ajusta la reserva existente**: es más simple y más seguro |
| 28 | Vacía el carrito | Se liberan todas las reservas |
| 29 ★ | Añade el mismo producto dos veces | Se suma cantidad en una sola línea, no dos líneas iguales |
| 30 | Pide variantes distintas del mismo producto | Son `sku` distintos. Dos líneas, correcto |
| 31 ★ | El carrito supera el stock total entre variantes | Cada `sku` tiene su stock. **No se agrega entre variantes** |
| 32 | Deja el carrito y vuelve a los 10 minutos | Reservas expiradas. Se revalida y se avisa de lo que ya no está |

### 10.5 Entrega

| # | Caso | Comportamiento |
|---|---|---|
| 33 | Retiro en local | Se piden solo los datos de contacto. Se indica sede y horario |
| 34 | Domicilio en zona cubierta | Dirección, ciudad, referencias. Costo de envío al total |
| 35 ★ | **Domicilio fuera de cobertura** | Se dice **antes de cobrar**, y se ofrece retiro o envío |
| 36 | Envío nacional | Provincia, código postal si aplica, costo por peso |
| 37 | Envío internacional | **No en v1.** Aduanas, impuestos y plazos son otro proyecto |
| 38 ★ | Dirección incompleta o ambigua | Se piden referencias. **No se cobra un envío que no se puede entregar** |
| 39 | Dirección correcta, cliente ausente | Fuera del alcance del software. Lo gestiona la logística del negocio |
| 40 | Pide cambiar la dirección tras pagar | Se permite si el pedido no salió. Si salió, a humano |
| 41 | Varios productos con distinto plazo de entrega | Se informan los dos plazos y se pregunta si acepta entrega parcial |
| 42 | Producto muy pesado o voluminoso | `weight_grams` alimenta el costo. Sin ese dato, se pide cotizar a un humano |

### 10.6 Pedido y pago

Los casos de pago están en SL-PMO-016 §8. Aquí solo lo específico de productos.

| # | Caso | Comportamiento |
|---|---|---|
| 43 | Paga y todo confirma bien | Confirmar reserva, crear pedido, comprobante, seguimiento |
| 44 ★ | Pago aprobado y confirmar da 409 | **El caso peor.** Ver 10.7 |
| 45 | Paga parcial | El pedido no avanza. Las reservas siguen vivas hasta expirar |
| 46 ★ | **Pedido duplicado** | La clave de idempotencia por reserva lo evita. Sin ella, se cobra y reserva dos veces |
| 47 | Cancela después de pagar, antes de despachar | Devolución más liberar reservas |
| 48 | Cancela después de despachar | Devolución sujeta a la logística inversa (sección 12) |

### 10.7 El caso peor, desarrollado

**Pagó y al confirmar la reserva el negocio responde 409: la reserva expiró y el stock se fue.**

Hay dinero cobrado y no hay mercadería. **No se resuelve solo, y pretender lo contrario sería peor que admitirlo.**

Secuencia obligatoria:

1. **No se marca el pedido como confirmado.** Estado `fulfillment_blocked`.
2. Se abre un **incidente** con prioridad alta y se notifica al negocio de inmediato por sus correos configurados.
3. **El bot informa al cliente con honestidad**, sin inventar: hubo un problema con la disponibilidad, su pago está registrado, y alguien lo contacta.
4. **Se marca la casilla `agente`**, silenciando al bot para esa conversación. Es un caso humano.
5. El negocio decide: reponer y entregar con retraso, sustituir con acuerdo del cliente, o devolver.
6. Si devuelve, **se aplica la sección 12** con sus restricciones reales.

**Cómo se reduce la frecuencia:** tiempo de vida generoso (7.5), revalidar antes de emitir el cobro, y **preferir métodos de pago con confirmación inmediata** cuando el producto es de stock bajo. Un pago por transferencia con revisión humana de 24 h y una reserva de 15 minutos son incompatibles: si el negocio vende referencias escasas, el link de pago no es una preferencia, es un requisito.

### 10.8 Devoluciones

| # | Caso | Comportamiento |
|---|---|---|
| 49 | Devolución total dentro del plazo legal | Autorización, logística inversa, inspección, reembolso |
| 50 ★ | Devolución parcial de un pedido de varios ítems | Reembolso proporcional. **PayPhone no soporta parciales** (12.2) |
| 51 | Producto defectuoso | Ruta prioritaria. El costo del envío inverso es del negocio |
| 52 | Producto correcto, el cliente cambió de opinión | Según política, dentro del plazo legal |
| 53 ★ | Quiere cambio por otro producto | **Es una devolución más una venta nueva**, no una operación. Modelarlo como una sola cosa lleva a inventario mal contado |
| 54 | Devuelve fuera de plazo | Se rechaza citando el plazo que se le informó al comprar |
| 55 ★ | Devuelve y el reembolso por API ya no es posible | **El caso normal** (12.2). Transferencia manual registrada |
| 56 | El producto vuelve dañado | Inspección. Puede haber reembolso parcial. Decisión humana |
| 57 | Devuelve y el stock ya se reasignó | El reingreso incrementa stock. Lo hace el negocio, no nosotros |

### 10.9 Fallos de la API del negocio

| # | Caso | Comportamiento |
|---|---|---|
| 58 | API caída al consultar catálogo | **Se degrada al catálogo manual** (sección 8), no se corta la conversación |
| 59 | API caída al reservar | **No se puede prometer stock.** Se avisa y se pasa a confirmación manual |
| 60 ★ | API caída al confirmar, con pago hecho | Reintentos con espera creciente. Si persiste, caso 10.7 |
| 61 | API lenta (más de 3 s) | Se degrada tras el tiempo de espera. **Un bot que tarda 10 s en responder ya perdió** |
| 62 ★ | API que responde datos inconsistentes | Validación de forma en la entrada. Se rechaza y se alerta. **Nunca se propaga un dato inválido al cliente** |

---

## 11. Reglas de negocio

Numeradas desde RP para no confundirlas con las RN de SL-PMO-016, que siguen aplicando todas.

### 11.1 Inventario

**RP-01 — Nunca se afirma disponibilidad sin reserva confirmada.** En modo degradado el bot dice "confirmo y te aviso".
*Si se rompe:* se vende lo que no hay, con el costo del 3 % / 23 % de la sección 1.5.

**RP-02 — Reservar es atómico: todas las líneas o ninguna.**

**RP-03 — Reservar, confirmar y liberar son idempotentes.**
*Por qué:* el motor de flujos reejecuta desde el primer nodo tras una caída.

**RP-04 — La disponibilidad es stock menos reservas vigentes.** Una reserva vencida deja de contar sin necesidad de limpieza.

**RP-05 — Cada ítem del carrito reserva por separado, con su propia expiración.**

**RP-06 — El stock no se agrega entre variantes.** Cada `sku` es independiente.

**RP-07 — Un `sku` desconocido se trata como no disponible, nunca como error del cliente.**

### 11.2 Precio

**RP-08 — El precio se congela al reservar y ése es el que se cobra.**

**RP-09 — El precio de la API debe venir en enteros. Con decimales se rechaza la respuesta.**
*Por qué:* coma flotante en dinero es error contable acumulativo.

**RP-10 — El total completo, con impuestos y envío, se muestra antes de pedir pagar.** Hereda RN-03.

**RP-11 — El bot no negocia precios.** Aplica cupones existentes o traspasa a un humano.

### 11.3 Carrito

**RP-12 — Se pregunta explícitamente "¿algo más?".** No se adivina el final.

**RP-13 — Se resume el carrito antes de cada pregunta de continuación.**

**RP-14 — Cambiar cantidad libera y vuelve a reservar.** No se ajusta la reserva existente.

### 11.4 Entrega

**RP-15 — La cobertura se verifica antes de cobrar, nunca después.**

**RP-16 — Sin dirección suficiente no se cobra un envío.**

**RP-17 — Envío internacional está fuera del alcance de la v1** y el bot lo dice explícitamente.

### 11.5 Pedido

**RP-18 — Confirmar la reserva ocurre después de confirmar el pago, jamás antes.**

**RP-19 — Si confirmar falla habiendo pago, el pedido queda bloqueado y escala a humano de inmediato.** Nunca se marca entregable.

**RP-20 — Un cambio de producto es una devolución más una venta nueva**, no una sola operación.

### 11.6 Degradación

**RP-21 — Si la API del negocio no responde, se degrada al catálogo manual; no se corta la conversación.**

**RP-22 — Se degrada a los 3 segundos.**

**RP-23 — Nunca se propaga al cliente un dato que no pasó la validación de forma.**

---

## 12. Devoluciones y reembolsos

Es la sección con más restricciones externas y la que más condiciona si productos es viable.

### 12.1 El ciclo completo

```
solicitud → autorización → logística inversa → recepción
   → inspección → decisión → reembolso → reingreso a inventario
```

**Y la regla que gobierna todo: el chat es canal de notificación, no sistema de registro.**

La literatura operativa identifica el fallo repetidamente: *cuando la autorización de devolución, la recepción en bodega y la aprobación del reembolso viven en herramientas distintas sin una referencia compartida, se genera trabajo manual de reconciliación y es más difícil detectar desvíos de política.*

**El chat empeora eso por defecto**, porque la conversación *se siente* como el registro y no lo es. La devolución tiene que ser **una fila con máquina de estados y una referencia compartida**, y WhatsApp emite avisos contra esa fila. Es exactamente la postura que el producto ya adoptó con los tickets de soporte: el ticket es el registro, WhatsApp solo un punto de entrada.

### 12.2 Lo que las pasarelas permiten de verdad

**PayPhone [VERIFICADO]**

```
POST https://pay.payphonetodoesposible.com/api/Reverse
Authorization: Bearer <token>
{ "id": 33107661 }
```

Tres restricciones que definen el producto:

1. **Solo el mismo día, hasta las 20:00 hora de Ecuador.** Después, imposible por API.
2. **No hay reembolsos parciales.** Solo reversión total.
3. **El token que creó la transacción debe ser el que la reversa.** Con credenciales por negocio, hay que resolver el mismo token, igual que ya se hace con las otras credenciales por organización.

**Kushki [VERIFICADO]** — mucho mejor:

```
DELETE /v1/charges/{ticketNumber}
Private-Merchant-Id: <...>
```

| | Anulación | Reembolso |
|---|---|---|
| Ventana | Mismo día | Después de la ventana de anulación |
| Efecto | Se retira del estado de cuenta, importe completo e inmediato | Se procesa aparte |
| Plazo | Inmediato | **7 días hábiles de proceso, hasta 20 en aparecer** |

**Reembolsos parciales: soportados por API en tarjeta de crédito.** Varios parciales sobre un mismo cargo, mientras la suma no exceda el original. Débito requiere proceso manual. Plazo para solicitar: **90 a 120 días**.

**Conclusión operativa: si los reembolsos parciales importan —y en productos importan mucho, porque devolver 1 de 3 ítems es normal— Kushki es materialmente mejor que PayPhone.** Es un argumento para recomendarla en negocios de producto, y debe decirse en la venta.

### 12.3 La ley ecuatoriana, que gana sobre lo anterior

**[VERIFICADO — Ley Orgánica de Defensa del Consumidor, Art. 45]** Quien adquiere bienes o servicios **por cualquier medio**, incluida la venta a distancia y electrónica, tiene derecho a devolver o cambiar dentro de **quince días hábiles** desde la recepción, si la naturaleza del bien lo permite y su estado no ha cambiado.

Dos consecuencias con dientes:

1. **Está prohibido entregar nota de crédito o bienes compensatorios en lugar del dinero pagado.** Ofrecer "saldo a favor" en vez de devolver **es ilegal**.
2. El proveedor que no devuelve el importe se expone a una multa de **al menos USD 120**, además de la obligación de reparar, reponer o devolver.

Las acciones civiles prescriben a los **doce meses**.

**Y aquí está el choque que define el diseño:**

| | Plazo |
|---|---|
| Lo que la ley le da al consumidor | **15 días hábiles** |
| Lo que PayPhone permite por API | **hasta las 20:00 del mismo día** |

**Para prácticamente cualquier devolución real, el camino por API ya está cerrado.**

**Por tanto: el reembolso manual es el camino NORMAL, no la excepción.** El modelo de datos lo refleja con un campo explícito de método de reembolso (`api_reversal` o `manual_transfer`) en lugar de fingir que la API siempre funciona.

Y **nunca** se construye "saldo a favor" como remedio por defecto para Ecuador.

### 12.4 Expectativa del cliente

**[VERIFICADO]** El **85 %** de los compradores espera el reembolso en menos de una semana y el **45 %** en menos de tres días, mientras que la mayoría de las marcas tarda **9 o 10 días** desde la recepción de la devolución.

Con reembolso manual y una transferencia que alguien tiene que hacer a mano, ese plazo se alarga. **Conviene que el negocio lo sepa antes de activar productos**, porque la queja no va a llegarle al software.

---

## 13. Base de datos

Prefijo `lead_order_` para no confundir con nada existente, misma disciplina que en SL-PMO-016 §11.1.

### 13.1 Las tablas

| Tabla | Contenido |
|---|---|
| `organization_product_settings` | Modo (con inventario o degradado), URL base de la API, versión, tiempo de vida de reserva, política de envío y devolución, umbral de compra mínima |
| `lead_orders` | El pedido: organización, conversación, contacto, estado, moneda, subtotal, impuestos, envío, total, modo de entrega, dirección, intención de pago asociada |
| `lead_order_lines` | Una fila por línea: `sku`, nombre congelado, cantidad, precio unitario congelado, impuesto, identificador de reserva |
| `lead_stock_reservations` | Reserva: `sku`, cantidad, `expires_at`, estado, precio congelado, respuesta cruda del negocio |
| `lead_order_events` | Auditoría de solo inserción de cada transición |
| `lead_order_returns` | Devolución: líneas afectadas, motivo, estado, método de reembolso, importe |

### 13.2 Estados del pedido

```
draft → cart_open → awaiting_payment → paid
                                        ├─→ confirmed → fulfilling → delivered
                                        └─→ fulfillment_blocked   ← el caso 10.7
delivered → return_requested → returned → refunded
cualquiera antes de paid → abandoned | canceled
```

**`fulfillment_blocked` es un estado de primera clase, no un error.** Representa "hay dinero y no hay mercadería", y necesita nombre propio porque necesita tratamiento propio.

### 13.3 El detalle que importa en las reservas

```sql
create table public.lead_stock_reservations (
    id                  uuid primary key default gen_random_uuid(),
    organization_id     uuid not null references public.organizations(id) on delete cascade,
    lead_order_id       uuid references public.lead_orders(id) on delete cascade,
    sku                 text    not null,
    quantity            integer not null check (quantity > 0),
    unit_price_cents    integer not null check (unit_price_cents >= 0),  -- CONGELADO
    currency            text    not null,
    expires_at          timestamptz not null,
    status              text not null default 'reserved'
        check (status in ('reserved','confirmed','released','expired','failed')),
    provider_payload    jsonb,
    created_at          timestamptz not null default now()
);

-- La disponibilidad se calcula así, y por eso una reserva vencida
-- deja de contar SIN necesidad de ningun proceso de limpieza:
--
--   disponible(sku) = stock_del_negocio(sku)
--                     - sum(quantity) where status = 'reserved'
--                                       and expires_at > now()
--
-- El barrido de expiracion es higiene, no correccion. Es el diseño de Shopify.
create index lead_stock_reservations_active_idx
    on public.lead_stock_reservations (organization_id, sku)
    where status = 'reserved';
```

**El comentario en el esquema es deliberado.** Sin él, alguien va a "arreglar" la consulta de disponibilidad quitando el filtro de expiración, o va a asumir que el barrido es obligatorio para que el sistema sea correcto.

### 13.4 Purgado y archivado

Las seis tablas entran en el purgado del negocio y en la prueba automática que lo vigila, con las mismas consecuencias que en SL-PMO-016 §11.8.

`lead_orders` es candidata a archivarse en el esquema histórico, siguiendo el patrón que ya existe: columna de marca de cambio, disparador, índice único por organización, y alta en la lista de tablas de origen del proceso de archivado.

---

## 14. Dónde encaja: el tercer objetivo

### 14.1 La decisión

**`objective = citas | reuniones | ventas`.** Productos es `ventas`.

**Por qué aquí sí es un objetivo y en cobros de servicios no:** en servicios el pago no cambia lo que el bot hace, solo cuándo puede confirmar. Aquí el estado terminal es distinto (un pedido, no una cita), hay carrito, hay entrega y hay posventa. Es otra conversación.

### 14.2 Qué comparte y qué no

| Componente | Se comparte |
|---|---|
| Módulo de Cobros completo (SL-PMO-016) | **Sí, íntegro** |
| Catálogo y búsqueda semántica | **Sí, ya existe** |
| Árbol de preguntas filtro | Sí, para acotar |
| Aviso legal, estilo, horarios, interruptor del bot | Sí |
| Etiquetas y atributos de Chatwoot | Sí, más los propios de pedido |
| Agenda, sedes, cupos | **No.** No hay cita |
| Plantillas de confirmación de cita | **No.** Se sustituyen por las de pedido |

### 14.3 La refactorización previa, que es obligatoria

**No se puede añadir un tercer objetivo sin arreglar antes el booleano.**

Hoy el objetivo se expresa como `isAppointments: boolean` y eso carga toda la generación del prompt. Un tercer valor lo rompe en unos veinte sitios: la rama principal del compilador y sus catorce bifurcaciones internas, el clasificador de plantillas, la construcción de su configuración, el bloque del árbol de preguntas, las guardas de navegación del asistente de configuración, y el mapa de webhooks.

**Convertir ese booleano en una unión discriminada de tres valores es el primer trabajo mecánico, y hay que hacerlo entero antes de escribir nada de productos.** Hacerlo a medias deja el sistema en un estado donde `!isAppointments` significa "reuniones o ventas", que es exactamente la clase de ambigüedad que produce errores silenciosos.

Las pruebas de paridad que ya existen (clasificador, compilación de prompt de reuniones, claves de bloques, árbol de preguntas, capturas, catálogo) son la red de seguridad de esa refactorización y van a fallar ruidosamente, que es lo que se quiere.

### 14.4 El tercer flujo de n8n

Un tercer flujo de unos 160 nodos. **Y hay que decir con claridad que esto es el mayor costo de mantenimiento del proyecto**: los dos flujos actuales ya divergen entre sí, con el mismo nodo devolviendo estructuras distintas según el flujo. Un tercero triplica cada corrección futura.

**Mitigación recomendada:** que el flujo de ventas se **genere desde un script** desde el primer día, como el de campañas y el de errores técnicos, en lugar de construirse a mano en el lienzo. Eso lo hace reproducible y versionable, y evita que herede la deriva de los otros dos.

---

## 15. Facturación de productos

Todo lo de SL-PMO-016 §15 aplica. Lo específico:

### 15.1 Líneas de detalle

Una factura de productos necesita, por línea: descripción, cantidad, precio unitario, descuento, impuesto y total. La generación de PDF actual construye líneas con una forma fija pensada para el modelo de suscripción de Simplia; **hay que generalizarla para líneas arbitrarias**.

### 15.2 Impuestos por línea

Distintos productos pueden tener distinta tasa. El campo `tax_rate_bps` del contrato (6.4) existe para eso. Sin él, se aplica la tasa del país.

**El total debe cuadrar exactamente**: suma de líneas más impuestos igual al total cobrado. La validación de identidad de totales que ya existe en el modelo de facturación debe extenderse a líneas múltiples.

### 15.3 Notas de crédito

**En productos son obligatorias, no opcionales.** Una devolución parcial exige una nota de crédito por el importe devuelto. Es el mecanismo legal para corregir un documento emitido, y no se puede sustituir editando la factura.

Y recordando la sección 12.3: **la nota de crédito corrige un documento, no reemplaza la devolución del dinero.** Son dos cosas distintas y en Ecuador confundirlas es ilegal.

### 15.4 Envío en la factura

El costo de envío es una línea más, con su propio tratamiento fiscal, que **varía por país**. Se resuelve con la tabla de reglas por país de SL-PMO-016 §16.2.

---

## 16. Cambios en el dashboard y en la aplicación

Todo lo de SL-PMO-016 §13 aplica. Lo adicional:

### 16.1 Pestaña nueva "Pedidos"

Separada de "Cobros", porque son cosas distintas: un cobro es dinero, un pedido es mercadería y logística. Un negocio de productos usa las dos; uno de servicios solo Cobros.

Secciones: **Por preparar** (`confirmed`) · **En camino** (`fulfilling`) · **Bloqueados** (`fulfillment_blocked`, primero y destacado) · **Devoluciones** · **Historial**.

**"Bloqueados" va destacado y arriba** porque cada fila es un cliente que pagó y no tiene su producto. Es lo más urgente que puede haber en esa pantalla.

### 16.2 Inventario: qué se muestra y qué no

**No se construye un módulo de inventario.** El inventario es del negocio y su sistema es la fuente de verdad.

Sí se muestra: **reservas activas** (qué está retenido y hasta cuándo) y **salud de la API** (última consulta correcta, tasa de error, latencia media).

**La salud de la API es la pantalla más útil de las dos**, porque cuando las ventas caen sin explicación, lo primero que hay que descartar es que su propia API esté fallando.

### 16.3 Reportes

Columnas nuevas: número de pedido, ítems, unidades, subtotal, envío, impuestos, total, estado de entrega.

**Y aplica la misma advertencia de los seis sitios** de SL-PMO-016 §13.8, incluidos los dos del servidor. Con productos son más columnas, así que el riesgo de que alguna quede solo en el frontend es mayor.

### 16.4 Activar y desactivar productos

Todo lo de SL-PMO-016 §14 aplica, más:

| Situación | Qué se hace |
|---|---|
| Desactivar con reservas activas | **Se liberan todas.** Retener stock de un módulo apagado no tiene sentido |
| Desactivar con pedidos pagados sin entregar | **Se honran completos.** La pestaña Pedidos sigue visible hasta cerrarlos |
| Desactivar con devoluciones en curso | Se mantienen abiertas hasta resolverse |
| Cambiar de modo con inventario a degradado | Las reservas activas se honran; las nuevas no reservan |
| Cambiar de degradado a con inventario | Efecto inmediato para conversaciones nuevas |
| Revocar el token de la API | Degradación automática a catálogo manual, con alerta |

---

## 17. Riesgos

| # | Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|---|
| RP-R01 | **El negocio no implementa los tres verbos** | **Muy alta** | Alto | Modo degradado honesto (sección 8) |
| RP-R02 | **Se vende algo agotado** | Media | **Muy alto** | Reservas. En degradado, no afirmar disponibilidad |
| RP-R03 | **Pago hecho y confirmar falla** | Media | **Muy alto** | Estado propio, incidente, humano (10.7) |
| RP-R04 | El `sku` cambia y se descuadra todo | Media | Alto | Validación y resincronización. **Advertir al negocio desde el principio** |
| RP-R05 | Reembolso imposible por API | **Certeza** | Medio | Camino manual como el normal (12.3) |
| RP-R06 | Catálogo o carrito no disponible en Ecuador | **[NO VERIFICADO]** | Medio | El carrito propio no depende de Meta. **Por eso es la decisión correcta** |
| RP-R07 | El tercer flujo de n8n multiplica el mantenimiento | **Alta** | Alto | Generarlo desde script (14.4) |
| RP-R08 | La refactorización del booleano se hace a medias | Media | Alto | Hacerla completa antes, con las pruebas de paridad como red |
| RP-R09 | Fricción del formulario nativo o el proveedor no lo soporta | Media | Medio | Empezar conversacional (9.4) |
| RP-R10 | Se promete inventario en la venta y no se puede cumplir | **Alta** | **Muy alto** | **Guion comercial explícito** sobre qué exige el modo con inventario |

**RP-R10 es un riesgo comercial, no técnico, y es el más probable de todos.** Vender "el bot maneja tu inventario" a un negocio que no puede exponer los tres verbos genera un cliente insatisfecho de forma garantizada.

---

## 18. Limitaciones y lo que no se pudo verificar

### 18.1 No verificado

| # | Qué | Impacto si sale mal | Quién lo resuelve |
|---|---|---|---|
| 1 | **Catálogo y carrito en una cuenta de WhatsApp ecuatoriana** (3.5) | **Bajo, y bajó tras la investigación del 8-sep**: el carrito no existe en la Cloud API (3.4-bis), así que el carrito propio no era una alternativa, era la única vía | Prueba de campo con cuenta real |
| 2 | **Estructura real del webhook de pedido** (3.5) | Bajo si no se usa el carrito nativo | Capturar un webhook real |
| 3 | Ruta exacta de la API de configuración comercial | Bajo | Documentación del proveedor |
| 4 | Tope de secciones en multi-producto no plantilla | Bajo | Prueba |
| 5 | **Si algún competidor sí reserva stock** (1.4) | Cambia el argumento competitivo | Prueba de sus productos |
| 6 | Duración máxima de `reserveInventoryUntil` en Shopify | Bajo | Solo relevante si se integra Shopify directamente |
| 7 | Si el proveedor de la plataforma soporta formularios con servidor | Medio | Preguntarle directamente |

Aplican además todos los no verificados de SL-PMO-016 §19, en especial **el bloqueante regulatorio de 19.1**, que condiciona cualquier cobro.

### 18.2 Limitaciones conscientes de una v1 de productos

| Limitación | Por qué |
|---|---|
| **Sin envío internacional** | Aduanas, impuestos y plazos son otro proyecto |
| **Sin módulo de inventario propio** | El inventario es del negocio (16.2) |
| **Sin gestión de logística inversa** | Se registra la devolución; el transporte lo opera el negocio |
| **Sin reembolso parcial salvo con Kushki** | Restricción de la pasarela (12.2) |
| **Sin carrito nativo de Meta** | Chatwoot no lo ve (1.3) |
| **Sin catálogo con más de ~100 ítems en WhatsApp** | Recomendación de Meta por experiencia de uso |
| **Sin productos digitales o descargables** | Entrega distinta, sin logística. Es otro caso |
| **Sin suscripciones de producto** | Requiere cobro recurrente, que no está resuelto |

### 18.3 Supuestos que conviene discutir

1. **Los negocios de producto tendrán API.** Si en la práctica ninguno la tiene, el modo con inventario no se usa nunca y el módulo es un catálogo conversacional. **Conviene validarlo con tres clientes reales antes de construir.**
2. **El carrito propio es mejor que el nativo.** Sostenido por dos razones independientes (9.3), pero si Chatwoot corrigiera su limitación habría que reevaluarlo.
3. **Los clientes aceptarán dar dirección por chat.** Si el abandono en ese paso es alto, hace falta el formulario nativo y el costo sube.
4. **Un tiempo de vida de reserva de 15 a 60 minutos es aceptable.** Con referencias muy escasas puede ser demasiado para el negocio.
5. **Las devoluciones serán poco frecuentes.** Si no lo son, la carga manual de reembolsos se vuelve el cuello de botella.

---

## 19. Recomendación de secuencia

**No construir productos ahora.** Orden recomendado:

| Orden | Qué | Por qué antes |
|---|---|---|
| **1** | **SL-PMO-016 completo** | Es el cimiento. Sin cobros no hay venta |
| **2** | **Consulta legal** (SL-PMO-016 §19.1) | Bloquea todo cobro |
| **3** | Validar con 3 clientes reales si pueden exponer los tres verbos | **Si ninguno puede, el alcance cambia por completo** |
| **4** | Refactorizar el booleano a unión de tres (14.3) | No se puede añadir el objetivo sin esto |
| **5** | Reservas y contrato de API, con un negocio piloto | Es el corazón del riesgo |
| **6** | Carrito y flujo conversacional | Depende de 5 |
| **7** | Entrega y logística | Depende de 6 |
| **8** | Devoluciones | Puede ir después del primer envío real |
| **9** | Tercer flujo de n8n, generado por script | Lo último: consume todo lo anterior |

**El paso 3 es el más importante y el más barato.** Tres conversaciones con clientes reales pueden ahorrar meses de construir un modo que nadie va a poder usar.

---

## 20. Métricas de éxito

### 20.1 Principales

| Métrica | Qué diagnostica |
|---|---|
| Conversión de conversación a pedido | Salud del embudo |
| Valor medio del pedido | Si el paso "¿algo más?" funciona |
| Ítems por pedido | Igual |
| **Tasa de sobreventa** | **Cero es el objetivo. Cualquier valor distinto es un fallo grave** |
| Pedidos bloqueados | Frecuencia del caso 10.7 |
| Tasa de expiración de reservas | Si el tiempo de vida está bien calibrado |

### 20.2 Salud de la integración

| Métrica | Umbral de alarma |
|---|---|
| Disponibilidad de la API del negocio | Menos del 99 % |
| Latencia media | Más de 1,5 s |
| Tasa de degradación a catálogo manual | Más del 5 % |
| Fallos al confirmar reserva | Cualquiera con pago hecho |
| Divergencias detectadas de `sku` | Cualquiera |

### 20.3 Contra-métricas

| Contra-métrica | Señal |
|---|---|
| Abandono en el paso de dirección | Hace falta formulario nativo |
| Tasa de devolución | Se está vendiendo mal, o el catálogo describe mal |
| Devoluciones por "no era lo que esperaba" | Descripciones o imágenes insuficientes |
| Tiempo hasta el reembolso | La carga manual es insostenible |
| Traspasos a humano en la compra | El bot no basta para este catálogo |

---

## 21. Fuentes

**Meta y WhatsApp**
- Catálogos, visión general: https://developers.facebook.com/documentation/business-messaging/whatsapp/catalogs/catalogs-overview/
- Mensajes de producto: https://developers.facebook.com/documentation/business-messaging/whatsapp/catalogs/product-messages/
- Formularios nativos, implementación del servidor: https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/implementingyourflowendpoint
- API de configuración comercial: https://developers.facebook.com/documentation/business-messaging/whatsapp/reference/whatsapp-business-phone-number/commerce-settings-api
- Pagos en Brasil: https://developers.facebook.com/documentation/business-messaging/whatsapp/payments/payments-br/overview/
- Especificación del feed de catálogo: https://productfeedspec.com/platforms/meta-catalog

**Chatwoot**
- Incidencia 10560, mensajes de WhatsApp no soportados: https://github.com/chatwoot/chatwoot/issues/10560
- Funciones soportadas por canal: https://developers.chatwoot.com/self-hosted/supported-features

**Inventario y plataformas de comercio**
- Shopify, estados y cantidades de inventario: https://shopify.dev/docs/apps/build/orders-fulfillment/inventory-management-apps/manage-quantities-states
- Shopify, creación de pedidos borrador: https://shopify.dev/docs/api/admin-graphql/latest/mutations/draftOrderCreate
- Shopify, migración de reservas de Redis a MySQL: https://www.hellointerview.com/learn/system-design/in-the-wild/shopify-inventory-reservations
- VTEX, cómo funciona la reserva: https://help.vtex.com/en/docs/tutorials/how-does-reservation-work
- VTEX, creación de pedido con la API de checkout: https://developers.vtex.com/docs/guides/creating-a-regular-order-with-the-checkout-api
- WooCommerce, clase ReserveStock: https://woocommerce.github.io/code-reference/classes/Automattic-WooCommerce-Checkout-Helpers-ReserveStock.html

**Patrones de sistemas distribuidos**
- Transacción compensatoria: https://learn.microsoft.com/en-us/azure/architecture/patterns/compensating-transaction
- Saga: https://learn.microsoft.com/en-us/azure/architecture/patterns/saga
- Saga, catálogo de microservicios: https://microservices.io/patterns/data/saga.html

**Competencia**
- Yalo: https://www.yalo.ai/
- Botmaker, catálogo y comercio electrónico: https://help.botmaker.com/es/help/2811324407183432698
- Jelou Retail: https://retail.jelou.ai/
- Auronix: https://www.auronix.com/productos/auronix/bots

**Pagos y devoluciones**
- PayPhone, API Reverse: https://docs.payphone.app/api-reverse
- Kushki, devoluciones y anulaciones: https://docs.kushki.com/cl/card-payments/refunds/manage-voids-and-refunds/

**Legal**
- Ley Orgánica de Defensa del Consumidor (Ecuador): https://www.dpe.gob.ec/lotaip/pdfenero/JURIDICO/a2/a2_ley_org_defen_consum.pdf
- Derecho de devolución en 15 días, Ecuador: https://www.eldiario.ec/negocios/compraste-algo-y-ya-no-te-gusto-en-ecuador-hay-una-ley-que-te-da-15-dias-para-arrepentirte-y-proceder-con-la-devolucion-02042026/

**Evidencia independiente**
- Baymard Institute, abandono de carrito: https://baymard.com/blog/ecommerce-checkout-usability-report-and-benchmark
- Contentsquare, abandono tras experiencia deficiente con IA: https://ppc.land/bad-websites-lose-23-of-ai-referred-shoppers-to-rivals-contentsquare-finds/
- Logística inversa: https://www.shopify.com/enterprise/blog/reverse-logistics

---

## 22. Control del documento

| Control | Valor |
|---|---|
| Código y versión | SL-PMO-017 · v1.0 |
| Fecha | 8 de septiembre de 2026 |
| Estado | **Investigación y diseño. No implementado. No recomendado para ahora** |
| Audiencia | Dirección, Producto, Tecnología, Operaciones, Legal |
| Prerrequisito | **SL-PMO-016 completo y en producción** |
| Bloqueante para avanzar | Validar con 3 clientes reales si pueden exponer los tres verbos (§19, paso 3) |
| Próxima revisión | Al cerrar SL-PMO-016, y si Chatwoot resuelve su incidencia 10560 |
