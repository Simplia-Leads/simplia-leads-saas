# Ciclo de cambios y publicaciones

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-12-23 | Primera versión: ciclo de ramas, verificación en cada PR, reglas de `main` y `staging`, Codex, Cloudflare Workers Builds y un correo por publicación a producción |
| 1.1 | 2026-12-23 | La nota espera a que Cloudflare publique; «Verificación» corre en Linux: el fin de línea no puede decidir una prueba |
| 1.2 | 2026-12-23 | Builds de otras ramas apagados (§5), dónde está «Production branch» y el paso 3 del ajuste de GitHub («System» → «Actions» sin correo) |
| 1.3 | 2026-12-27 | §3 bis: cuánto tarda cada paso y qué no se repite. Las pruebas corren en paralelo (`scripts/run-tests.mjs`) y `deploy:staging` no repite la verificación si GitHub ya aprobó exactamente ese código. No hay hook de push |

Cómo viaja un cambio desde una rama hasta producción, qué lo revisa en el camino y qué avisos llegan. El detalle de
cada entorno (llaves, Supabase, n8n) está en [`ENTORNO_DE_PRUEBAS.md`](ENTORNO_DE_PRUEBAS.md) §4.

## 1. Ramas

| Rama | Entorno | Quién la cambia |
|---|---|---|
| `main` | Producción (`simplialeads.com`) | Solo un PR. **Unirlo publica la app en ~4 min** (§5) |
| `staging` | Pruebas (`pruebas.simplialeads.com`) | Solo un PR. Se publica con `npm run deploy:staging` |
| `feat/…`, `fix/…`, `docs/…`, `chore/…` | Ninguno | Una por cambio. **Se borra sola al unirse** |

## 2. El camino de un cambio

1. **Rama desde `staging`**, por ejemplo `feat/aviso-de-version-nueva`.
2. **PR a `staging`.** Corre «Verificación» (§3) y Codex deja su revisión (§4). Se leen sus comentarios y se
   corrige lo que sea real antes de unir.
3. **Se une.** GitHub borra la rama.
4. **`npm run deploy:staging`**, más las migraciones y funciones de pruebas que traiga el cambio. Si la
   «Verificación» del PR ya aprobó exactamente ese código, no la repite (§3 bis).
5. **«a producción»** (lo dice el dueño): PR de `staging` a `main`, «Verificación» otra vez, se une.
6. **Producción:**
   - Cloudflare publica la app ~4 min después del merge (§5);
   - enseguida, desde `main`: migraciones, funciones y n8n, con la lista de `ENTORNO_DE_PRUEBAS.md` §4 política 12;
   - `npm run deploy:prod` sirve para comprobar que la versión quedó viva (y para volver a publicar si hiciera
     falta).
7. **Llega un correo** con la nota de la publicación (§6).

**Arreglo urgente** (una falla que afecta a un cliente real): rama `fix/…` desde `main` → PR a `main` → se une →
enseguida un PR de `main` a `staging`, porque pruebas se niega a publicar si `staging` no contiene `main`.

**Lo que se publica primero es la app.** Como Cloudflare la publica al unir y el servidor va después, un cambio que
necesite una migración o una función nueva debe aguantar unos minutos sin ellas: se escriben aditivas (la app nueva
tolera el servidor viejo, y el servidor nuevo, la app vieja).

## 3. «Verificación»: `npm run check` en cada PR

`.github/workflows/verificacion.yml` corre `npm ci` + `npm run check` (tipos, Deno, todas las pruebas y el build)
en cada PR a `staging` y a `main`. No usa secretos y solo usa acciones oficiales (`actions/*`). Es obligatoria para
unir (§4): sin ella en verde, GitHub no deja.

Es la única puerta antes de producción, porque Cloudflare publica `main` sin correr pruebas.

## 3 bis. Cuánto tarda y qué no se repite (2026-12-27)

El dueño preguntó por qué publicar tardaba tanto si antes era rápido. Antes del 2026-12-09 un cambio iba directo a
`main` y Cloudflare lo publicaba en ~2 min, sin pruebas ni revisión. Ahora pasa por «Verificación», Codex y pruebas.
Medido con el PR #153 (1 h 25 min de punta a punta, con una ronda de corrección de Codex):

| Paso | Antes | Ahora |
|---|---|---|
| `npm run check` a mano antes de subir | ~6 min | Opcional (ver abajo) |
| «Verificación» de GitHub | ~11 min (`npm run check`: 10 min 19 s, 8 de ellos en pruebas una detrás de otra) | ~5 min (`npm run check`: 3 min 55 s, medido en el PR #155) |
| Codex | 2 a 5 min por revisión | Igual: en el PR #153 encontró un error real |
| `deploy:staging` | `npm run check` completo otra vez + dos compilaciones | Sin repetir la verificación si GitHub ya aprobó ese código |

- **Pruebas en paralelo.** `npm run test:unit` corre `scripts/run-tests.mjs`, que lanza cada archivo en su propio
  proceso, tantos a la vez como núcleos, hasta 4 (`--concurrencia=N` o `TEST_CONCURRENCY` lo cambian). Las listas
  siguen en `package.json`: `test:unit:secuencial` es la de siempre, el corredor la lee y rechaza cualquier comando
  que no sea `node archivo` o `npm run lista`, para que ninguna prueba se pierda. Cada archivo es independiente
  (PGlite en memoria, carpetas de `mkdtemp`), y la salida de cada uno sale entera al terminar. En una máquina con
  Windows y 8 núcleos lógicos: 28 min una por una, **6 min de a 4** y 8 min 36 s de a 8. Más de 4 empeora, porque
  las pruebas que levantan una base PGlite nueva por caso (unos 4 s cada una) compiten por el procesador. GitHub
  tiene 4 núcleos.
- **`deploy:staging` no repite la verificación** (`scripts/lib/ci-verified.mjs`) si GitHub tiene una «Verificación»
  exitosa del mismo código: el propio HEAD o, si HEAD es el merge de un PR, la punta del PR cuando el merge no
  agregó nada (mismo árbol) y `staging` ya estaba dentro del PR. Ante cualquier duda (sin `gh`, sin ejecución
  exitosa, árboles distintos) corre `npm run check:sin-build`, sin la compilación de producción, porque después
  compila la de pruebas. `-- --verificar` obliga a verificar.
- **No hay hook de push.** Nada corre al hacer `git push`; la puerta es «Verificación». Correr `npm run check`
  entero antes de subir es opcional. Lo que conviene correr es lo que toca el cambio: sus pruebas y
  `npm run typecheck`.
- **Codex se queda**, aunque agregue minutos: es la revisión que encontró que una plantilla sin confirmar podía
  reenviarse y cobrarse dos veces (PR #153).

## 4. Reglas de `main` y `staging`

Configuradas en GitHub (Settings → Rules), para las dos ramas:

- nada de push directo: todo entra por PR (sin aprobaciones obligatorias: el equipo es de una persona);
- «Verificación» en verde para unir;
- no se pueden borrar ni reescribir (sin force-push).

Además, «Automatically delete head branches» está encendido.

**Codex** (`chatgpt-codex-connector`) es la revisión automática de ChatGPT, instalada en GitHub fuera del repo. Se
queda: en el PR #133 encontró dos fallos reales que las pruebas no vieron («Copiar a / Traer de» de Legal no hacía
nada, y un texto igual con versión nueva no se podía copiar). Comenta en cada PR; sus comentarios se leen antes de
unir. No le llegan correos al dueño (§6).

## 5. Cloudflare Workers Builds

El repo está conectado en Cloudflare al Worker de producción `simplia-leads-saas` (Workers → simplia-leads-saas →
Settings → Build). Comprobado el 2026-12-23 en la lista de despliegues del Worker:

| PR unido a `main` (UTC) | Producción publicada (UTC) |
|---|---|
| #100, 17:38 (2026-12-15) | 17:43 |
| #122 y #123, 15:17 | 15:22 |
| #125, 15:54 | 15:57 |
| #127, 16:43 | 16:47 |
| #131, 18:18 | 18:22 |

- **Rama de producción = `main`.** Cada merge publica la app. Es la vía oficial.
- **Builds de otras ramas: apagados** (lo hace el dueño en esa misma pantalla, «Branch control»). Encendidos,
  cada commit de cada rama se subía como versión de vista previa del Worker de producción, con `.env.production`
  (la base real) y un enlace público `*.workers.dev`, y Cloudflare comentaba cada PR.
- Configuración (leída el 2026-12-22; el dueño apagó los builds de otras ramas el 2026-12-23):
  - build `npm run build` y deploy `npx wrangler deploy` en `main`;
  - las vistas previas de PR y los builds de otras ramas, apagados. El último build de otra rama que falló
    (la vista previa del PR #137 en `staging`) fue justo al apagarlos y no tocó producción.
  - «Production branch» es la casilla debajo de «Git repository» en Settings → Build, y dice `main`.
- **El 2026-12-22 se quitaron las variables `VITE_*` del panel** (URL y llave de Supabase, base de Chatwoot). El
  build lee las de `.env.production`, que se versiona, y unas copias en el panel podían quedar viejas sin que nadie
  lo notara. Solo queda `NODE_VERSION = 20`.
- El token de Cloudflare que guarda Simplia (Workers + Turnstile) puede leer despliegues, pero no la configuración de
  Builds (403): ese ajuste se hace en el panel.
- Pruebas (`simplia-leads-saas-pruebas`) no está conectado: se publica con `npm run deploy:staging`.

## 6. Avisos: un correo por publicación a producción

- **Nota de publicación** (`.github/workflows/nota-de-publicacion.yml`): en cada push a `main`, `scripts/release-notes.mjs`
  arma la lista de PR que entraron desde la nota anterior: los títulos salen del mensaje de cada merge. El flujo crea
  la etiqueta `produccion/<fecha>-<hora>-<commit>` y la Release «Producción · 23 dic 2026, 13:22», en hora de
  Ecuador.
  - **Solo si Cloudflare publicó ese commit.** Con `--wait-deploy`, el script consulta cada 20 s el check
    «Workers Builds: simplia-leads-saas» del commit (`GET /commits/{sha}/check-runs`, con el `GITHUB_TOKEN`).
    Si termina bien, la nota lleva la hora en que la versión quedó viva. Si falla, o no aparece en 10 min, o no
    termina en 30, el flujo queda en rojo y no hay Release. Anunciar algo que no está en producción mentiría, y
    su etiqueta sería la base de la nota siguiente, que omitiría esos cambios (lo señaló Codex en el PR #134).
    Si Cloudflare reintenta, manda el intento más reciente.
  - La lista va agrupada en Nuevo / Arreglos / Mantenimiento: «feat(equipo): …» se lee «Equipo: …».
  - Los PR entre `staging` y `main` no se listan, porque solo mueven lo que ya está.
  - Corre solo con `GITHUB_TOKEN`; su autor es «github-actions».
  - Ejecutado a mano («Run workflow») es un ensayo: muestra la nota sin crear la Release.
  - Prueba: `tests/features/releaseNotes.test.mjs`.
- **Pruebas no manda correo** (decisión del dueño, 2026-12-23): lo que sube a pruebas aparece en la nota cuando
  llega a producción.
- **Ajuste de GitHub del dueño**, una sola vez y sin API para hacerlo:
  1. github.com → Settings → Notifications:
     - «Participating, @mentions and custom»: solo «On GitHub», sin Email. Así dejan de llegar los correos de
       comentarios de Codex y de cualquier bot.
     - «Watching»: con Email.
  2. En el repo, Watch → Custom → solo «Releases».
  3. En la misma página de Notifications, más abajo, sección «System» → «Actions»: sin «Email». Si no, cada
     corrida fallida de «Verificación» manda un correo.

  Estado (2026-12-23): el dueño hizo 1 y 2; falta el 3.

## 7. Sin marcas de IA

Commits, PR y notas van sin «Co-Authored-By: Claude», sin «Generated with Claude Code» y sin ninguna otra firma
de IA (decisión del dueño, 2026-12-23). La historia ya publicada no se reescribe: cambiar commits de `main` obligaría
a forzar la rama.

## 8. Hallazgos negativos

- **GitHub no permite elegir «solo Releases» por API.** `PUT /repos/{repo}/subscription` solo pone «todo» o
  «nada». Por eso el paso 2 de §6 lo hace el dueño.
- **El correo de comentarios no se puede apagar por bot.** GitHub manda correo de todo comentario en un PR propio.
  La salida es «Participating» sin Email; las Releases van por «Watching».
- **«Verificación» corre en Linux y las pruebas se escribieron en Windows.** El primer PR que la estrenó (#134) cayó
  en `aiReportPrompt`: comparaba el registro de prompts (con `\r\n` escritos) con `archive/promt *.txt`, que git
  guarda con LF y Windows saca con CRLF. Se compara línea por línea. Para buscar fallos así sin esperar al CI, se
  saca el repo con `git -c core.autocrlf=false worktree add --detach <carpeta> <commit>` y se corren ahí las
  pruebas.
- **Un correo propio por SES se descartó.** Necesitaba credenciales de SES en GitHub o en la máquina que publica, y
  la Release de GitHub ya da un correo con formato, el historial y el enlace al código, sin secretos nuevos.
