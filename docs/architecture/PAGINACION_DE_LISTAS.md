# Paginación de listas — regla global de la app

| Campo | Valor |
|---|---|
| Documento | Regla de paginación de listas y tablas |
| Versión | 1.2 |
| Fecha | 2026-12-29 |
| Estado | 🟢 Vigente |
| Decisión del dueño | 2026-11-26: «no cargar toda la información y que no se vaya así mucho de scroll… esta lógica debe ser una regla global en el sistema de la app en todas las cosas, secciones de dashboard, ayuda, ajustes, etc.» |

## La regla

**Ninguna lista cuyo tamaño crece con el uso se pinta completa.** Se muestran 20 filas y el resto queda en
páginas. No hay scroll infinito: el usuario tiene que poder decir «estaba en la página 3».

Las piezas ya existen y son las únicas que se usan:

- `src/lib/windowedList.ts` → `buildWindowedListState(items, page)`, con `WINDOWED_LIST_PAGE_SIZE = 20`.
  Devuelve `visibleItems` y todo lo que necesita el pie: total, página actual, rango mostrado y si se puede
  avanzar o retroceder.
- `src/shared/ui/dashboard/TablePaginationControls.tsx` → el pie: «Mostrando 21-40 de 137» más los cuatro
  botones (primera, anterior, siguiente, última). Con una sola página oculta la navegación y deja solo el
  contador; con la lista vacía no pinta nada.
- **Contra el servidor**, en el mismo archivo: `serverPageOffset(page)` da el `offset` de la consulta
  (`limit`/`offset`, con `count: 'exact'`), y `buildServerPageState(total, page)` arma el mismo `pageState` con el
  total que devuelve. Si el total baja y la página ya no existe, la pantalla pasa a la última. Lo usa
  `ActivityLogSection.tsx`.

```tsx
const [page, setPage] = useState(1);
const windowed = buildWindowedListState(rows, page);
// …
{windowed.visibleItems.map(...)}
<TablePaginationControls pageState={windowed} onPageChange={setPage} />
```

**Al cambiar un filtro hay que volver a la página 1** (`useEffect(() => setPage(1), [filtros])`), o el usuario
se queda en una página que ya no existe y ve una lista vacía sobre datos que sí tiene.

## Qué NO se pagina

- **Un resumen «top N» deliberado.** «Las 10 organizaciones con más deuda» o «los 6 motivos de descarte más
  frecuentes» no son listas recortadas: son la métrica. Se dejan como están.
- **Una lista acotada por naturaleza.** Las líneas de una factura, los 22 videos del Centro de Ayuda, las
  preguntas frecuentes, los responsables de un equipo: no crecen sin techo.
- **Lo que alimenta una gráfica o una exportación.** Una serie recortada miente. En
  `HistoricalTrendLayer.tsx` se pagina **solo la tabla**; las gráficas y el CSV siguen recibiendo
  `aggregatedData` completo. Ese es el patrón cuando los dos cuelgan del mismo dato.
- **Lo que pagina contra el servidor.** `ActivityLogSection.tsx` (`/ajustes/actividad`) pide 20 filas con
  `limit`/`offset` y usa `buildServerPageState`: no se envuelve además con `buildWindowedListState`.

## Dónde está aplicada hoy

| Pantalla | Lista | Por qué crece |
|---|---|---|
| Conversaciones | Listado de conversaciones | Todas las conversaciones del negocio |
| Seguimiento | Cola de Trabajo Diaria, Citas Agendadas | Todos los leads en seguimiento humano |
| Seguimiento | **Leads por atender** | 30 días de leads esperando a una persona |
| Seguimiento | **Dónde se quedan los leads** y el detalle de cada número | Una fila por pregunta del árbol; el detalle, una por lead |
| Calidad | Tabla de leads con score | Todos los leads del rango |
| Tendencias | Detalle de series históricas | Una fila por día del rango (un año son 365) |
| Ajustes → Facturación | **Detalle de SQLs calificados** | Un plan Scale son 450 SQLs al mes |
| Ayuda → Soporte | **Mis solicitudes** | Los tickets se acumulan para siempre |
| Ajustes → Actividad | **Registro de acciones**, un tema por módulo | Cada acción del equipo, para siempre. Pagina contra el servidor (2026-12-28) y cambiar de tema vuelve a la página 1 |
| Campañas → WhatsApp y chats | **No contactar** | Cada número que pide no ser contactado |
| Campañas → Correo | **No contactar por correo** | Cada baja desde un correo |

Las cuatro primeras en negrita se agregaron el 2026-11-26 y las dos de Campañas el 2026-12-28; las demás ya
seguían la regla.

## Lecturas del servidor: completas y en orden fijo

Paginar la pantalla no sirve si la lectura ya vino recortada. **PostgREST devuelve como máximo 1000 filas por
petición (`max_rows`, igual en los dos entornos) y no avisa de que recortó.** Y con un orden con empates, una fila
del borde de dos páginas sale dos veces o ninguna. Tres reglas, que vigila `tests/features/postgrestReads.test.mjs`
leyendo el código con el parser de TypeScript (`scripts/lib/postgrest-reads.mjs`):

1. **Todo `.range(` termina su orden en una llave única** de lo que lee (`UNIQUE_KEYS` de la prueba), en `src/` y en
   `supabase/functions/`. Una fecha sola no sirve: un Excel entra en un solo `insert` con la misma hora, y varios
   mensajes comparten el mismo segundo.
2. **Lo que se lee completo va por `readAllPages`** (`src/infrastructure/supabase/readAllPages.ts`; copia exacta en
   `supabase/functions/_shared/read-all-pages.ts`). En `src/` no hay bucles de paginación escritos a mano.
   `readAllPages` rechaza una página de más de 1000 filas, porque volvería recortada y parecería la última.
3. **Lo que el navegador lee sin límite es algo que no crece** (`BOUNDED_BY_NATURE`, cada uno con su motivo), sea
   una tabla o una función SQL que devuelve filas, que también se cortan en 1000. Una lectura nueva sin límite
   hace fallar la prueba hasta que alguien decida: `readAllPages`, páginas de la pantalla, o la lista con su motivo.

```ts
const events = await readAllPages((from, to) => supabase
    .schema("cw")
    .from(CW_DATA_PLANE.labelEvents)
    .select("id, chatwoot_conversation_id, occurred_at, …")
    .order("occurred_at", { ascending: true })
    .order("id", { ascending: true }) // la llave desempata
    .range(from, to));
```

**Por qué no subir `max_rows`:** el tope es de todo el proyecto y protege a la base de una consulta sin límite, y
cualquier número nuevo vuelve a cortar en silencio. Paginar con una llave única funciona con cualquier tamaño.

Lo que se arregló con esta regla el 2026-12-28. Con el código de antes, la prueba falla en cada caso:

| Dónde | Qué pasaba |
|---|---|
| Tendencia histórica (`HistoricalTrendClient`) | Se cortaba en 1000 conversaciones y bajaba el `raw_payload` de cada una. Además leía `first_reply_created_at`, que no existe (la columna es `first_reply_created_at_chatwoot`): la mediana de respuesta salía 0 min y el SLA 100 %. La «Tasa Contacto» también salía 100 %, porque comparaba contra un estado `new` que Chatwoot no tiene; ahora cuenta las conversaciones con primera respuesta |
| Historial de etiquetas (`LabelEventClient`) | Se cortaba en 1000 eventos ordenados del más viejo al más nuevo: perdía los recientes. Ahora tampoco baja el `raw_payload` |
| Respaldo de etiquetas del dashboard | Se cortaba en 1000 conversaciones. Ahora es `fetchConversationLabelLists` |
| Mensajes de una conversación (`getHistoricalMessages`) | Se cortaban en 1000 y se perdían los más nuevos |
| No contactar (WhatsApp y correo) | Se cortaban en 1000 y se pintaban completas |
| Tarifas de WhatsApp | `.range(0, 4999)` volvía con 1000 filas, con ~920 tarifas vigentes hoy |
| Conversaciones y tráfico del dashboard, historial de conversaciones, destinatarios y candidatos de campañas, actividad | Orden con empates. El dashboard pedía además un `count: "exact"` en cada página, que nadie usaba |
| Funciones: reportes con IA y programados, bitácora y auditoría de `/admin`, aprobaciones, contactos de marketing | Orden con empates |
| Función `invite-organization-member` (Equipo) | Contaba los leads abiertos de cada asesor con solo las primeras 1000 asignaciones |

Las asignaciones (`LeadAssignmentsClient`) y la atribución de anuncios (`LeadAdAttributionClient`) ya paginaban bien
con un bucle propio; ahora usan `readAllPages`.

**Por volumen no afectaba a nadie todavía:** el 2026-12-27, el negocio más grande de producción tenía 79
conversaciones y 228 eventos de etiqueta. Los números de la tendencia sí salían mal para todos.

## Pendiente

- **Paginar contra el servidor donde el volumen lo justifique.** Hoy casi todo se pagina en el navegador: la
  consulta trae el conjunto y la vista muestra 20. Es correcto mientras el conjunto quepa en memoria sin
  molestar, y hasta ahora lo hace, pero no escala para siempre. El patrón a seguir cuando toque es el de
  `ActivityLogSection.tsx`: `limit`/`offset` en la consulta (`serverPageOffset`) y el pie con
  `buildServerPageState`. La señal para migrar una pantalla concreta es que
  su carga inicial se note lenta, no el tamaño en abstracto.
- **Las lecturas sin límite de las funciones del servidor.** La regla 1 ya las cubre; la 3 no, porque el escáner
  marca 217 candidatas, casi todas acotadas por un id o por un lote. Detalle en `PROJECT_STATUS.md`, «Pendiente y
  planeado» → Plataforma.
- `src/features/dashboard/components/OperationalEfficiency.tsx` pinta una fila por responsable
  (`ownerRows`). Está acotado por el tamaño del equipo, así que no se tocó; si algún negocio llega a decenas
  de asesores, entra en la regla.
