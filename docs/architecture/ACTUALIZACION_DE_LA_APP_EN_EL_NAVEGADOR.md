# La app se pone al día sola después de cada publicación

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-12-23 | Primera versión: aviso «Hay una versión nueva» y recarga al cambiar de pantalla (en pruebas) |
| 1.1 | 2026-12-29 | En producción desde el 2026-12-29, con la publicación de todo lo de pruebas. Falta verlo en vivo: una pestaña abierta durante la próxima publicación debe avisar |

## 1. El problema

El 2026-12-23 se publicó la pestaña «Legal» en pruebas. El dueño tenía la app abierta, recargó y no la vio:
tuvo que hacer Ctrl+F5.

Una pestaña abierta sigue con el código que cargó. Nada le avisaba de una publicación nueva. Lo único que existía
reaccionaba solo cuando el código viejo ya no se podía cargar:

- `vite:preloadError` en `src/main.tsx`: recarga una vez si un archivo de código ya no existe;
- `RootErrorBoundary`.

Cómo sirve Cloudflare la app (medido el 2026-12-23):

- **El HTML** sale con `Cache-Control: public, max-age=0, must-revalidate` y sin `ETag`, y Cloudflare responde
  `CF-Cache-Status: HIT` incluso con un parámetro al azar (`/?_v=123`). La caché de assets del Worker no mira la
  consulta. Ctrl+F5 manda `Cache-Control: no-cache`.
- **El código** (`assets/*`) lleva el hash en el nombre: un archivo viejo nunca se confunde con uno nuevo.
- No hay service worker.

## 2. Cómo funciona

`src/app/AppUpdateWatcher.tsx`, montado dentro de `BrowserRouter` (`src/app/AppRouter.tsx`). Reglas puras en
`src/domain/app/appBuild.ts`.

1. **La marca de una publicación** es el archivo de entrada de Vite que trae el HTML (`assets/index-<hash>.js`).
   Su hash cambia con cualquier cambio del código. Es la misma marca con la que `scripts/deploy-production.mjs`
   comprueba que una publicación quedó viva; la prueba exige que los dos patrones sean iguales.
2. **Cuándo pregunta.** Pide `/?_v=<hora>` con `cache: "no-store"`, para que el navegador mande
   `Cache-Control: no-cache` como en Ctrl+F5, en estos momentos:
   - al volver a la pestaña (como mucho una vez por minuto);
   - cada 5 min mientras está a la vista;
   - al volver del historial (`pageshow` persistido);
   - al recuperar internet.

   **Con la pestaña oculta nunca pregunta.** No toca Supabase: es el HTML del mismo dominio, unos KB.
3. **Si la marca es otra**, aparece un aviso fijo: «Hay una versión nueva de SimpliaLeads. Se cargará sola cuando
   cambies de pantalla», con el botón «Actualizar».
4. **La versión nueva se carga sola al cambiar de pantalla** (otra ruta). Cambiar de pestaña dentro de una pantalla
   (`?tab=`, `?paso=`) no cuenta, porque ahí puede haber un borrador.
   - La sesión sobrevive a la recarga (`sessionStorage`, [`SESION_POR_PESTANA.md`](../operacion/SESION_POR_PESTANA.md)).
   - La vista «como administrador» también sobrevive.
5. **Excepción «a nombre de»**: si Simplia eligió en view-as a un miembro, la recarga no es automática. Esa
   elección vive solo en memoria y se perdería sin avisar. Queda el aviso con «Actualizar».
6. **Sin bucles.** Antes de recargar se guarda en la pestaña por qué marca se recargó. Si después de recargar la
   pestaña sigue en la vieja, porque el borde aún no tenía el HTML nuevo, esa marca no se vuelve a ofrecer en 10 min.
7. **En desarrollo** (`import.meta.env.DEV`) no hace nada: el HTML de Vite no trae la marca.

Prueba: `tests/features/appUpdateWatcher.test.mjs`.

## 3. Lo que se descartó

- **Un service worker.** Daría control total de la caché, pero un service worker mal publicado deja a todos con la
  versión vieja hasta que el navegador lo reemplace, y aquí no hace falta trabajar sin conexión.
- **Recargar apenas se detecta.** Podría borrar lo que la persona está escribiendo. El dueño eligió aviso + recarga
  al cambiar de pantalla (2026-12-23).
- **Un `version.json` aparte.** Producción no lo genera (solo `deploy:staging`) y sería una segunda fuente; el HTML
  ya trae la marca.
