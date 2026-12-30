# Ciclo de cambios y publicaciones

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-12-23 | Primera versión: ciclo de ramas, verificación en cada PR, reglas de `main` y `staging`, Codex, Cloudflare Workers Builds y un correo por publicación a producción |
| 1.1 | 2026-12-23 | La nota espera a que Cloudflare publique; «Verificación» corre en Linux: el fin de línea no puede decidir una prueba |
| 1.2 | 2026-12-23 | Builds de otras ramas apagados (§5), dónde está «Production branch» y el paso 3 del ajuste de GitHub («System» → «Actions» sin correo) |
| 1.3 | 2026-12-27 | §3 bis: cuánto tarda cada paso y qué no se repite. Las pruebas corren en paralelo (`scripts/run-tests.mjs`) y `deploy:staging` no repite la verificación si GitHub ya aprobó exactamente ese código. No hay hook de push |
| 1.4 | 2026-12-27 | «Verificación» en trabajos paralelos y sin repetir un árbol ya verificado (§3); el corredor encuentra las pruebas solo y ninguna corre dos veces; `deploy:prod` solo comprueba; al unir se borran también la rama local y su carpeta (§1, §2); por qué no «solo las pruebas afectadas» (§8) |
| 1.5 | 2026-12-27 | §3 bis: «Verificación» medida en el PR #157 (2 min 43 s con la caché vacía) |
| 1.6 | 2026-12-27 | Publicar es un comando por entorno (`scripts/publicar.mjs`): calcula lo que falta y publica solo eso (§2 y §3 bis). «Verificación» medida con la caché guardada: 1 min 38 s a 2 min 11 s |
| 1.7 | 2026-12-28 | §3 bis: publicar en pruebas medido (36 s sin app, 2 min 43 s con la app) y la auditoría de producción de 11 a 28 s. §4: hallazgos de Codex en los PR #163 y #164 |
| 1.9 | 2026-12-29 | §4: un push nuevo no dispara otra revisión de Codex; en un cambio de núcleo se pide con «@codex review» |
| 1.8 | 2026-12-29 | §3 ter: verificar según lo que toca el cambio (núcleo, pantalla, documentación) con `npm run test:afectadas` en local; nunca `npm run check` completo en local; la rama sale siempre de `staging` (el PR #185 repitió toda la «Verificación» por salir de `main`); no se espera a Codex en pantalla, documentación ni en el PR `staging` → `main` (§4). §8: por qué `test:afectadas` no repite el error de elegir por imports |

Cómo viaja un cambio desde una rama hasta producción, qué lo revisa en el camino y qué avisos llegan. El detalle de
cada entorno (llaves, Supabase, n8n) está en [`ENTORNO_DE_PRUEBAS.md`](ENTORNO_DE_PRUEBAS.md) §4.

## 1. Ramas

**Regla permanente** (decisión del dueño, 2026-12-27): `main` es producción y `staging` es pruebas; todo cambio va en
su propia rama, entra a `staging` por PR y, al unirse, la rama desaparece.

| Rama | Entorno | Quién la cambia |
|---|---|---|
| `main` | Producción (`simplialeads.com`) | Solo un PR. **Unirlo publica la app en ~4 min** (§5) |
| `staging` | Pruebas (`pruebas.simplialeads.com`) | Solo un PR. Se publica con `node scripts/publicar.mjs --env=pruebas --apply` |
| `feat/…`, `fix/…`, `docs/…`, `chore/…` | Ninguno | Una por cambio, desde `staging`. **Al unirse se borra entera** (§2, paso 3) |

`main` es la rama que GitHub antes llamaba «master». No se renombra: Cloudflare, la regla de GitHub y los scripts
de publicación la usan por su nombre.

## 2. El camino de un cambio

1. **Rama desde `origin/staging`**, nunca desde `main`, por ejemplo `feat/aviso-de-version-nueva`, en su propia
   carpeta de trabajo (`git worktree add`). Desde `main`, el paso 5 vuelve a verificar todo (§3 ter).
2. **PR a `staging`.** Corre «Verificación» (§3) y Codex deja su revisión (§4). En un cambio de núcleo se leen sus
   comentarios y se corrige lo que sea real antes de unir; en uno de pantalla o documentación se une con
   «Verificación» en verde y sus comentarios se leen al llegar (§3 ter).
3. **Se une, y la rama desaparece en los tres lugares:** GitHub borra la remota sola («Automatically delete head
   branches»); en la máquina se borran la local (`git branch -d`) y su carpeta (`git worktree remove`). Si la carpeta
   tiene `node_modules` enlazado a otra, primero se quita el enlace (`cmd /c rmdir <carpeta>\node_modules`), o
   `worktree remove` borraría el `node_modules` real.
4. **`node scripts/publicar.mjs --env=pruebas --apply`**, desde la carpeta de `staging` ya al día
   (`git merge --ff-only origin/staging`). Publica en pruebas solo lo que le falta: migraciones, funciones, n8n, la
   app (con `deploy:staging`, que no repite la verificación si GitHub ya aprobó ese código), los pasos de datos y la
   sonda (`ENTORNO_DE_PRUEBAS.md` §4, política 12). Sin `--apply` solo dice qué falta.
5. **«a producción»** (lo dice el dueño): PR de `staging` a `main`. Su «Verificación» pasa en segundos, porque es
   el mismo código que ya pasó en el último PR a `staging` (§3), y se une sin esperar a Codex: ya revisó ese código.
6. **Producción:**
   - Cloudflare publica la app ~4 min después del merge (§5);
   - enseguida, desde `main`: `node scripts/publicar.mjs --env=produccion` (la auditoría, sin escribir) y después
     el mismo comando con `--apply --confirmar-produccion` (`ENTORNO_DE_PRUEBAS.md` §4, política 12);
   - `npm run deploy:prod` comprueba que la versión quedó viva: no publica ni repite las pruebas si GitHub ya las
     pasó. `-- --publicar` publica desde la máquina, solo si Cloudflare falló (§3 bis).
7. **Llega un correo** con la nota de la publicación (§6).

Al terminar, la máquina tiene dos carpetas fijas: la principal en `main` (lo que hay en producción) y la de pruebas
en `staging`. Cualquier otra es una rama de trabajo abierta.

**Arreglo urgente** (una falla que afecta a un cliente real): rama `fix/…` desde `main` → PR a `main` → se une →
enseguida un PR de `main` a `staging`, porque pruebas se niega a publicar si `staging` no contiene `main`.

**Lo que se publica primero es la app.** Como Cloudflare la publica al unir y el servidor va después, un cambio que
necesite una migración o una función nueva debe aguantar unos minutos sin ellas: se escriben aditivas (la app nueva
tolera el servidor viejo, y el servidor nuevo, la app vieja).

## 3. «Verificación»: lo mismo que `npm run check`, en paralelo, en cada PR

`.github/workflows/verificacion.yml` corre en cada PR a `staging` y a `main`. Es la única puerta antes de
producción, porque Cloudflare publica `main` sin correr pruebas, y es obligatoria para unir (§4).

| Trabajo | Qué corre |
|---|---|
| «Plan» | `scripts/ci/ya-verificado.mjs`: ¿GitHub ya verificó exactamente este código? |
| «Tipos y compilación» | `npm run typecheck` y `npm run build` |
| «Funciones (Deno)» | `npm run typecheck:functions` y `npm run typecheck:functions:full` (4 funciones a la vez) |
| «Pruebas (1/2)» y «Pruebas (2/2)» | `node scripts/run-tests.mjs --parte=i/2`: cada una, la mitad de `tests/` por duración |
| «Verificación» | La que exige la regla de GitHub: pasa si todos pasaron, o si «Plan» encontró este mismo código ya verificado |

- **Corre todo `npm run check`, repartido.** Juntas, las dos partes son todas las pruebas, cada una una vez. Un
  comando nuevo en `npm run check` va también en el workflow: `ciVerifiedSkip.test.mjs` falla si falta.
- **El último trabajo nunca se salta.** Para la regla de GitHub, un trabajo saltado cuenta como aprobado; por eso
  «Verificación» corre siempre (`if: always()`) y revisa el resultado de los demás.
- **El mismo código no se verifica dos veces.** Si «Plan» encuentra una «Verificación» exitosa de este mismo árbol,
  los demás trabajos se saltan y «Verificación» pasa en segundos (§3 bis). Ante cualquier duda, verifica completo.
- **Caché.** `node_modules` se guarda con la clave de `package-lock.json` (`npm ci` solo cuando cambia una
  dependencia), y Deno guarda lo que descargó de esm.sh y deno.land y lo que ya revisó: una función sin cambios no se
  vuelve a revisar. Un PR solo puede leer la caché de su rama base, así que la guarda `cache-verificacion.yml` en
  cada push a `staging` y a `main`; desde un PR solo se lee.
- Sin secretos; solo acciones oficiales (`actions/*`) y la del repo (`.github/actions/preparar-node`).

## 3 bis. Cuánto tarda y qué no se repite (2026-12-27)

El dueño preguntó por qué publicar tardaba tanto si antes era rápido. Antes del 2026-12-09 un cambio iba directo a
`main` y Cloudflare lo publicaba en ~2 min, sin pruebas ni revisión. Ahora pasa por «Verificación», Codex y pruebas.
Medido con el PR #153 (1 h 25 min de punta a punta, con una ronda de corrección de Codex):

| Paso | Antes | Ahora |
|---|---|---|
| `npm run check` a mano antes de subir | ~6 min | Opcional (ver abajo) |
| «Verificación» de un PR | 5 min 38 s (PR #156, un solo trabajo: pruebas 3 min 09 s, `npm ci` 54 s, `deno check` una por una 55 s) | **1 min 38 s a 2 min 11 s** con la caché guardada (PR #158 a #160). Con la caché vacía, 2 min 43 s (PR #157: cada trabajo hizo su `npm ci`, 54-75 s) |
| «Verificación» del PR `staging` → `main` | Lo mismo otra vez | Segundos: es el mismo código que ya pasó |
| Codex | 2 a 5 min por revisión | Igual |
| `deploy:staging` | `npm run check` completo otra vez + dos compilaciones | Sin repetir la verificación si GitHub ya aprobó ese código |
| Publicar en pruebas o en producción | Una lista a mano en cada PR: qué funciones, qué parches, qué scripts | `scripts/publicar.mjs` calcula lo que falta: la auditoría tarda 36 s en pruebas y de 11 a 28 s en producción, y publica solo eso. Publicar en pruebas, medido el 2026-12-28: 36 s sin cambios de app y 2 min 43 s con la app |
| `deploy:prod` | `npm run check` completo (~6 min) y volvía a publicar | Compila (~35 s), revisa el bundle y espera a que `simplialeads.com` sirva lo mismo |

- **Ninguna prueba corre dos veces.** Hasta el 2026-12-27 las listas de pruebas vivían en `package.json`, como
  cadenas `node a && node b`. Windows corta un comando a los 8 191 caracteres, así que 19 pruebas cargaban otras con
  un `import` de su archivo para no alargar la cadena, y al menos 33 de esas también estaban en la lista: corrían dos
  o tres veces, 198 de 727 s de procesador en GitHub. Ahora el corredor encuentra solo cada `*.test.mjs` de `tests/`:
  una prueba nueva corre sin registrarla en ningún lado. `testRunnerCoverage.test.mjs` falla si una prueba importa
  otra, si hay un `*.test.mjs` fuera de `tests/` o si las partes no suman todas las pruebas una vez.
- **Pruebas en paralelo, la más larga primero.** `scripts/run-tests.mjs` lanza cada archivo en su propio proceso,
  hasta 4 a la vez (`--concurrencia=N` o `TEST_CONCURRENCY` lo cambian). `tests/tiempos.json` guarda cuánto tarda
  cada archivo: con eso ordena, la más larga primero para que ninguna larga quede sola al final, y reparte las partes
  de GitHub (`--parte=i/n`: cada archivo, de mayor a menor, a la parte más liviana). Una prueba sin medir vale la
  mediana. Se actualiza con `npm run test:tiempos`, que solo escribe si todas pasan. Cada archivo es independiente
  (PGlite en memoria, carpetas de `mkdtemp`), y su salida sale entera al terminar. En Windows con 8 núcleos lógicos:
  28 min una por una, **6 min de a 4** y 8 min 36 s de a 8. Más de 4 empeora, porque las pruebas que levantan una
  base PGlite nueva por caso compiten por el procesador. GitHub tiene 4 núcleos por trabajo.
- **`deno check` de a 4.** `scripts/typecheck-functions.mjs` revisa 4 funciones a la vez (`DENO_CHECK_CONCURRENCY`
  lo cambia) y la «Verificación» conserva la caché de Deno, así que una función sin cambios no se vuelve a revisar.
- **El mismo código no se verifica dos veces** (`scripts/lib/ci-verified.mjs`). Vale una «Verificación» exitosa del
  propio commit y, siguiendo cada merge que no agregó nada (mismo árbol que la punta del PR, y la base ya dentro de
  la punta), la de la punta del PR. En una «a producción»: el PR de `staging` a `main` trae el merge del último PR
  a `staging`, cuya punta ya pasó; los tres son el mismo árbol, que incluye el propio workflow. Ante cualquier duda
  (sin `gh`, historia ilegible, árboles distintos, sin ejecución exitosa), verifica completo. La usan tres pasos:
  - «Plan», en la «Verificación», contra la API de GitHub (el trabajo clona un solo commit);
  - `deploy:staging`, con el git local; si no hay aprobación, corre `npm run check:sin-build`;
  - `deploy:prod`, igual.

  `-- --verificar` obliga a verificar en los dos scripts.
- **Publicar no repite lo que ya está** (`scripts/publicar.mjs`, `ENTORNO_DE_PRUEBAS.md` §4, política 12). Compara
  cada pieza con lo que el entorno ya tiene: migraciones aplicadas, la hora del último despliegue de cada función
  contra el último cambio de su código o de lo que importa, la versión viva de cada flujo de n8n, el commit que sirve
  la app y el ensayo de cada paso de datos. El 2026-12-27 esa regla encontró 13 funciones de pruebas que ninguna
  lista a mano había vuelto a desplegar.
- **`deploy:prod` solo comprueba.** Exige `main` limpio e igual a `origin/main`, salta las pruebas si GitHub ya
  aprobó ese código, compila (el build es determinista: `main` compilado en otra máquina dio el mismo
  `index-C3mC5dPg.js` que servía Cloudflare), revisa el bundle y espera hasta 12 min a que `simplialeads.com` sirva
  el mismo archivo de entrada. No publica: eso lo hace Cloudflare al unir (§5). `-- --publicar` publica con
  `wrangler`, solo si Cloudflare falló.
- **No hay hook de push.** Nada corre al hacer `git push`; la puerta es «Verificación». En local no se corre
  `npm run check` entero: se corre lo que toca el cambio (§3 ter).
- **Codex se queda**, aunque agregue minutos (§4), pero no se le espera en todo (§3 ter).

## 3 ter. Verificar según lo que toca el cambio (2026-12-29)

El dueño, el 2026-12-29: cambiar un color o un logo tardaba casi lo mismo que un cambio de datos, porque se volvía a
verificar lo que ya estaba verificado. Regla global, para pruebas y producción: **se verifica según lo que toca el
cambio, y nunca dos veces lo mismo.**

`scripts/lib/change-risk.mjs` (`classifyChange`) clasifica los archivos cambiados:

| Tipo | Qué archivos | En local | «Verificación» | Codex | Pruebas |
|---|---|---|---|---|---|
| **Núcleo** | `supabase/` (migraciones y funciones), `n8n/`, `scripts/`, `.github/`, `src/domain/`, `src/application/`, `src/infrastructure/`, `src/context/`, `src/app/`, `src/services/`, la sesión (`src/lib/supabase.ts`, `ProtectedRoute`), dependencias, configuración del build y todo lo de cobros y pagos | `npm run test:afectadas`, `npm run typecheck` y, si cambió una función, `npm run typecheck:functions` + `deno check` de esa función | Completa | Se espera y se leen sus comentarios antes de unir | QA en pruebas antes de «a producción» |
| **Pantalla** | El resto de `src/` y `public/`: componentes, textos, colores, logos | `npm run test:afectadas`, `npm run typecheck` y `npm run build` | Completa (2-3 min, en paralelo) | No se espera: se une con «Verificación» en verde y sus comentarios se leen y responden al llegar | Lo mira el dueño |
| **Documentación** | `docs/` y los `.md` | Nada | Completa (hay guardas que leen documentos) | No se espera | — |

- **`npm run test:afectadas`** (`scripts/test-afectadas.mjs`): toma lo cambiado contra `origin/staging` (commits,
  cambios sin confirmar y archivos nuevos) y corre con `scripts/run-tests.mjs --archivos=…` solo las pruebas que lo
  **nombran en su texto** (la ruta sin `src/` ni extensión, o el nombre del archivo si tiene 8 letras o más), las
  que cambiaron, las guardas de migraciones si cambió una (`migrationsReplayGuards`, `schemaConvergence`,
  `noTruncateGrants`) y siempre `architectureBoundaries` y `testRunnerCoverage` si cambió código. Al final dice qué
  tipo de cambio es y qué más pide. `--listar` solo las muestra; `--base=<ref>` compara con otra rama. Medido en el
  PR de este cambio: 32 de ~330 archivos de prueba en 49 s.
- **Nunca `npm run check` completo en local**: lo corre «Verificación» en cada PR, repartido en paralelo, y es la
  única puerta (§3). Correrlo antes de subir solo repetía esos minutos.
- **La rama sale siempre de `origin/staging`.** «Plan» salta la «Verificación» del PR `staging` → `main` solo si la
  base ya está dentro de la punta (§3 bis). El 2026-12-29, la rama de #184 salió de `main`: `staging` no estaba
  dentro de su punta, el merge armó un árbol que nadie había verificado y el PR #185 lo corrió todo otra vez.
- **El PR `staging` → `main` no espera a Codex**: ya revisó ese mismo código en los PR a `staging`.
- **Publicar solo lo que falta** sigue igual (`scripts/publicar.mjs`, §3 bis): un cambio de pantalla solo publica la
  app; uno de documentación, nada.
- Ante la duda, es núcleo. Un cambio mezclado (una pantalla y una migración) es núcleo.
- Guarda: `tests/features/changeRisk.test.mjs`.

## 4. Reglas de `main` y `staging`

Configuradas en GitHub (Settings → Rules), para las dos ramas:

- nada de push directo: todo entra por PR (sin aprobaciones obligatorias: el equipo es de una persona);
- «Verificación» en verde para unir;
- no se pueden borrar ni reescribir (sin force-push).

Además, «Automatically delete head branches» está encendido.

**Codex** (`chatgpt-codex-connector[bot]`) es el revisor automático de ChatGPT (OpenAI), conectado desde la cuenta de
ChatGPT del dueño: no vive en el repo, y lo que cuesta sale de ese plan, no de Simplia. Lee cada PR y deja
comentarios con una insignia de prioridad (P1 grave, P2 importante) y un «Useful? 👍/👎» para calificarlo: ese
formato es lo que en los correos parecía una marca de agua.

- Del 2026-12-10 al 2026-12-27 dejó 42 comentarios en 21 PR; después siguió con el #163 y el #164.
- Varios eran fallos reales que las pruebas no vieron:
  - #133: «Copiar a / Traer de» de Legal no hacía nada;
  - #145: una venta sin atributos no llegaba a Meta;
  - #153: una plantilla sin confirmar podía reenviarse y cobrarse dos veces;
  - #156: la auditoría se escribía en otro negocio;
  - #163: la prueba de arquitectura contaba como import uno escrito dentro de un comentario;
  - #164: la auditoría de pruebas daba por buena una sonda que se cayó a la mitad.
- **Se queda** (decisión del dueño, 2026-12-27).
- En un cambio de núcleo sus comentarios se leen antes de unir y se responden en el mismo hilo. En uno de pantalla o
  documentación, y en el PR `staging` → `main`, no se le espera (decisión del dueño, 2026-12-29, §3 ter): sus
  comentarios se leen y responden cuando llegan, y lo real se corrige en otro PR. «@codex review» pide otra revisión.
- **Un push nuevo al mismo PR no dispara otra revisión de Codex** (2026-12-29, PR #187: una hora esperando la
  revisión del arreglo, que nunca empezó). En un cambio de núcleo, después de corregir lo que señaló se pide con un
  comentario «@codex review»; llega en unos minutos.
- Los correos que manda: §6.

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
- Pruebas (`simplia-leads-saas-pruebas`) no está conectado: lo publica `deploy:staging`, al que llama
  `scripts/publicar.mjs` cuando cambió algo que compila la app.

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
- **En GitHub no se corren «solo las pruebas afectadas»** (decisión del dueño, 2026-12-27: todas, en paralelo). De
  300 pruebas, 159 leen archivos como texto (las guardas de paridad y de cableado), 38 leen migraciones y 26 levantan
  PGlite. Un grafo de `import` no ve esas dependencias, así que elegir por imports dejaría sin correr justo las
  guardas que atrapan errores entre capas. Lo que no se repite es el mismo árbol completo (§3 bis). **En local sí**
  (§3 ter, 2026-12-29), pero eligiendo por **mención en el texto** de la prueba, no por imports: una guarda que lee un
  archivo como texto nombra su ruta, así que entra. Y no es la puerta: «Verificación» sigue corriendo todas.
- **Guardar la caché desde un PR no le sirve a otro PR:** GitHub la encierra en ese PR. Por eso la guarda
  `cache-verificacion.yml` desde `staging` y `main`, que todo PR puede leer como rama base.
- **Para la regla de GitHub, un trabajo saltado cuenta como aprobado.** Si el obligatorio pudiera saltarse, un PR
  sin verificar pasaría. Por eso «Verificación» corre siempre y revisa a los demás.
- **Un carácter invisible se perdió al reescribir `typecheck-functions.mjs`** (2026-12-27): la expresión que quita
  los colores de Deno llevaba un ESC literal. Sin él, el contador no encontraba los errores, y una función rota salía
  como «no se pudo ejecutar deno check» (código 2) en lugar de «FALLA» (código 1). Se escribe `\u001b`, y se probó
  creando una función rota a propósito.
