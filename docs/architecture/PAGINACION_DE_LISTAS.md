# Paginación de listas — regla global de la app

| Campo | Valor |
|---|---|
| Documento | Regla de paginación de listas y tablas |
| Versión | 1.0 |
| Fecha | 2026-11-26 |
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
- **Lo que ya pagina contra el servidor.** `ActivityLogSection.tsx` (`/ajustes/actividad`) pide con
  `limit`/`offset` y no debe envolverse otra vez.

## Dónde está aplicada hoy

| Pantalla | Lista | Por qué crece |
|---|---|---|
| Conversaciones | Listado de conversaciones | Todas las conversaciones del negocio |
| Seguimiento | Cola de Trabajo Diaria, Citas Agendadas | Todos los leads en seguimiento humano |
| Seguimiento | **Leads para atender** | 30 días de leads esperando a una persona |
| Seguimiento | **Dónde se quedan los leads** y el detalle de cada número | Una fila por pregunta del árbol; el detalle, una por lead |
| Calidad | Tabla de leads con score | Todos los leads del rango |
| Tendencias | Detalle de series históricas | Una fila por día del rango (un año son 365) |
| Ajustes → Facturación | **Detalle de SQLs calificados** | Un plan Scale son 450 SQLs al mes |
| Ayuda → Soporte | **Mis solicitudes** | Los tickets se acumulan para siempre |
| Ajustes → Actividad | Registro de acciones | Ya paginaba contra el servidor (`limit`/`offset`) |

Las cuatro en negrita se agregaron el 2026-11-26; las demás ya seguían la regla.

## Pendiente

- **Paginar contra el servidor donde el volumen lo justifique.** Hoy casi todo se pagina en el navegador: la
  consulta trae el conjunto y la vista muestra 20. Es correcto mientras el conjunto quepa en memoria sin
  molestar, y hasta ahora lo hace, pero no escala para siempre. El patrón a seguir cuando toque es el de
  `ActivityLogSection.tsx`: `limit`/`offset` en la consulta. La señal para migrar una pantalla concreta es que
  su carga inicial se note lenta, no el tamaño en abstracto.
- `src/features/dashboard/components/OperationalEfficiency.tsx` pinta una fila por responsable
  (`ownerRows`). Está acotado por el tamaño del equipo, así que no se tocó; si algún negocio llega a decenas
  de asesores, entra en la regla.
