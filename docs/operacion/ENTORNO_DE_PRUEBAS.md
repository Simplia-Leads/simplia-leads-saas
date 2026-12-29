# Entorno de pruebas de SimpliaLeads

**Versión 2.40 · 2026-12-29.**

**Estado:**
- **Fase 0 (arreglo de seguridad):** en producción.
- **Fase 1:** en producción desde el 2026-12-13, con «a producción» del dueño del 2026-12-13 (la exención de los 5 Chatwoot de prueba, §10, desde el 2026-12-13). Detalle y evidencia en el punto 12 de la Fase 1.
- **n8n compartido (decisión del dueño, 2026-12-10, §1):** en uso. Los 4 flujos de pruebas viven en `n8n-padre`, carpeta «Simplia Leads SaaS Pruebas».
- **Fase 2 (lo del dueño):** en curso. Hechos: plan Pro y el proyecto de Supabase de pruebas, `fhbprhcqynsqfafceuxk` (punto 1), y la app de PayPhone (punto 6).
- **Fase 4 (llaves nuevas de Supabase):** hecha en los dos entornos. Pruebas, desde el 2026-12-13 (decisión del dueño, 2026-12-11: primero en pruebas). **Producción, el 2026-12-24** (pedido directo del dueño): navegador con la `sb_publishable_…`, n8n y worker BRE con las nuevas, las llaves antiguas apagadas y el secreto JWT antiguo revocado en Auth y en Storage (pasos 5 a 8). El paso 9 (quitar el respaldo «confirmado por Auth»): en pruebas desde el 2026-12-24 y en producción desde el 2026-12-29 (Fase 4).
- **Fase 3:** en curso. Pruebas tiene todas las migraciones, sus datos propios, Vault, los secretos, las 38 funciones, Auth y la API (§16); el esquema se comparó con el de producción (§12.1). La app está publicada en `pruebas.simplialeads.com` (§13.4), las 3 credenciales y los 4 flujos de pruebas existen en `n8n-padre`, con citas y reuniones activas y con `binaryMode` (paso 4), y los 4 negocios ya están copiados (paso 5). Desconectados de producción y conectados en pruebas el 2026-12-12 y 13 (paso 6). La conversación real con el asistente pasó el 2026-12-13 (paso 8). El humo (paso 7) pasó completo el 2026-12-13; los pagos con PayPhone no se probaron, por decisión del dueño. **Meta CAPI, el botón «Probar» con y sin anuncio: sin probar**; lo prueba el dueño más adelante, en pruebas, con Prodeseg Test (§11.4). **Borrar los 4 negocios de producción: hecho el 2026-12-14** por el dueño, después de un arreglo urgente a producción, porque una llave `restrict` de `partner_referrals` lo impedía (paso 6).
- **Fase 5:** **en producción desde el 2026-12-29** («a producción» del dueño de ese día); en pruebas desde el 2026-12-13 (decisión del dueño del 2026-12-13: «ya empieza a hacerlo como tú pretendas»). La etiqueta única (fase 1 del anexo) está desplegada en pruebas y completa: 4 funciones, el parche de n8n en citas y reuniones, el generador de campañas, el catálogo de los 4 Chatwoot de prueba y la migración de datos (49 conversaciones a una sola etiqueta). La batería de QA ya corre contra pruebas (§14.7) y la pagó la clave de QA del negocio desde el 2026-12-14 (§14.8); la primera corrida conversacional confirmó una sola etiqueta en los 7 escenarios. Las fases 4 a 9 del anexo subieron con ella (`docs/operacion/BANDEJAS_Y_APROBACIONES.md` §8); el humo lo hace el dueño.
- **Publicación del 2026-12-29 («a producción» del dueño): producción quedó igual que pruebas.** Subieron 38 migraciones,
  38 funciones (42 en total, las mismas en los dos y con el mismo `verify_jwt`: 32 sin él y 10 con él), los 7 parches de n8n
  en citas y reuniones más el generador de campañas, los tres pasos de datos (§4, política 12) y la app. Después:
  `LEGAL_SYNC_SECRET` y `LEGAL_SYNC_PEER_URL` en producción (los cuatro textos legales quedaron «Igual»), los tipos
  regenerados desde producción, el flujo de campañas exportado y el envío del seguimiento desde el Historial (migración
  `20261229170000`). Lo único que sigue siendo solo de pruebas: Test 100 y Prodeseg Test configurados de punta a punta el
  2026-12-26 (§17; versiones publicadas 5 y 9), con su seguimiento automático y su recordatorio al asesor encendidos.
  Esos negocios no existen en producción.

**Para qué existe:** hoy todo se despliega directo a producción, y los negocios de prueba viven ahí mismo, junto a los clientes reales. Con este entorno:
- producción no se toca;
- los cambios grandes, empezando por los de los TXT del dueño (etiqueta única, bandejas, aprobaciones), se construyen y se prueban en un entorno aparte, con su propia base, sus propios flujos de n8n y su propia URL;
- suben a producción solo cuando el dueño dice **«a producción»**.

---

## 1. Decisiones del dueño (2026-12-08 a 2026-12-11)

- **Producción se queda como está.** Solo los **arreglos urgentes** van directo a producción: una falla que afecta a un cliente real, con `npm run check` en verde. Todo lo demás pasa primero por pruebas.
- **Negocios que se mudan a pruebas:** todos los de «Empresas → Suscripciones → Clientes» menos Test 3 Leads SaaS, Prodeseg y Metrovalores. Son **Prodeseg Test, Test 100, Test 4 y testpayhone**.
  - Clínica Buena Vida y Estudio Contable Horizonte están en «Pruebas», no en «Clientes», y se quedan en producción: son las cuentas de los videos de las guías.
- **Mismo servidor de Vultr.** Los 5 Chatwoot de prueba (`chatwoot-test1` a `chatwoot-test5`) se apagan cuando no se usan.
  - **Solo esos 5 quedan exentos de avisos:** si se caen, no llega ningún correo ni alerta, y al prenderlos todo vuelve a funcionar solo.
  - **Cualquier otro Chatwoot, Cloud o autoalojado, que se caiga sigue avisando** como hoy.
- **El mismo n8n (`n8n-padre`), con una carpeta para pruebas** (2026-12-10). Un n8n aparte para pruebas se descartó; lo que el compartido no aísla, y se acepta, está en §14.2:
  - la carpeta «Simplia Leads SaaS Pruebas» tiene los mismos 4 flujos, con el nombre de producción más « - Entorno Pruebas»;
  - **cambian los webhooks:** pruebas tiene sus propias rutas, y los webhooks viejos de `chatwoot-test2` a `chatwoot-test5` se borran por API y se crean los nuevos;
  - la base de datos de los flujos de pruebas es la de pruebas: Postgres, Supabase y el secreto de cobros tienen credenciales propias;
  - Redis, Gmail y WhatsApp usan las mismas credenciales que producción;
  - el flujo de errores de pruebas es la copia de pruebas, y su aviso por WhatsApp dice que es de pruebas: lleva el nombre del flujo que falló, con su sufijo;
  - el onboarding sigue pidiendo la clave de OpenAI del negocio y usando la de Simplia, igual que hoy.

  Por qué esto alcanza y qué no aísla: §14.2.
- **Supabase:** un segundo proyecto en la misma organización, que pasa a plan Pro.
- **Llaves nuevas de Supabase, primero en pruebas** (2026-12-11). El código ya las usa en la rama. Pruebas se arma con ellas y apaga las antiguas desde el principio; producción cambia con «a producción», antes de que Supabase retire las antiguas (Fase 4).

---

## 2. Cómo queda

| Pieza | Producción (no cambia) | Pruebas |
|---|---|---|
| App | `simplialeads.com` (Worker `simplia-leads-saas`) | **`pruebas.simplialeads.com`** (Worker `simplia-leads-saas-pruebas`), con la banda «ENTORNO DE PRUEBAS» y sin indexar |
| Supabase | `imfgvtcqisknzuyzhsur` | «Simplia Leads SaaS Pruebas», `fhbprhcqynsqfafceuxk`: misma organización, us-east-2, cómputo Micro, Postgres 17 |
| n8n | `n8n-padre`, carpeta «Simplia Leads SaaS» | El mismo `n8n-padre`, carpeta «Simplia Leads SaaS Pruebas»: los 4 flujos con « - Entorno Pruebas», sus rutas de webhook y sus credenciales de base de datos |
| Chatwoot | Cloud (Prodeseg, Metrovalores) y `chatwoot-test1` (Test 3) | `chatwoot-test2` a `chatwoot-test5`, apagables |
| Negocios | Prodeseg, Metrovalores, Test 3 y las 2 demos | Prodeseg Test (test3), Test 100 (test5), Test 4 (test2) y testpayhone (test4) |
| Correo | SES | SES con el mismo usuario SMTP que producción (decisión del dueño, 2026-12-11), solo a destinatarios permitidos y con «[PRUEBAS]» en el asunto |
| OpenAI | La global de Simplia y, por negocio, la del negocio y la de Simplia | La misma estructura: la global de pruebas (proyecto «SimpliaLeads Pruebas») y, por negocio de prueba, su clave del negocio y su clave de Simplia, distintas, para saber el costo exacto de cada prueba (decisión del dueño, 2026-12-12). Sin presupuesto en OpenAI: el gasto lo frena la regla de costo y aprobación |
| PayPhone | App en producción | App nueva en modo «Prueba» |
| Alertas | Como hoy para todo Chatwoot. **Excepción: los 5 de prueba**, cuya caída solo se registra | Las de la base (cron) solo se registran. Las de n8n salen al dueño marcadas con « - Entorno Pruebas» en el nombre del flujo (§11.5) |
| healthchecks.io y Partners | Sí | No |
| Worker de scraping | Cloud Run | No por ahora: los 4 negocios ya terminaron su onboarding |

---

## 3. Costos: qué se paga y cómo cobra Supabase

Documentación oficial de Supabase, consultada el 2026-12-09. El pedido para la gerencia (qué resuelve, por qué no hacerlo gratis y los pasos después de aprobar) está en [`SUPABASE_PRO_Y_RESPALDOS_PARA_GERENCIA_2026-08-21.md`](../operations/SUPABASE_PRO_Y_RESPALDOS_PARA_GERENCIA_2026-08-21.md).

- **Plan Pro:** US$25 fijos al mes **por organización**, no por proyecto. Se cobra por adelantado.
- **Cómputo:** cada proyecto es un servidor propio y se cobra **por hora**, a mes vencido.

  | Tamaño | Precio | Memoria |
  |---|---|---|
  | Micro | US$0,01344/h, unos US$10 al mes | 1 GB |
  | Small | US$0,0206/h, unos US$15 al mes | 2 GB |
  | Medium | unos US$60 al mes | — |

- **Crédito de cómputo:** Pro incluye US$10 al mes, que alcanzan para un Micro. No se acumula.

| | Producción en Micro | Producción en Small (opcional) |
|---|---|---|
| Plan Pro | 25 | 25 |
| Cómputo de producción | 10 | 15 |
| Cómputo de pruebas (Micro) | 10 | 10 |
| Crédito de cómputo | −10 | −10 |
| **Total Supabase al mes** | **US$35** | **US$40** |

**Otros costos:**
- n8n y Chatwoot de pruebas: US$0, porque van en el mismo servidor.
- OpenAI de pruebas: según uso, en su propio proyecto. Sin presupuesto en el panel de OpenAI (decisión del dueño, 2026-12-12): toda llamada al modelo ya exige la plantilla de costo y su «aprobado».
- Cloudflare, Turnstile, Faro, SES y PayPhone en modo prueba: US$0 o centavos.

**¿Es fijo todos los meses?** Casi: solo varía según los días del mes (744 h en uno de 31 días, 672 h en febrero).
- **Lo que no se cobra:** el uso, mientras el **tope de gasto** esté encendido, que en Pro viene encendido.
- **Lo que el tope no frena:**
  - el cómputo;
  - los complementos que uno activa (dominio propio, IPv4, PITR). No activamos ninguno.
- **Lo incluido:**
  - por organización: 250 GB de tráfico, 100 000 usuarios activos y 100 GB de archivos;
  - por proyecto: 8 GB de disco. El extra cuesta US$0,125 por GB al mes.
- **Uso real** (2026-12-09): la base de producción pesa 167 MB (2 % de 8 GB) y hay 21 usuarios.

**Cómo crece:** por escalones de cómputo de producción, no por cliente: Micro (35) → Small (40) → Medium (85). Se puede subir o bajar en cualquier momento, cobrado por hora.

**Pago:** solo con tarjeta de crédito, en dólares, cobrada desde Singapur, así que la tarjeta debe aceptar pagos internacionales. En Ecuador el banco puede sumar el IVA de servicios digitales.

**Avisos:**
- **Producción está en Nano.** En Pro, Nano se cobra igual que Micro. Conviene subirla a Micro: mismo precio y el doble de memoria. El cambio reinicia la base unos minutos, así que se hace en un horario tranquilo.
- **Small es opcional.** Lo recomienda [`ESCALABILIDAD_Y_CAPACIDAD.md`](../architecture/ESCALABILIDAD_Y_CAPACIDAD.md) §4 tras la caída del 2026-12-01.
- **La memoria del servidor de Vultr no se mide** (decisión del dueño, 2026-12-12; [capacidad](../architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md) §14). Con n8n compartido, pruebas no suma un n8n; suma la carga de sus flujos y el Chatwoot que se prenda. Si con uno prendido aparecen las alertas `timeout exceeded when trying to connect`, habrá que agrandar el servidor o sacar los Chatwoot de prueba, y eso sí cambia el costo.

---

## 4. Políticas

1. **Una rama de GitHub por entorno, y una sola fuente de código.**

   | Rama | Entorno | Qué tiene |
   |---|---|---|
   | `main` | Producción (`simplialeads.com`, `imfgvtcqisknzuyzhsur`, `n8n-padre`) | Exactamente lo que está en producción |
   | `staging` | Pruebas (`pruebas.simplialeads.com`, el proyecto de pruebas, los flujos « - Entorno Pruebas» de `n8n-padre`) | Exactamente lo que está en pruebas: `main` más lo que se está probando |
   | `feat/…`, `fix/…` | Ninguno | El trabajo en curso. Nunca se publica directo |

   - **El camino de todo cambio** (detalle en [`CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md`](CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md)):
     1. rama de trabajo desde `staging`;
     2. pull request a `staging`, con «Verificación» (lo mismo que `npm run check`, en trabajos paralelos de GitHub) en verde; al unirse, GitHub borra la rama remota, y la local y su carpeta se borran en ese momento;
     3. se publica en pruebas y se revisa;
     4. «a producción»;
     5. pull request de `staging` a `main`: su «Verificación» pasa en segundos, porque es el mismo código ya verificado;
     6. **al unirse, Cloudflare Workers Builds publica la app en ~4 min**; migraciones, funciones y n8n van enseguida (política 12).
   - `main` y `staging` no aceptan push directo, force-push ni borrado: todo entra por pull request.
   - **La rama no cambia sola la base ni el n8n:** el código es el mismo en las dos ramas. Lo que apunta a un entorno es el comando:
     - `npm run deploy:staging` o `--env=pruebas`, con las llaves y la configuración de pruebas;
     - `scripts/deploy-production.mjs` o `--env=produccion --confirmar-produccion`, con las de producción. La app de producción además se publica sola al unir a `main` (Workers Builds); `deploy:prod` solo comprueba que quedó viva (`-- --publicar` publica, solo si Cloudflare falló).
   - **Cada comando que publica o escribe exige la rama de su entorno.** Además pide que no haya cambios sin confirmar y que el commit sea el mismo que está en GitHub, así que hay que hacer push antes de publicar.
     - Pruebas exige además contener `origin/main`.
     - La regla vive en un solo lugar: `branchProblems` de `scripts/lib/environment.mjs`. Desde `feat/…` no se puede publicar en ningún entorno.
   - Así, lo que corre en cada entorno es siempre un commit de su rama, visible en GitHub, y `/version.json` dice cuál.
2. **Arreglo urgente** (una falla que afecta a un cliente real):
   - rama `fix/…` desde `main` → pull request a `main` → se publica en producción, con `npm run check` en verde;
   - enseguida se integra `main` en `staging`. Si no, pruebas se niega a publicar, porque `staging` ya no contiene `origin/main`.
3. **Aislamiento.**
   - Cada entorno tiene sus propias llaves, Vault, secretos, credenciales de n8n, tokens de webhook y destinos de cron.
   - **Excepción: el usuario SMTP de SES es el mismo** (decisión del dueño, 2026-12-11). Lo que sale de pruebas ya pasa por `guardOutgoingEmail`, y uno propio solo serviría para revocarlo por separado. Si se rota su contraseña, se cambia en los dos entornos.
   - Un Chatwoot nunca está conectado a los dos entornos.
4. **Datos.**
   - En pruebas solo hay negocios de prueba, y la copia rechaza cualquier negocio fuera de su lista.
   - Nunca se copian secretos ni las audiencias de las campañas.
   - Nada viaja de pruebas a producción.
5. **Nada de pruebas llega a gente real:**
   - el correo sale solo a direcciones permitidas;
   - Meta CAPI es la excepción: funciona como en producción (decisión del dueño, 2026-12-13, §11.4), salvo que `META_TEST_EVENT_CODE` esté cargado;
   - PayPhone solo en modo prueba;
   - las campañas copiadas quedan en pausa;
   - las alertas no salen.
6. **Los scripts piden el entorno.** Todo script que escribe exige `--env=pruebas|produccion`, y producción además `--confirmar-produccion`. También exige la rama del entorno (política 1).
7. **Migraciones.**
   - Primero en pruebas y después en producción. Una comparación de esquemas entre los dos detecta la deriva.
   - Si un arreglo urgente dejó en producción una migración más nueva, al promover se usa `db push --include-all`. Por eso cada migración debe poder aplicarse en cualquier orden respecto de las urgentes.
8. **Costo de modelo:** la plantilla de costo y el «aprobado» aplican igual en pruebas ([`BATERIA_CONVERSACIONAL.md`](../qa/BATERIA_CONVERSACIONAL.md)).
9. **Siempre se nota en qué entorno estás:**
   - la app muestra una banda fija, el título lleva «[PRUEBAS]» y tiene `noindex`;
   - los correos llevan «[PRUEBAS]» en el asunto;
   - el host de la app dice «pruebas», y en n8n los flujos y las credenciales de pruebas llevan « - Entorno Pruebas».
10. **Encender y apagar** se hace contenedor por contenedor en Coolify.
    - **El servidor de Vultr nunca se apaga**: ahí vive el n8n de los clientes reales.
    - Solo se prende lo que se va a usar: el Chatwoot del negocio que se prueba. `n8n-padre` está siempre prendido, porque es el de los clientes.
11. **Documentación:** lo que vive solo en pruebas lleva la marca «(solo en pruebas)» hasta que sube.
12. **Publicar es un solo comando: `node scripts/publicar.mjs`** (2026-12-27). Compara lo que se publica con lo que
    el entorno ya tiene y publica solo la diferencia: lo que ya está no se vuelve a tocar, y nada va en una lista a mano.
    - **Sin `--apply` es la auditoría:** no escribe nada y dice qué falta. Con `--apply` publica y se detiene en el
      primer fallo. Pruebas exige la rama `staging`; producción, la rama `main`, `--confirmar-produccion` y el «a
      producción» del dueño (política 1). `--solo=migraciones,funciones,n8n,app,datos,humo` limita los pasos.
    - **El orden de siempre**, desde la rama del entorno; en producción, enseguida después de unir el PR de `staging`
      a `main`:

      | Paso | Cómo sabe qué falta | Con `--apply` |
      |---|---|---|
      | Respaldo | El último respaldo completo del entorno (Management API, solo lectura) | Sin uno de las últimas 26 h, o PITR, no escribe nada |
      | Migraciones | Las del repo contra las aplicadas | `db push`, y vuelve a comparar |
      | Funciones | Las que no existen, las que cambian con lo que se publica y aquellas cuyo código, o lo que importan al correr (sin `import type`), entró en la rama después de su último despliegue | Antes comprueba que el entorno tenga los secretos que leen; despliega 4 a la vez, cada una con su `verify_jwt` (`functionDeployPlan`), y compara lo vivo |
      | n8n | `citas` y `reuniones`: busca qué versión de git está viva y encadena los parches agregados después, probados en memoria. `campanas` y `soporte-tecnico`: el ensayo de su generador | La cadena pasa por `n8n_guarded_deploy.mjs` (notas intactas, respaldo, relee; §14.10); los generadores con `--apply`; al final, `verify:n8n`. En producción recuerda exportar y abrir el PR |
      | App | Pruebas: si cambió algo que la compila desde el commit que sirve `/version.json`. Producción: la publica Cloudflare al unir a `main` (~4 min) | Pruebas: `deploy:staging`, y comprueba `/version.json`. Producción: `deploy-production.mjs` comprueba |
      | Datos | El ensayo de cada paso de la subida (`scripts/lib/release-steps.mjs`): «Nada pendiente.» como última línea de su salida es «hecho». Con migraciones pendientes, espera a que se apliquen | Lo aplica y repite el ensayo. Los pasos a mano se listan al final |
      | Humo | La sonda de quién entra como servicio (`probe-service-caller-auth.mjs`) contra lo vivo. Una función de los cron que el entorno todavía no tiene responde 404: en la auditoría queda «se comprueba al desplegar», no es una falla. Solo vale si la sonda terminó: su última línea (`done`) cuenta las pruebas que corrió, y una sonda que se cae a mitad de camino no pasa | La misma sonda, después de desplegar: ahí un 404 sí es una falla. Si algo falla, muestra las líneas que fallaron |

    - **Por qué calcula y no lista.** El 2026-12-27 la auditoría encontró 13 funciones de pruebas con un paquete
      anterior a `staging`: cambió un archivo de `_shared/` que importan, y la lista hecha a mano de cada PR no las
      incluyó. Con la regla de la tabla salen solas.
    - **Un secreto con respaldo** (`fallback` en `FUNCTION_SECRET_PLAN`) no falta si el entorno tiene el respaldo. El
      código de Microsoft y Meta lee `OAUTH_STATE_SECRET ?? GOOGLE_OAUTH_STATE_SECRET`, y producción solo tiene el
      segundo (2026-12-27). `publishPlan.test.mjs` comprueba que el código lea de verdad el respaldo declarado.
    - **Medido el 2026-12-27:** la auditoría de pruebas tarda 36 s y la de producción 11 s. Con migraciones pendientes
      no ensaya los datos. La primera publicación en pruebas con `--apply` tardó 2 min 29 s: una función, el
      catálogo de los 4 Chatwoot y las 28 entradas del espejo del Historial (`BANDEJAS_Y_APROBACIONES.md` §8).
    - **La auditoría de producción se detuvo en el humo sin decir por qué** (2026-12-27): `lead-attend-reminder-sweep`,
      que la subida despliega por primera vez, respondía 404 a la sonda, y el mensaje mostraba solo las últimas 12 líneas
      de su salida, todas correctas. Ahora una función que el entorno aún no tiene espera su despliegue, y una falla
      muestra sus propias líneas (`probeVerdict` en `scripts/lib/publish-plan.mjs`, con su prueba).
    - **Un script que corre `publicar` termina con `process.exitCode`, nunca con `process.exit()` después de usar la
      red.** En Windows, Node 24 aborta al salir si una conexión de fetch se está cerrando («Assertion failed:
      !(handle->flags & UV_HANDLE_CLOSING)», código 3221226505), y `publicar` leía como fallo un ensayo que había
      dicho «Nada pendiente.». Lo vigila `publishPlan.test.mjs`, que toma la lista de `RELEASE_STEPS` y de los
      generadores.
    - **Pasos de datos de esta subida**, en orden (`RELEASE_STEPS`). Un script se queda en la lista después de
      correr, porque su ensayo dirá «Nada pendiente.»; un paso a mano se borra cuando está hecho en los dos entornos.
      1. `catalogo-chatwoot`: las etiquetas, los atributos y las descripciones nuevos en el Chatwoot de cada negocio
         conectado (`scripts/chatwoot_catalog_backfill.mjs`);
      2. `espejo-historial`: lleva a Chatwoot la etiqueta, `en_historial` y `agente` apagado de las entradas que la
         migración `20261216110000` pasó al Historial sin espejo (`scripts/sync_history_mirror.mjs`; no manda
         mensajes y solo resuelve la conversación en una venta);
      3. `una-etiqueta`: una sola etiqueta de la política en cada conversación, después de n8n;
      4. a mano, sin script todavía: completar con Graph el `campaign_id` de las atribuciones rellenadas hacia atrás
         (`docs/integraciones/META_ADS_Y_CAPI.md` §11). No rompe nada: esas filas no entran al cruce con Meta Ads.

      Los pasos a mano de la subida del 2026-12-29 ya se hicieron en los dos entornos y salieron de la lista: la QA del
      dueño (dijo «a producción»), el envío del seguimiento desde el Historial (migración `20261229170000`) y las
      tablas nuevas en `TABLE_PLAN` con la foto del catálogo de producción del 2026-12-29 (§15.5).

---

## 5. Cómo se entra y cómo funciona cada cosa en pruebas

| Cosa | En pruebas |
|---|---|
| **Entrar** | En `https://pruebas.simplialeads.com`, con el mismo correo que en producción. La primera vez, «¿Olvidaste tu contraseña?»; ese correo solo llega si la dirección está en `EMAIL_ALLOWED_RECIPIENTS` (§15.3). Simplia vuelve a registrar el MFA, porque las llaves de MFA no se copian |
| **Dashboard de Prodeseg Test** | Su dueño y su asesor ven sus conversaciones con el historial copiado. Lo nuevo entra cuando `chatwoot-test3` está prendido. Igual para Test 100, Test 4 y testpayhone |
| **PayPhone** | App de Developer en modo «Prueba», con las tarjetas de prueba del portal. La transferencia manual se prueba completa con una cuenta bancaria ficticia |
| **Chatwoot** | Se prende en Coolify el contenedor del negocio. En 5 minutos o menos el sistema lo vuelve a ver |
| **El asistente** | Responde con los flujos « - Entorno Pruebas» activos y la clave de OpenAI de pruebas. Cada conversación que llama al modelo pide antes la plantilla de costo |
| **Correo de la plataforma** | Por SES, solo a la lista permitida y con «[PRUEBAS]». Lo demás se bloquea y queda registrado |
| **Correo y calendario del negocio** | Se reconectan en pruebas (Integraciones → Correo), después de registrar la dirección de retorno de pruebas en la app OAuth del negocio: en Google, «Authorized redirect URIs» del cliente OAuth; en Microsoft, Azure → Authentication → Redirect URI de tipo Web. Son `https://fhbprhcqynsqfafceuxk.supabase.co/functions/v1/google-calendar-oauth-callback` y `…/microsoft-oauth-callback`; la pantalla de la app las muestra («OAuth Redirect URL»). **Es distinta de la de producción** porque la recibe la función del proyecto que guarda el token en su Vault: con la de producción, el token quedaría en producción. Se agrega sin quitar la de producción. Client ID y secret son los mismos; si el secret ya no se puede ver, se crea otro en el mismo cliente |
| **Meta Ads y CAPI** | Se conectan pegando el token, sin dirección de retorno. CAPI funciona como en producción (decisión del dueño, 2026-12-13): los eventos llegan al conjunto de datos del negocio como reales. Con `META_TEST_EVENT_CODE` en las funciones de pruebas (el código de «Eventos de prueba» del conjunto de datos), todo evento saldría como prueba; hoy no está cargado |
| **Turnstile y Faro** | Mismo widget con el host de pruebas agregado; Faro con `environment = pruebas` |

---

## 6. Lo que obliga a cambiar código antes de crear el entorno

Verificado en el repo y en producción, solo en lectura, el 2026-12-08 y el 2026-12-09.

1. **Pruebas hablaría con el n8n real.** `_shared/n8n.ts` y `_shared/n8n-bot-webhook.ts` fijan el n8n de producción.
2. **Los flujos de n8n traen fija la URL de producción 76 veces,** también dentro de nodos Code, y usan credenciales llamadas «Production».
3. **Seis migraciones no se podían repetir en un proyecto nuevo.** Resuelto en la rama, §12:
   - `20261026150000` exigía el negocio «Prodeseg»;
   - `20260914060000`, `…080000`, `…090000` y `…100000` abortaban si faltaba un job que reprogramaban;
   - `20260426190000` dejaba los cron apuntando a un proyecto viejo.
4. **Algunas migraciones siembran datos reales:** destinatarios de alertas, cuentas bancarias y el emisor de facturas.
5. **Valores que caen en producción si faltan:**
   - en las funciones: `APP_BASE_URL`/`APP_PUBLIC_URL` (dos nombres para lo mismo), `N8N_BASE_URL`, `EMAIL_ASSET_BASE_URL` y `BILLING_REPLY_DOMAIN`. Resuelto en la rama, §11;
   - en los scripts: unos 100 apuntan a producción;
   - `wrangler.jsonc` tenía un solo Worker. Resuelto en la rama, §13.
6. **Llaves de Supabase:** Supabase retira las llaves antiguas (`anon`/`service_role` JWT) a inicios de 2027, y los cron, el navegador y las funciones dependían de ellas. Ver la Fase 4.
7. **`chatwoot-sync` crea su webhook en Chatwoot una sola vez**, cuando `webhook_routed_at` está vacío. Retirar los webhooks de producción de test2 a test5 no se deshace solo.
8. **Apagar un Chatwoot no borra nada:** la reconciliación solo corre con el inventario completo.

---

## 7. Fases

### Fase 0 — Arreglo urgente de seguridad (hecho, 2026-12-09)

Seis funciones de producción dejaban entrar como el cron a cualquiera con un token inventado. Se arregló y se desplegó como urgente. El detalle está en la sección «Seguridad: quién entra como servicio».

### Fase 1 — El repositorio sabe en qué entorno corre (en producción desde el 2026-12-13)

Se construyó en la rama `feat/entorno-de-pruebas`, que salió de `main`.

1. **Identidad del entorno. Construido; detalle en §11.**
   - funciones: `_shared/environment.ts` lee `APP_ENV` (`production` por defecto, o `staging`); en pruebas, una variable faltante es un error;
   - SQL: `public.app_environment()`;
   - navegador: `VITE_APP_ENV` y una banda fija.
2. **Quitar lo fijo. Construido.**
   - `resolveN8nBaseUrl()` y `n8nBotWebhookBaseUrls()` reemplazan la constante;
   - `APP_BASE_URL` queda como único nombre;
   - el correo y la facturación salen del entorno;
   - `scripts/deploy-production.mjs` comprueba `simplialeads.com` (§13.3).
3. **Salidas seguras en pruebas. Construido.**
   - el correo de los tres caminos (SES, buzón del negocio y `lead-payments-api`) sale solo a `EMAIL_ALLOWED_RECIPIENTS` y con «[PRUEBAS]»;
   - `n8n_alert_targets()` no cae en los destinatarios sembrados;
   - Meta CAPI: con `META_TEST_EVENT_CODE`, todo evento sale como prueba; sin él, como en producción (§11.4).
4. **Los 5 Chatwoot de prueba pueden estar apagados** (en los dos entornos). Ningún otro queda exento. **En producción desde el 2026-12-13.** Cómo funciona, la evidencia y cómo se desplegó: §10.
5. **Migraciones repetibles. Construido; detalle en §12.** Guardas en las seis del §6, sin efecto en producción, que ya las corrió. `migrationsReplayGuards.test.mjs` vigila las nuevas.
6. **App de pruebas. Construido; detalle en §13.** Se publica en la Fase 3.
   - `wrangler.staging.jsonc` (Worker propio) y `.env.staging`;
   - los scripts `build:staging` y `deploy:staging`, con una regla que frena un build de pruebas que reciba el Supabase de producción;
   - `noindex` y `robots.txt` con `Disallow: /`.
7. **Scripts por entorno. Construido; detalle en §14.**
   - `scripts/lib/environment.mjs`: escribir exige `--env`, y producción además `--confirmar-produccion`;
   - las llaves de pruebas salen solo de `.env.pruebas.local`;
   - ningún script nuevo trae fija una dirección de producción;
   - los 39 scripts fechados quedan marcados «solo producción»;
   - `n8n_set_wait_seconds.mjs` pasa a `--perfil-rapido|--perfil-normal`, y es un ensayo sin `--apply`.
8. **n8n por entorno. Construido; detalle en §14.** `scripts/n8n/environment-variant.mjs` arma la versión de pruebas a partir del JSON versionado, con el mapa sin secretos `n8n/environments/pruebas.json`.
   - Tiene su inversa, así que los mismos parches y `verify:n8n` sirven en pruebas.
   - `--crear` crea en `n8n-padre` los 4 flujos de pruebas, con « - Entorno Pruebas» en el nombre y sus propias rutas de webhook.
   - `--adoptar` pone la variante sobre una copia hecha con «Duplicate» en la interfaz de n8n, que conserva `binaryMode` (la API pública lo descarta al crear, §14.2).
9. **Copia de negocios. Construido; detalle en §15.** `scripts/pruebas/clonar-negocios.mjs`:
   - lee producción solo con GET y escribe en pruebas por Postgres, en una transacción en modo replica;
   - corre en ensayo salvo con `--apply`, y solo acepta los 4 ids;
   - cada tabla de un negocio está decidida en `scripts/pruebas/clone-plan.mjs`, y una nueva sin decidir la detiene;
   - no copia secretos, colas, audiencias ni tokens de webhook. Copia las campañas en pausa;
   - crea los usuarios con el mismo id y correo, sin contraseña.
10. **Preparación del proyecto. Construido; detalle en §16.** `scripts/pruebas/preparar-proyecto.mjs`:
    - rechaza producción, y a producción solo le lee (funciones, ajustes de Auth sin secretos y nombres de secretos);
    - pone los secretos de las funciones: cada variable que leen está clasificada, y lo generado se escribe una sola vez;
    - despliega las funciones con el `verify_jwt` vivo de producción;
    - configura Auth (ajustes sin secreto, plantillas, redirecciones y el gancho de correo con su secreto);
    - aplica los datos propios de pruebas (entorno, emisor y cuenta ficticios, cobranza en ensayo, avisos y Partners apagados);
    - imprime el SQL de Vault para el dueño.
11. **El resto de la documentación. Hecho (2026-12-10):**
    - `CAPACIDAD_Y_RESILIENCIA_N8N.md` §14.2: n8n compartido, con la carpeta de pruebas, qué Chatwoot va a cada entorno y qué no aísla;
    - `BILLING_PAYMENTS_TEST_PLAN.md`: los pagos se prueban en pruebas (PayPhone en modo «Prueba», cuenta y emisor ficticios, cobranza en ensayo);
    - `RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md` §4.1: Pro, 8 GB por proyecto y el tope de gasto;
    - `.env.example`: qué archivo usa cada entorno, y que los secretos de pruebas los carga `preparar-proyecto.mjs`;
    - `MIGRACION_DOMINIO_SIMPLIALEADS.md` §7 ya tenía el host de pruebas.
    - `BANDEJAS_Y_APROBACIONES.md` §8 (el destino pasa a pruebas) se actualiza en la Fase 5, en `feat/una-etiqueta-y-bandejas`: ese documento solo existe en esa rama.
12. **Qué subió a producción de esta fase.** Casi todo es inerte en producción (§11.6). Cambian algo:
    - la exención de los 5 Chatwoot de prueba (§10.6), que subió primero, el 2026-12-13;
    - `log_retention.database_limit_mb` de 500 a 8192, con la migración `20261210120000_log_retention_pro_disk_limit.sql` (`RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md` §4.1).

    **El resto subió el 2026-12-13** («a producción» del dueño del 2026-12-13), en el orden de la política 12 (§4), junto con la Fase 4 (pasos 1 a 3), el arreglo de §9.8, la conexión de Chatwoot a un negocio que ya pagó y el aviso de Equipo (§11.3):
    1. `staging` → `main` (PR #80, `bc88b7ea`) y `npm run check` en verde sobre `main`.
    2. **`db push`** (00:39 UTC): 5 migraciones, ni una más (`--dry-run` antes): `20261209140000_n8n_error_logs_redact_secrets`, `20261209160000_app_environment`, `20261210120000_log_retention_pro_disk_limit`, `20261211120000_cron_service_key` y `20261211130000_converge_schema_with_production`. Comprobado después: `app_environment()` = `production`, `database_limit_mb` = 8192, los 19 cron HTTP con `cron_service_headers()` y 0 credenciales en claro en `n8n_error_logs`.
    3. **Las 38 funciones** (00:39 a 00:42 UTC), en dos tandas explícitas: 29 con `--no-verify-jwt` (las 18 de antes y 11 de los cron que se apagan) y 9 con él. Leído en vivo después: 29 y 9, las 38 actualizadas en esa hora, ninguna fuera de lugar.
    4. **La sonda** (`probe-service-caller-auth.mjs`, producción): 35 de 35 (401 con token inventado y con la `anon` en las 17, y el ensayo con la llave de servicio en 200).
    5. **Los cron siguieron entrando**, con la llave antigua de Vault por el camino «confirmado por Auth»: en los minutos siguientes, solo respuestas 200 y 7 latidos en verde (`reconcile-chatwoot-inventory` y `campaign-dispatch-worker` entre ellos), ninguno con fallas.
    6. **La app** (`deploy-production.mjs`): `bc88b7ea` en `simplialeads.com` (`index-08uZ4bwh.js`), con Faro en el bundle.
    7. `database.types.ts` regenerado desde producción (`gen-database-types.mjs`): solo agrega lo de esas migraciones.
    8. **El archivo `cw.*` se puso al día** (§12.1): la corrida de `archive-onboarding-live-data` de las 00:59 UTC procesó 9 negocios, archivó 4 y no falló ninguno (la anterior, a las 23:59 con el código viejo, falló en 4 y dejó latido verde), y `cw.scheduled_appointments` pasó de 12 a 39 filas.

### Fase 2 — Lo que hace o paga el dueño (pendiente)

1. **Supabase → Billing:**
   - ~~pasar la organización a **Pro**~~: hecho, pagado el 2026-12-09 (la organización «Simplia Leads SaaS» figura en `pro`). Falta comprobar que el tope de gasto esté encendido;
   - ~~crear el proyecto de pruebas~~: **hecho el 2026-12-11** por el dueño en el panel, porque la API de Supabase rechaza crearlo desde la sesión (se intentó el 2026-12-09 y el 2026-12-10). «Simplia Leads SaaS Pruebas», ref `fhbprhcqynsqfafceuxk`, us-east-2, Micro, Postgres 17.12:
     - Data API encendida y «Grant API access to new tables automatically» marcado, igual que producción: varias migraciones viejas cuentan con ese permiso, y las nuevas empiezan con `revoke all` (§12);
     - «Enable RLS on new tables automatically» sin marcar: las migraciones activan la RLS tabla por tabla, como en producción;
     - tipo «Postgres», no OrioleDB;
     - **nació con los dos tipos de llave:** las antiguas («Legacy API keys», `anon` y `service_role` JWT) y las nuevas (`sb_publishable_…`, `sb_secret_…`). Por decisión del dueño (2026-12-11) se arma con las nuevas y las antiguas se apagan al comprobarlo (Fase 4);
     - la contraseña de la base está en `INFRA_CREDENTIALS.md`, sección «Supabase — proyecto de PRUEBAS». La conexión (session pooler `aws-1-us-east-2.pooler.supabase.com:5432`, usuario `postgres.fhbprhcqynsqfafceuxk`), la llave de servicio y el token de la cuenta están en `.env.pruebas.local`, y la URL y la llave publicable (`sb_publishable_…`) en `.env.staging`. En `.env.pruebas.local`, `SUPABASE_SERVICE_ROLE_KEY` pasa a la `sb_secret_…` en la Fase 3. Se comprobó que los scripts los aceptan y que la base responde;
   - ~~subir producción de Nano a Micro~~: **hecho el 2026-12-11** por el dueño. Después del reinicio, producción quedó `ACTIVE_HEALTHY` y sus 19 cron frecuentes al día, sin fallas seguidas. Los dos proyectos están en Micro.
2. **Vultr y `n8n-padre`:**
   - ~~medir la memoria usada del servidor~~: **descartado por el dueño el 2026-12-12** (§3);
   - ~~segunda clave de API de `n8n-padre`~~: **hecha el 2026-12-11** («Simplia Leads SaaS Entorno Pruebas»), guardada en `.env.pruebas.local` (`N8N_API_KEY`) y en `INFRA_CREDENTIALS.md`. Comprobado: el cargador la acepta (no es la de producción) y `n8n-padre` responde 200. La de producción no se usa desde pruebas (§14.1).
3. **Cloudflare:** nada que crear para n8n. `pruebas.simplialeads.com` lo conecta `wrangler` al publicar la app (§13.3).
4. ~~**OpenAI**~~: **hecho el 2026-12-11.** Proyecto «SimpliaLeads Pruebas» con una clave de cuenta de servicio (`sk-svcacct-…`), guardada en `.env.pruebas.local` (`OPENAI_API_KEY`). Se comprobó con `GET /v1/models` (200), que no llama a ningún modelo ni cuesta. Es la clave global de las funciones de pruebas (onboarding, catálogo y reportes con IA), igual que `OPENAI_API_KEY` en producción. **No va en los negocios** (decisión del dueño, 2026-12-12): cada negocio de prueba lleva sus dos claves propias, como en producción, «OpenAI de Simplia» en `/admin` y la del negocio en Asistente de Ventas → Cuenta y objetivo, distintas entre sí, para que el costo de cada prueba se vea por separado. Las crea el dueño en OpenAI, todas «Owned by: Service account»: lo más claro es un proyecto por negocio de prueba con dos claves, «negocio» y «Simplia» (OpenAI muestra el uso por proyecto y por clave). **Sin presupuesto ni alerta en OpenAI** (decisión del dueño, 2026-12-12): la regla de costo y aprobación ya frena cada llamada al modelo.
5. ~~**AWS SES**~~: **resuelto el 2026-12-11** sin crear nada: pruebas usa el mismo usuario SMTP que producción (§«Políticas», 3), ya en `.env.pruebas.local`. El host y el puerto son los del código (`email-smtp.us-east-2.amazonaws.com:587`).
6. ~~**PayPhone Developer**~~: **hecho el 2026-12-10.** App «SimpliaLeads - Pruebas Checkout», en modo «Prueba» y **de tipo «Web»**, con dominio `https://pruebas.simplialeads.com`, respuesta en `https://pruebas.simplialeads.com/checkout/status` y un probador. Su token y su store id ya están en `.env.pruebas.local` (`PAYPHONE_TOKEN`, `PAYPHONE_STORE_ID`). El store id es el de producción, porque es el de la tienda, no el de la app. El proxy no hace falta, porque la cobranza corre en ensayo.
   - **No sirve «SimpliaLeads - Pruebas Cobros»** (revisado el 2026-12-10). Se creó con `docs/cobros/GUIA_PAYPHONE_PARA_NEGOCIOS.md`, que la hace de tipo «Api» para los links de Cobros en el chat. La Cajita y el Botón del checkout exigen tipo «Web»: una app «Api» responde 401 (SL-PMO-002 §30). Además, Test 3, que se queda en producción, la usa en su Vault (`payphone_link_token`), así que cambiarle dominio o respuesta tocaría producción.
   - Para probar Cobros en el chat en pruebas, el negocio de pruebas carga en su Vault el token de esa app «Api» u otra nueva. Esos links no usan dominio ni respuesta.
7. **Turnstile y Grafana Faro:**
   - ~~Turnstile~~: **hecho el 2026-12-11 por la API de Cloudflare**: el widget «SimpliaLeads Free Trial» (la misma llave del sitio de `.env.staging` y `.env.production`) incluye `pruebas.simplialeads.com`. Se comprobó después que los 9 hosts de antes siguen, y que el modo, la llave del sitio y el secreto no cambiaron. El secreto ya está en `.env.pruebas.local`;
   - ~~Faro~~: **hecho el 2026-12-11** por el dueño: `https://pruebas.simplialeads.com` está en los orígenes permitidos de la app `simplialeads-frontend` de Grafana, junto con los de producción.
8. **`.env.pruebas.local`:** copiarlo de `.env.pruebas.example` y llenarlo:
   - la segunda clave de API de `n8n-padre` (punto 2): ya está. La llave secreta de pruebas (`sb_secret_…`, §14.1) también: se leyó de la Management API el 2026-12-11, sin imprimirla, y abre el proyecto (200 en Auth admin; la publicable da 401);
   - la conexión de Postgres de pruebas, `SUPABASE_DB_URL` (§15.4);
   - un token de la cuenta de Supabase, `SUPABASE_ACCESS_TOKEN` (§16.3);
   - los secretos de las funciones (§16.1): **todos los obligatorios están desde el 2026-12-11.** `EMAIL_ALLOWED_RECIPIENTS` sigue la regla del plan, «Simplia y los usuarios copiados»: el equipo de Simplia (`platform_admin`) y los miembros de los 4 negocios que se mudan, los mismos usuarios que crea la copia (§15). Eran 9 correos, y ninguno es miembro de otro negocio (comprobado en producción el 2026-12-11). Un usuario que se copie o se invite después se suma a la lista: el 2026-12-13 se sumó el asesor que el dueño invitó en Prodeseg Test (10 correos), con `--pasos=secretos --apply`. El 2026-12-22 se sumaron los Operadores 3, 4 y 5 que el dueño invitó en Prodeseg Test (13 correos), igual; la invitación se reenvía desde Equipo con «Reenviar invitación». El código de prueba de Meta, solo si se va a probar CAPI.
9. ~~**Vault de pruebas**~~ (**hecho el 2026-12-11**): correr el SQL que imprime `preparar-proyecto.mjs`, con la llave secreta de pruebas (`sb_secret_…`) pegada donde lo indica (§16.5).
   - La primera vez, `cron_service_key` quedó con el texto de ejemplo, porque el SQL de entonces guardaba lo que hubiera entre comillas. Ahora el SQL lo rechaza, y la herramienta detecta un valor que no sirve e imprime el bloque que lo reemplaza (§16.5).
   - **El dueño lo volvió a correr el mismo día.** `cron_service_key` es la `sb_secret_…` de `.env.pruebas.local` (se compararon sus huellas SHA-256, sin leer el valor), el job `provider-status-chatwoot` se reprogramó y el paso `vault` de la herramienta dice «completo».
10. **`/admin` de pruebas:** cargar los tokens de Chatwoot de test2 a test5, después de retirar los webhooks de producción (Fase 3, paso 6; retirados el 2026-12-12). Las dos claves de OpenAI de cada negocio, propias y distintas, en los mismos sitios que en producción (punto 4).
11. ~~**`n8n-padre`: las 3 credenciales de pruebas**~~: **hechas el 2026-12-12 desde la sesión**, por la API de `n8n-padre` con la clave de pruebas (punto 2), para que ningún secreto pasara por pantalla. Sus valores salen de `.env.pruebas.local`, y los ids ya están en el mapa (§14.2). Redis, Gmail y WhatsApp no se crean: son las de producción.
    - **Postgres:** el session pooler, `ssl: require` con el certificado sin verificar (como la copia de negocios) y 5 conexiones como máximo, para no gastar las del pooler de un Micro.
    - **Supabase API:** la `sb_secret_…`. La credencial manda la llave en `apikey` y en `Authorization: Bearer`, y PostgREST de pruebas acepta las dos formas (comprobado el 2026-12-12: 200).
    - **Secreto de cobros:** encabezado `x-lead-payments-secret`, con un valor nuevo que se escribió en `.env.pruebas.local` (`LEAD_PAYMENTS_WORKER_SECRET`) y se cargó en las funciones (`--pasos=secretos`).

### Fase 3 — Levantar pruebas y mudar los 4 negocios (pendiente)

1. **La Fase 4 va primero** (decisión del dueño, 2026-12-11), y su código ya está en la rama. Al preparar el proyecto:
   - las 17 funciones de los cron se despliegan sin `verify_jwt`;
   - el navegador usa la `sb_publishable_…`, y Vault y los scripts la `sb_secret_…`.

   Las llaves antiguas de pruebas se apagaron el 2026-12-13, después del humo (Fase 4).
2. `db push` de todas las migraciones. Después, comparar esquemas con producción: toda diferencia es deriva y se corrige. **Hecho el 2026-12-11** (§12 y §12.1): dos migraciones reparadas, la deriva corregida con `20261211130000` y la base rehecha desde archivos LF.
3. Preparar el proyecto con `preparar-proyecto.mjs` (§16.3): primero el ensayo, después `--apply` desde la rama `staging`, que ya contiene `main` y la Fase 1. Las funciones que despliega son las de esa rama. El dueño corre el SQL de Vault que imprime. La app: llenar la URL y la llave pública del proyecto en `.env.staging` y publicar con `npm run deploy:staging` (§13).
   - **2026-12-11, hechos:** Vault (el dueño), 22 secretos, las 38 funciones (comprobado el `verify_jwt` de cada una) y Auth (gancho de correo y plantillas).
   - **La sonda de los cron** (`--env=pruebas`) dio 401 con token inventado y con la publicable en 16 de las 17. Encontró tres cosas:
     - la API de pruebas no exponía `cw` ni `bre`, y por eso `meta-capi-sweeper` y `send-scheduled-reports` fallaban. Lo arregla el paso `api` (§16.1);
     - `chatwoot-sync` respondía 400, y además anotaba fallas del cron con cada pedido no autorizado (§9.8);
     - los cron ya entran con `cron_service_key`: `reconcile-chatwoot-inventory`, `campaign-dispatch-worker` y los demás anotan éxitos.
   - **Después de los arreglos, la sonda dio 35 de 35.**
4. En `n8n-padre`, carpeta «Simplia Leads SaaS Pruebas» (§14.2):
   - crear los flujos con `node scripts/n8n/environment-variant.mjs --env=pruebas --crear` y commitear el mapa;
   - comprobar que quedaron en la carpeta y, si no, moverlos ahí;
   - comprobar con `npm run verify:n8n -- --env=pruebas` y `node scripts/n8n_export_workflows.mjs --env=pruebas --check`;
   - activar citas y reuniones;
   - dejar campañas apagadas hasta verificarlas.

   **Hecho el 2026-12-12:**
   - creados por `--crear`: soporte técnico `ChZpznvMMLoevyDH` y campañas `BfQRVzHHHIgcBdvi`, con los mismos nodos que los versionados (16 y 8). Citas y reuniones también se crearon así, pero sin `binaryMode`, y las reemplazaron las copias (abajo);
   - `export --env=pruebas --check` da «igual» en los 4, y el `--check` de producción también;
   - citas y reuniones, activas por API (solo tienen el disparador webhook, en las rutas de pruebas). Campañas sigue apagada, porque es programada. Soporte técnico no necesita estar activo: n8n ejecuta el flujo de errores aunque esté apagado;
   - **la carpeta no se puede comprobar por la API pública:** el dueño los puso en «Simplia Leads SaaS Pruebas» (2026-12-12);
   - **`binaryMode`:** la API pública lo descarta al crear (`N8N_WORKFLOW.md` §0), y `verify:n8n -- --env=pruebas` fallaba en «settings intactos (binaryMode)» en citas y reuniones. El dueño duplicó en n8n los dos flujos de producción y los movió a la carpeta, y `--adoptar` (§14.2) les puso encima la variante: citas `RIl40Uu1ACNeKWH4` y reuniones `Iu971mi0ZTPIXYcw`, activas y con `"separate"`. Los dos de `--crear` se apagaron antes y se borraron después. Comprobado: `verify:n8n -- --env=pruebas` da 146 OK y ninguna falla, y `export --check` da «igual» en los 4, en pruebas y en producción. Los flujos de producción no cambiaron (su última edición sigue siendo del 2026-12-02).
   - **`soporte-tecnico` de pruebas quedó viejo del 2026-12-13 al 2026-12-27; ya está igual a lo versionado.** `export --check --env=pruebas` lo marcaba DRIFT: le faltan los 5 nodos de `TEST_CHATWOOT_NODES` (§10.4, en producción desde el 2026-12-13), los correos llevan el dominio viejo (`leads.simpliaconsulting.com/brand/…`, no el de pruebas) y el asunto anterior (`[SimpliaLeads] Error en …` en vez de `[SimpliaLeads][n8n][Error] …`). No es una edición a mano: es la copia de un flujo de producción anterior a ese cambio, y no se le quitó nada. **Consecuencia real:** si se cae un Chatwoot de prueba, el flujo de pruebas avisa igual, que es justo lo que esos nodos evitan. **Su generador se niega a arreglarlo**, porque compara lo vivo con lo versionado antes de generar (`behavior(live) !== behavior(versioned)`) y esa guarda existe para no pisar una edición a mano. **El generador ya lo puede arreglar (2026-12-27):** acepta lo vivo si es exactamente una versión que estuvo en `n8n/workflows/soporte-tecnico.json` (`matchingVersion` sobre `versionedHistory`, que lee la historia de git de ese archivo). La copia de pruebas es la versión del 2026-10-26. Un cambio a mano no coincide con ninguna versión y sigue deteniendo el despliegue. **Aplicado el 2026-12-27** desde `staging`: el ensayo agregó los 5 nodos, cambió 2 (el reporte y el correo) y no quitó nada. `export --check` siguió en DRIFT solo por la identidad de los nodos: los 5 nuevos con un `id` al azar, y el `webhookId` que n8n pone al guardar el correo y WhatsApp, distintos de los de producción. **Hallazgo:** el generador mide comportamiento y lo dio por «verificado»; `export --check` compara también la identidad. Arreglado en el generador: la identidad de cada nodo sale de lo versionado, después de lo vivo y, en un nodo nuevo, de su nombre (`stableNodeId`), así un nodo nuevo nace con el mismo `id` en los dos entornos. Se volvió a correr con `--apply`, que solo cambió la identidad de 7 nodos, y `export --check` dio «igual» (2026-12-27, PR #159).
5. Copiar los negocios (§15.4): primero el ensayo, que se le muestra al dueño, y después `--apply` desde la rama `staging`.
   - **Ensayo del 2026-12-11:** 4 negocios, 10 usuarios (5 miembros, 4 de Simplia y uno que exige `bre.section_answers.answered_by`) y 12 archivos de Storage. Encontró dos cosas, ya resueltas:
     - `service_role` no puede leer `cw.import_batches` ni `cw.import_batch_errors` en producción, y eso detenía la lectura. Se omiten (§15.2);
     - `cw.inboxes_v2.raw_payload` guardaba secretos de Chatwoot (token de WhatsApp Cloud, `hmac_token`, `secret`) que leía todo el equipo de cada negocio. Arreglado en la raíz, en pruebas y en producción (arreglo urgente del 2026-12-12, [`INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md`](INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md)), y la copia los quita (§15.2).
   - **Primer `--apply`, el 2026-12-12: falló y no escribió nada.** Dos checkouts, de Test 4 y testpayhone, se hicieron antes de crear el negocio y tienen `organization_id` vacío. Leídos solo por negocio, no viajaban, `enforceIntegrity` dejaba en `null` el `checkout_intent_id` de sus pagos, y Postgres rechazó la fila por `payment_intents_single_origin_check`.
     - El ensayo no lo vio: no escribía, y un `CHECK` solo se comprueba al escribir.
     - Arreglado de dos formas: `checkout_intents` trae también los checkouts que apuntan las filas copiadas (§15.2), y el ensayo ahora escribe de verdad dentro de una transacción que deshace (§15.4).
     - El ensayo nuevo pasó: 10 874 filas en 88 tablas, y pruebas siguió vacío.
   - **Segundo `--apply`, el 2026-12-12: falló al final y no escribió nada.** Las filas entraron; lo que falló fue llevar las secuencias detrás de lo copiado, con «COALESCE types text and integer cannot be matched».
     - `tax_documents.invoice_number` y `support_tickets.ticket_number` son texto con un folio por defecto (`'INV-' || lpad(nextval(...)::text, 6, '0')`), y la sincronización hacía `max(texto)` contra `0`.
     - El ensayo no lo vio: no corría esa consulta, porque `setval` no se deshace con un rollback.
     - Arreglado de dos formas: un folio de texto lleva su secuencia detrás del número del final (`INV-000045` → 46; un número del SRI no cuenta), y el ensayo calcula el valor de cada secuencia sin moverla, así que una consulta rota falla ahí (§15.4). Además comprueba que existan los buckets de los archivos.
   - **Tercer `--apply`, el 2026-12-12: entró completo.** 10 874 filas en 88 tablas y 12 de 12 archivos. Comprobado en pruebas:
     - las conversaciones de cada negocio (86 de Prodeseg Test);
     - ningún secreto ni webhook (`webhook_routed_at` vacío en los 4);
     - 10 usuarios sin contraseña ni MFA;
     - ningún pago sin origen;
     - el folio de factura detrás del mayor copiado (`INV-000034` → la siguiente es `INV-000035`);
     - ninguna campaña viva ni destinatarios;
     - 9 de los 10 usuarios están en `EMAIL_ALLOWED_RECIPIENTS`. El décimo es una persona real de Prodeseg que viaja solo porque la exige `bre.section_answers.answered_by`: no debe recibir correos de pruebas, y queda fuera a propósito.

   Antes, los correos de los usuarios copiados van a `EMAIL_ALLOWED_RECIPIENTS`, o no les llega el correo para poner contraseña. El dueño carga los secretos, y al conectar se crean los webhooks de Chatwoot hacia pruebas.
6. **En producción**, los 4 negocios quedan desconectados:
   - en `chatwoot-test2` a `chatwoot-test5`, borrar por API (con el token de cada uno) los webhooks de producción: el de sincronización con el token de ruta de producción y cualquier directo a las rutas de n8n de producción. Primero el ensayo, que se le muestra al dueño. El barrido de cada entorno nunca borra los del otro (§14.2), así que esto no se hace solo. **Va antes de conectar en pruebas:** con los dos webhooks vivos, cada mensaje llegaría a los dos entornos y el cliente recibiría dos respuestas;
   - campañas y seguimiento automático: ya estaban apagados en producción (comprobado el 2026-12-12);
   - el asistente: sin webhooks no le llega ningún mensaje, así que apagarlo en producción (Disponibilidad) es solo una segunda barrera.

   **Ensayo del 2026-12-12** (test2 a test5 prendidos; solo lectura, con el token de producción de cada negocio): 5 webhooks, todos de producción, ninguno de pruebas ni ajeno.

   | Negocio | Chatwoot | Webhooks de producción |
   |---|---|---|
   | Prodeseg Test | `chatwoot-test3`, cuenta 1 | #3 «SimpliaLeads Sync» → `chatwoot-label-webhook` de producción, con su token de ruta |
   | Test 100 | `chatwoot-test5`, cuenta 1 | #1 «SimpliaLeads Sync», igual |
   | Test 4 | `chatwoot-test2`, cuenta 2 | #3 «SimpliaLeads Sync», igual, y #4 «SimpliaLeads Bot» directo a la ruta de reuniones de producción en n8n (un resto de antes de la entrega durable; `DURABLE_DELIVERY_SOURCE` ya lo descartaba) |
   | testpayhone | `chatwoot-test4`, cuenta 1 | #3 «SimpliaLeads Sync», igual |

   **Borrados el 2026-12-12**, con el OK del dueño y test2 a test5 prendidos, con un script de un solo uso que solo borra lo de producción y vuelve a listar: los 5 respondieron 200 y en los 4 Chatwoot no queda ningún webhook. Desde entonces, al asistente de producción de esos 4 negocios no le llega ningún mensaje, y el dueño ya puede conectarlos en pruebas desde `/admin`.

   **Conectarlos en pruebas (2026-12-12).** Test 4 y testpayhone se conectaron sin problema. Prodeseg Test y Test 100 respondían 400, «La API key temporal de OpenAI del bot es obligatoria para activar una cuenta demo»:
   - `admin_save_chatwoot_credentials` trataba cualquier fila de `organization_trials` como una demo, y la de esos dos es `converted`: pagan desde que convirtieron, y la copia no trae secretos, así que no tenían clave del bot;
   - con esa misma pregunta decidía arrancar la prueba: un sync completo y `start_organization_trial`, y si algo fallaba, «la prueba no comenzó», aunque el negocio ya pagara.

   Arreglado en la raíz: el handler decide con `public.organization_plan_tier`, la única fuente, mediante `resolveOrgPlanTierOrThrow` (`_shared/plan-tier.ts`), que lanza si la RPC falla en vez de caer en «pagado». Lo guarda `chatwootReconnectPlanTier.test.mjs`, que fallaba con el código anterior. En pruebas, `organization_plan_tier` da `paid` en los 4. En producción no había fallado porque esos negocios ya tenían su clave del bot; el arreglo sube con «a producción».

   **La clave del bot se pone después de conectar,** como en producción: «Entrar como administrador» → Asistente de Ventas → «Cuenta y objetivo» → «API key de OpenAI» → «Guardar API key». Al guardarla se prueba con un embedding de un token; rechazada no se guarda.

   **Conectados el 2026-12-13** por el dueño, desde `/admin` de pruebas, entre las 21:16 y las 21:19 UTC. Comprobado ese día, solo lectura:
   - cada Chatwoot (test2 a test5) tiene un solo webhook, «SimpliaLeads Sync», hacia `chatwoot-label-webhook` de pruebas con el token de ruta de pruebas, y ninguno hacia producción;
   - `webhook_routed_at` puesto en los 4, con entrega `durable`, y la sincronización corre sin errores: 86 conversaciones de Prodeseg Test, 27 de Test 100, 17 de Test 4 y 40 de testpayhone;
   - producción no recibió nada de esos 4 negocios después de conectarlos: 0 entregas al asistente y 0 mensajes nuevos;
   - los 4 tienen su clave del bot y la de la app. Prodeseg Test conectó Google (con su propia credencial en `n8n-padre`, creada desde pruebas) y Meta Ads;
   - **Test 4 desconectó Outlook** (decisión del dueño: la cuenta de Microsoft de ese negocio caducó y no se va a usar). Como es de reuniones, agenda en modo «sin correo»: guarda la reunión, sin evento ni correos;
   - **Meta CAPI de Prodeseg Test:** la copia lo trae «sin token y apagado» (§15.2), así que al guardar el token la casilla «Enviar eventos a Meta» quedó sin marcar, y la prueba respondía «Meta CAPI omitido: Meta CAPI esta desactivado». Por decisión del dueño (2026-12-13) quedó igual que en producción: encendido, con el barrido de citas encendido y el de leads apagado, y sin código de prueba global (§11.4). Las 3 citas copiadas sin evento son del 14 y 15 de octubre: Meta rechaza eventos de más de 7 días y el barrido las marca `skipped_too_old`, así que no se reenvía nada viejo al conjunto de datos, que es el mismo de producción;
   - el aviso «account_id compartido entre negocios» de `chatwoot-activation` es esperado: tres Chatwoot autoalojados numeran la cuenta 1, y los separa el token de ruta.

   **Después de retirarlos, producción sigue leyendo esos 4 Chatwoot** cada 5 minutos (la sincronización tira, no espera webhooks), hasta que se borren los 4 negocios de producción. Desde el 2026-12-13 (la exención está en producción, §10.6), apagarlos ya no manda el correo «sin latido»: producción los omite en segundos y lo registra.

   **Borrarlos de producción: aprobado por el dueño el 2026-12-13** («Borrar los 4 negocios de prueba de producción»). Lo hace el dueño:
   - en el `/admin` de producción → Empresas → Suscripciones → el negocio → «Eliminar negocio», escribiendo su nombre;
   - **cada borrado lo pide una cuenta y lo aprueba otra:** hay 4 `platform_owner` activos, así que nadie aprueba su propia solicitud (`approval_requests`, `_shared/approvals.ts`), y las dos con MFA y su verificación;
   - nunca por migración: las migraciones corren primero en pruebas, que tiene esos 4 negocios con los mismos ids, y además no borrarían Storage ni los webhooks.

   Qué hace (`registerApprovalExecutor("delete_organization")`, `BORRADO_DE_NEGOCIO.md`): `purge_organization_data` (datos, Vault, Storage y los usuarios de Auth de producción que solo eran de ese negocio: 2 de Prodeseg Test y 1 de cada uno de los otros), y retira de su Chatwoot solo los webhooks con la URL **y el token de ruta de producción**. Pruebas usa su propio token, así que sus webhooks en test2 a test5 no se tocan; los de producción ya se habían retirado el 2026-12-12, así que no encontrará ninguno. No toca n8n: la credencial de Google que un negocio tuviera en producción queda en `n8n-padre` sin uso.

   Al terminar, comprobar: los 4 ya no están en `organizations` de producción, `reconcile-chatwoot-inventory` deja de leer test2 a test5 (en producción solo queda test1, de Test 3), y en pruebas siguen los 4 con sus conversaciones.

   **Borrados el 2026-12-14 por el dueño.** El primer intento, sobre Prodeseg Test, falló con una
   violación de llave foránea: `partner_referrals` colgaba de `organizations` con `on delete
   restrict`, así que **ningún negocio referido por un partner se podía borrar**. La transacción
   deshizo todo y no quedó nada a medias. Arreglado el mismo día con un arreglo urgente a
   producción (migración `20261214130000`, llave a `set null` y el nombre del negocio congelado en
   `partner_referrals.organization_name`; detalle en [`BORRADO_DE_NEGOCIO.md`](BORRADO_DE_NEGOCIO.md)
   §4 bis). Después de eso, los 4 se borraron: quedan los 5 negocios esperados, el referido pagado
   de Prodeseg Test se conservó con su nombre, y un barrido de las 116 tablas con `organization_id`
   de `public`/`cw`/`bre` no dejó ninguna fila huérfana del borrado.
7. Humo, sin modelo. **Hecho el 2026-12-13:**
   - **Entrar:** el dueño entró como propietario de Prodeseg Test, como Simplia con MFA (y abrió el negocio con «Entrar como administrador») y como asesor: creó el grupo «Operador 2», invitó a un asesor nuevo, y con el correo de invitación (llegó en el segundo intento, ver «un correo bloqueado») puso la contraseña y entró.
   - **El dashboard:** el dueño lo abrió. Prodeseg Test tiene 87 conversaciones: las 86 copiadas y la del paso 8.
   - **Apagar `chatwoot-test3`:** el dueño lo apagó en Coolify (23:17 UTC). Comprobado en los dos entornos, solo lectura:
     - producción y pruebas lo marcaron caído en `chatwoot_test_instances` en el primer ciclo (`unreachable_since` 23:17:41 y 23:17:29);
     - `reconcile-chatwoot-inventory` siguió en verde en los dos, con 0 fallas y `test_instances_unreachable` = [test3]. Producción siguió sincronizando sus 6 cuentas (Prodeseg y Metrovalores entre ellas), sin ninguna diferida;
     - ningún aviso: el último de `reconcile-chatwoot-inventory` en producción es del 2026-12-09, y en pruebas nunca hubo uno; 0 latidos con fallas y 0 errores de n8n.

     **Prenderlo:** el dueño lo prendió en Coolify (23:48 UTC). Chatwoot respondió 503 mientras arrancaba y 200 desde las 23:51; pruebas borró la marca a las 23:52 y producción en su pasada de las 23:53, sin tocar nada. Producción volvió a sincronizar 7 cuentas, Prodeseg Test volvió a sincronizar en pruebas, y no hubo avisos ni errores de n8n.
   - **Un pago de prueba y una transferencia: no se probaron** (decisión del dueño, 2026-12-13). El código es el mismo de producción; en pruebas apunta a la app de PayPhone en modo «Prueba» (Fase 2, punto 6) y a la cuenta bancaria ficticia.
   - **Un correo bloqueado:** pasó sin buscarlo. El dueño invitó a un asesor con un correo que no estaba en `EMAIL_ALLOWED_RECIPIENTS`: Auth creó el usuario y el gancho de correo registró «correo retenido para ka******@…» con el id `bloqueado-en-pruebas:…`, así que no salió. **Pero la pantalla de Equipo dijo «Invitación enviada»**, porque Auth da el correo por enviado aunque la guarda lo retenga. Arreglado: Equipo avisa que no llegará (§11.3). Después se sumó esa dirección a la lista y se reenvió la invitación por la API de Auth de pruebas (el usuario seguía sin confirmar): SES la aceptó con su id real.
   - **n8n:** las ejecuciones de los flujos de pruebas solo escriben en la base de pruebas, y ninguna ejecución de producción viene de un negocio de pruebas. Comprobado con la conversación del paso 8.
8. **Una conversación real con el asistente**, con la plantilla de costo y su «aprobado». **Hecha el 2026-12-13** en Prodeseg Test, con la clave del asistente que ya tenía guardada (decisión del dueño):
   - entró por el widget «sitio web» de `chatwoot-test3` (bandeja #2), con el contacto marcado `simplia_prueba = silenciosa`, el perfil rápido de espera solo en los flujos de pruebas y restaurado al terminar;
   - 5 turnos: «hola» → «Prueba Simplia» → «¿qué seguros tienen?» → «¿dónde están ubicados?» → «perfecto, gracias por la información». Los 5 respondieron, entre 27 y 36 s. La bienvenida no pide el nombre, así que «Prueba Simplia» recibió la primera pregunta del árbol. Sin dirección, dijo que no la tiene y que la reunión es por Google Meet; no inventó nada;
   - en pruebas: 5 `bot_event_deliveries` `delivered` al primer intento, 10 mensajes en la memoria, la solicitud activa en la primera pregunta, etiqueta `solicita_informacion`, ningún aviso, derivación ni incidente;
   - en `n8n-padre` corrió solo «Onborading Meeting scheduling - Entorno Pruebas» (5 ejecuciones, todas con éxito), ninguna de los flujos de producción; en producción, 0 entregas y 0 mensajes de los 4 negocios desde el inicio.
   Esa conversación se condujo a mano, porque el arnés todavía no sabía de entornos. Lo aprendió ese mismo día (§14.7).

### Fase 4 — Llaves nuevas de Supabase (los dos entornos sin llaves antiguas: pruebas desde el 2026-12-13, producción desde el 2026-12-24; el paso 9 sube con «a producción»)

**Decisión del dueño (2026-12-11): hacerla ya, primero en pruebas.** Pruebas se arma con las llaves nuevas y apaga las antiguas. En producción, los pasos 5 a 8 los pidió el dueño directo el 2026-12-23 («este de legacy keys es a prod directo»), como excepción a «a producción»; el paso 9 sí espera a «a producción».

**Qué dice Supabase** (revisado el 2026-12-11):
- **La fecha:** su guía ([migrating-to-new-api-keys](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)) y su página de llaves ([api-keys](https://supabase.com/docs/guides/api/api-keys)) dicen lo mismo: «Supabase is deprecating the `anon` and `service_role` keys in early 2027». No dan fecha exacta de retiro.
  - El anuncio viejo ([discusión 29260](https://github.com/orgs/supabase/discussions/29260), actualizado el 2025-06-17) decía «finales de 2026, por confirmar», y que los proyectos nuevos nacerían sin ellas desde noviembre de 2025. El de pruebas nació con ellas el 2026-12-11: el calendario se ha movido.
- **Apagarlas:** siguen valiendo hasta que se apagan, y eso **se puede revertir**. Se hace en Settings → API Keys o con la Management API: `PUT /v1/projects/{ref}/api-keys/legacy?enabled=false` (con `true` se vuelven a prender; `GET` en la misma ruta dice cómo están). Su referencia avisa que ese endpoint «se quitará en el futuro» y que hay que esperar un 404.
- **Las llaves nuevas no son JWT:**
  - `sb_secret_…` actúa como `service_role` y se salta la RLS;
  - `sb_publishable_…` tiene los mismos permisos que `anon`;
  - las dos van **solo en el encabezado `apikey`**.
- **Lo que dice de `Authorization: Bearer`:**
  - «si también va en `Authorization: Bearer` (lo que hacen por defecto muchos clientes), la plataforma la intenta leer como JWT y responde `Invalid JWT`»;
  - pero también: «por compatibilidad, el chequeo `verify_jwt` las acepta en cualquiera de los dos encabezados, aunque pasarlo no autentica a nadie».

  Por eso, una función que se llama con una llave (sin usuario) corre con `verify_jwt = false` y autoriza en su código.
- **Webhooks de base de datos y `pg_net`:** una llave secreta en `Authorization: Bearer` se rechaza. Va en `apikey`.
- **No cambia:**
  - el inicio de sesión de los usuarios: sus sesiones siguen siendo JWT. Los dos proyectos **ya las firman con ES256** (Management API, `GET …/config/auth/signing-keys`, 2026-12-11: ES256 `in_use`, HS256 `previously_used`). Las funciones de usuario con `verify_jwt = true` funcionan cada día en producción, así que el gateway acepta ES256 y **las funciones de usuario no cambian**. La guía de llaves de firma advierte que rotarlas «puede romper» las funciones con `verify_jwt`, pero esa rotación ya ocurrió sin romper nada;
  - las conexiones por Postgres con contraseña: la credencial Postgres de n8n y la copia de negocios.

**Sondeo en producción (2026-12-11, sin efectos):**

| Llamada | Resultado |
|---|---|
| Una `sb_publishable_…` inventada en `Authorization: Bearer`, a una función con `verify_jwt = false` | 401 «Invalid API key», del gateway |
| Una `sb_secret_…` inventada en `apikey`, a la misma función | 401 «Invalid API key» |
| Una `sb_secret_…` inventada en `apikey`, a una función con `verify_jwt = true` | 401 «Invalid API key» |
| Sin llave | llega a la función |

El gateway valida toda llave `sb_…`, aunque la función tenga `verify_jwt = false`. Una válida pasa, y la función decide: `verifyServiceCaller` distingue la secreta de la publicable con `SUPABASE_SECRET_KEYS`.

**Hallazgo de seguridad (producción, 2026-12-11).** Cuatro funciones de cron no comprobaban a quién atendían: `archive-onboarding-live-data`, `send-billing-reminders`, `operational-reminders-sweep` y `send-scheduled-reports`.
- Solo las protegía `verify_jwt = true`, y la llave pública del navegador (`anon`, un JWT que viaja en el sitio) pasa ese chequeo.
- Cualquiera podía dispararlas. Por ejemplo, `send-scheduled-reports` con `{"force": true}` reenvía los reportes programados de todos los negocios, con sus corridas de IA.
- Se cerró en producción como arreglo urgente el 2026-12-11 (§9.7). La Fase 4 lo conserva: las cuatro autorizan con `verifyServiceCaller`.

**Lo construido en la rama:**
- **Llaves en las funciones:** `_shared/supabase-keys.ts`, con tres helpers:
  - `supabaseServiceKey()`: la `sb_secret_…` de `SUPABASE_SECRET_KEYS` si existe, si no la `service_role` antigua;
  - `supabasePublicKey()`: lo mismo con la publicable;
  - `supabaseKeyHeaders(key)`: una `sb_…` solo en `apikey`, un JWT en los dos encabezados.

  Las 37 funciones que usaban `SUPABASE_SERVICE_ROLE_KEY` (y `payments-onboarding-api`, la `anon`) leen ahora por ahí. Ninguna lee la variable directo (`supabaseKeys.test.mjs`).
- **Las 17 funciones que llaman los cron** (`SERVICE_CALLER_FUNCTIONS`, en `scripts/pruebas/project-setup-plan.mjs`) autorizan con `verifyServiceCaller` y se despliegan con `verify_jwt = false`.
  - En producción, 11 de ellas lo tienen encendido: `archive-onboarding-live-data`, `bot-delivery-worker`, `campaign-dispatch-worker`, `chatwoot-sync`, `cron-heartbeat-monitor`, `lead-file-maintenance-api`, `operational-reminders-sweep`, `provider-status-api`, `send-billing-reminders`, `send-scheduled-reports` y `support-api`.
  - `preparar-proyecto.mjs` las despliega sin `verify_jwt` en pruebas, aunque producción aún lo tenga encendido.
  - Nada en el camino del cron lee claims (§9.5).
- **Llamadas de función a función:** `organization-integrations-api` llama a `chatwoot-sync` y a `cleanup-expired-trials` con `supabaseKeyHeaders`.
- **Los cron:** `public.cron_service_headers()` (migración `20261211120000_cron_service_key.sql`; sin respaldo desde `20261224130000_cron_service_headers_sin_respaldo.sql`). Según lo que tenga Vault `cron_service_key`, el cron manda:
  - una `sb_…`: en `apikey`;
  - un JWT: en `Authorization: Bearer`;
  - nada: un error con el motivo, que queda en `cron.job_run_details` en vez de un 401 de la función. La migración `20261224130000` se niega a aplicarse en un proyecto con Vault cargado y sin `cron_service_key`.

  La migración reescribe solo el comando de los 19 jobs HTTP vivos, sin tocar horario ni encendido. `schedule_provider_status_cron()` exige `cron_service_key` y usa el horario escalonado `1-59/5`. La función solo la ejecuta `postgres`.
- **Navegador:** `.env.staging` lleva la `sb_publishable_…` de pruebas. La variable conserva el nombre `VITE_SUPABASE_ANON_KEY`. `AiReportClient.ts` ya no manda una llave `sb_…` en `Authorization`.
- **Scripts:**
  - `scripts/lib/environment.mjs` suma `supabaseKeyHeaders` y `publicKey()`, y `clonar-negocios.mjs` los usa;
  - en `.env.pruebas.local`, `SUPABASE_SERVICE_ROLE_KEY` es la `sb_secret_…` de pruebas;
  - la sonda (`scripts/ops/probe-service-caller-auth.mjs`) cubre las 17, suma la llave pública y acepta `--env=pruebas` (§9.6).
- **Vault de pruebas:** solo `chatwoot_sync_project_url` y `cron_service_key` (§16.5).

**Pruebas, con las antiguas apagadas (2026-12-13).** Antes de apagarlas se comprobó en vivo, después del humo de la Fase 3:
- **los cron con `cron_service_key`:** los 24 latidos en verde, y las 160 llamadas HTTP de los cron en la última hora respondieron 200;
- **la sonda con `--env=pruebas`:** 35 de 35 (401 con token inventado y con la publicable en las 17, 200 en el ensayo);
- **el navegador con la publicable:**
  - el dueño entró como propietario, como asesor y como Simplia con MFA, y usó el dashboard, que llama a funciones con `verify_jwt = true` con su sesión ES256;
  - Realtime: 91 registros sin errores con la app abierta;
  - **sin sesión** (supabase-js manda la publicable también en `Authorization: Bearer`), `payments-onboarding-api` (`get_trial_offer`, `get_checkout_catalog`) y una lectura de PostgREST: 200. El `Invalid JWT` que advierte la guía no aparece;
- **la credencial «Supabase API» de n8n de pruebas** con la `sb_secret_…`: es la que usó la conversación del paso 8.

**Se apagaron con la Management API** (`PUT …/api-keys/legacy?enabled=false`, 23:56 UTC), y enseguida se reinició el proyecto (`POST …/restart`, 23:56:40), que además arregló el programador de cron (§12.1). Durante unos 30 s después del `PUT` las antiguas seguían abriendo; tras el reinicio:
- la `anon` y la `service_role` antiguas responden 401 «Legacy API keys are disabled» en PostgREST de pruebas;
- la publicable (función sin sesión y PostgREST) y la secreta (Auth admin) siguen en 200;
- la sonda vuelve a dar 35 de 35;
- los cron siguen corriendo, con los ids de `cron.job`.

Para volver atrás: `PUT …/api-keys/legacy?enabled=true`.

**El secreto JWT antiguo de pruebas quedó revocado** (00:00 UTC del 2026-12-14), el ensayo del paso 8 de producción: apagar las llaves no basta, porque ese secreto firma JWT que el proyecto seguiría aceptando. Se hizo con la Management API: `GET …/config/auth/signing-keys` (la HS256 estaba `previously_used` y la ES256 `in_use`) y `PATCH …/config/auth/signing-keys/{id}` con `{"status": "revoked"}`. Según la guía de llaves de firma, es reversible: una revocada puede volver a «en espera» y rotarse; solo borrarla es definitivo. Después, la publicable (función sin sesión, PostgREST y Auth) y la secreta (Auth admin, PostgREST y Storage) siguen en 200, la sonda da 35 de 35 y los cron corren sin fallas. Las sesiones de los usuarios no cambian: ya eran ES256.

**Pendiente también:**
- **Sin respaldo de la llave antigua** (paso 9): en pruebas desde el 2026-12-24 (§9.2). A producción con «a producción».
- `.env.qa` (la máquina del dueño) con la llave nueva de producción: lo actualiza el dueño. El respaldo de GitHub (`supabase-offsite-backup.yml`) no tiene secretos cargados y nunca corrió: no hay nada que cambiar.

**«A producción», en este orden** (aprobado por el dueño el 2026-12-13; el 2026-12-23 pidió terminarla directo en producción; estado al 2026-12-24):
1. **Desplegar las funciones de la rama. Hecho el 2026-12-13** (Fase 1, punto 12). Las 11 de arriba van con `--no-verify-jwt`, y la lista viva pasó de 18 a 29 apagadas. Los cron siguen entrando con la llave antigua, que ahora confirma `verifyServiceCaller`.
2. **`db push`. Hecho el 2026-12-13**, minutos antes que las funciones (da igual el orden: con Vault sin `cron_service_key`, `cron_service_headers()` manda lo mismo que antes). Los 19 cron HTTP mandan `cron_service_headers()`.
3. **Sonda** (`node scripts/ops/probe-service-caller-auth.mjs`). **Hecha el 2026-12-13: 35 de 35.** Además, **la `sb_secret_…` de producción entra**: leída por la Management API sin imprimirla (huella `70025f7afd`), en `apikey` dio 200 en los ensayos de `meta-capi-sweeper`, `send-billing-reminders` y `support-api`.
4. **El dueño carga Vault `cron_service_key`** con la `sb_secret_…` de producción, en el SQL Editor de producción. **Hecho:** los registros del 2026-12-23 muestran a los cron (`pg_net`) entrando con la llave secreta de producción (huella `70025f7afd`). El bloque sirve igual para rotarla. El bloque falla sin guardar nada si lo pegado no empieza con `sb_secret_`; no hace falta `schedule_provider_status_cron()`, porque el job del monitor de proveedores ya usa `cron_service_headers()` con su horario escalonado:

   ```sql
   -- Vault de PRODUCCIÓN (imfgvtcqisknzuyzhsur).
   do $vault$
   declare v_value text := '<PEGA AQUÍ la llave secreta (sb_secret_…) de PRODUCCIÓN>';
   begin
       if left(v_value, 10) <> 'sb_secret_' then
           raise exception 'cron_service_key: pega la llave que empieza con sb_secret_ en lugar del texto de ejemplo. No se guardó nada.';
       end if;
       if exists (select 1 from vault.secrets where name = 'cron_service_key') then
           perform vault.update_secret((select id from vault.secrets where name = 'cron_service_key'), v_value);
       else
           perform vault.create_secret(v_value, 'cron_service_key', 'con qué entran los cron a las funciones');
       end if;
   end
   $vault$;
   ```

   Después, comprobar que su huella es la de la llave secreta (`70025f7afd`) y los latidos de los cron en 30 minutos.
5. **Navegador:** `.env.production` pasa a la `sb_publishable_…` de producción, y se publica. **Hecho el 2026-12-24 a las 03:59 UTC** (PR #138, con la regla del build que frena una llave secreta, §13.2): el bundle vivo lleva la publicable y ninguna llave antigua, y PostgREST responde 200 con ella. Una pestaña abierta antes sigue mandando la antigua hasta recargar.
6. **El resto de llaves. Hecho el 2026-12-24:**
   - **n8n:** la credencial «Simplia Leads SaaS Production» (`supabaseApi`, `RfnT0Jyory1JVv2b`, la del rayo verde), que solo usa el nodo «create new appointment» de citas y reuniones, lleva la `sb_secret_…` desde las 15:43 UTC.
     - **La cambia el dueño en la interfaz** (Credentials → esa credencial → «Secret Key»): la API pública de n8n responde 405 a `PATCH` y `PUT` de credenciales. `POST /api/v1/credentials/RfnT0Jyory1JVv2b/test` dio 200.
     - El nodo manda la llave en `apikey` y también en `Authorization: Bearer`, y PostgREST la acepta igual: con los dos encabezados, una lectura de `scheduled_appointments` dio 200 y una escritura con una columna inventada llegó hasta la base (400 `PGRST204`, no 401).
     - La credencial Postgres del mismo nombre (la del elefante) no cambia: entra con la contraseña de la base.
   - **Worker BRE:** `SUPABASE_ANON_KEY` es la publicable desde el 2026-12-24, con `gcloud run jobs update onboarding-bre-worker --region us-central1 --project simplia-leads-bre-worker --update-env-vars SUPABASE_ANON_KEY=<publicable>`.
     - **La corrida de prueba** (`gcloud run jobs execute … --wait`) terminó en 0 con «No job available to claim; exiting». Antes se comprobó que la cola estaba vacía, para no gastar modelo: `bre.scrape_runs` todo `completed` y `bre.catalog_documents` todo `indexed`.
     - **Necesita una sesión de gcloud del dueño** (`gcloud auth login` en una terminal). El aviso «Error saving Application Default Credentials… Access is denied» no importa: la sesión del CLI queda abierta igual.
   - **`.env.qa`:** lo actualiza el dueño. El respaldo de GitHub no tiene secretos (ver arriba).
7. **Apagar las antiguas en producción. Hecho el 2026-12-24 a las 15:49 UTC** (decisión del dueño: en el día, sin esperar a la noche). Con el paso 8 ya no se pueden volver a prender: las llaves antiguas son JWT firmados con el secreto revocado.
   - **Comprobado:**
     - la `anon` antigua da 401; la publicable y la secreta, 200;
     - la sonda dio 35 de 35 antes y después;
     - en los 10 minutos siguientes, 14 de los 26 latidos corrieron con éxito y ninguno falló (los otros 12 son horarios o diarios);
     - `n8n_error_logs` y `bot_event_deliveries` sin fallas nuevas.
   - **Al apagarlas solo quedaba una pestaña de simplialeads.com abierta desde antes de publicar el navegador** (paso 5; un pedido por minuto). Ve errores hasta que alguien la recarga, porque la app no se recarga sola.
   - **Falsa alarma que se repite:** después de la sonda, los registros muestran «funciones (Deno) · service_role antigua» con 401 en `GET /auth/v1/admin/users`. Es la sonda: manda un token inventado que dice ser `service_role`, y producción lo rechaza preguntándole a Auth (el camino que borra el paso 9).
   - **Cómo se mira quién las usa** (sirve para cualquier llave): `GET /v1/projects/{ref}/analytics/endpoints/logs` con `sql`, `iso_timestamp_start` e `iso_timestamp_end` (24 h como máximo; `logs.all` ya no existe y da 410). El SQL es de ClickHouse: `from logs where source = 'edge_logs'` (o `'function_edge_logs'`), los campos con `log_attributes['…']` y sin `*`. Una llave antigua en `apikey` trae `request.sb.jwt.apikey.payload.role` (`anon`/`service_role`); una nueva, `request.sb.apikey.apikey.prefix`; el origen sale de `request.headers.user_agent` (`pg_net`, Deno, `n8n`, `python-requests`, navegadores); el host de la página, de `request.headers.origin` o `referer`.
   - **Cómo se apagaron:** `PUT /v1/projects/{ref}/api-keys/legacy?enabled=false` (`GET` en la misma ruta dice cómo están). Tardan unos 30 s en surtir efecto.
8. **Revocar el secreto JWT antiguo. Hecho el 2026-12-24: en Auth a las 16:02 UTC y en Storage hacia las 16:55 UTC (el dueño, en el panel).** Apagar las llaves antiguas no bastaba: ese secreto firma JWT que el proyecto aceptaba. El de producción quedó en el registro local de una sesión de trabajo el 2026-12-11, porque `GET /postgrest` de la Management API lo trae (§16.7). Por eso este paso no es opcional.
   - **Auth:**
     - se revoca con `GET /v1/projects/{ref}/config/auth/signing-keys` y `PATCH …/signing-keys/{id}` con `{"status":"revoked"}`, o en Settings → JWT Keys;
     - HS256 `9078b895…` quedó `revoked` y ES256 `9e94ccb0…` sigue `in_use`;
     - no tiene marcha atrás.
   - **Storage firma sus enlaces con llaves propias**, aparte de las de Auth ([URL signing keys](https://supabase.com/docs/guides/storage/security/signing-keys)): «are not affected by: Rotating or revoking the Auth JWT signing keys or legacy secret».
     - **Producción seguía firmando con el secreto antiguo** 48 min después de revocarlo en Auth: se comprobó cada 5 min, con `alg` HS256 en el token y descarga 200.
     - **Storage acepta enlaces firmados con ese secreto** (supabase/storage PR #1808, del 2026-12-08: «a designated URL-signing key, an active standby key or the legacy project JWT secret»). Quien lo tenga puede fabricar un enlace a cualquier archivo de cualquier bucket.
     - **Pruebas ya firma con ES256** (`payment-proofs`, `tax-documents`, 2026-12-24).
     - **Hallazgo negativo:** antes, este paso suponía que al revocar en Auth Storage pasaba solo a ES256. No es así, y pruebas firma con ES256 porque tiene una llave de Storage propia.
   - **Cómo se cambió la de Storage** (Storage → URL Signing Keys, `/dashboard/project/<ref>/storage/signing-keys`):
     - crear una llave ES256, que nace «en espera»;
     - rotarla a activa;
     - revocar la anterior.

     No hay endpoint documentado en la Management API. La activa de producción es ES256 `0bb4cc01…` y la anterior (`ddbe6a0e…`) quedó revocada, sin llave en espera. Comprobado: los enlaces nuevos de `bre-raw`, `tax-documents` y `payment-proofs` llevan `alg` ES256 y descargan con 200.
   - **Qué se rompe al revocar la de Storage:** los enlaces ya firmados dan `InvalidJWT`.
     - Duran de 5 min a 1 h, salvo las facturas que salen por correo (48 h) y los documentos de venta de Cobros (30 días). El 2026-12-24 no había ninguno vigente.
     - Un enlace ya abierto puede seguir saliendo de la caché del CDN.
9. **Borrar el respaldo:** el camino «confirmado por Auth» y la llave antigua de `cron_service_headers()`. **En pruebas desde el 2026-12-24** (PR #142: migración aplicada, las 17 funciones redesplegadas, sonda 35 de 35 y los cron siguientes en 200). A producción con «a producción»:
   - `verifyServiceCaller` acepta solo la llave exacta (§9.2);
   - la migración `20261224130000_cron_service_headers_sin_respaldo.sql` deja `cron_service_headers()` con la misma firma y sin respaldo: sin `cron_service_key`, cada cron falla con «Falta Vault secret cron_service_key» en `cron.job_run_details`. `schedule_provider_status_cron()` también la exige. La migración aborta, sin cambiar nada, si Vault tiene la URL del proyecto y no `cron_service_key`;
   - las 17 funciones de los cron importan `_shared/service-caller.ts`: se redespliegan todas (`--no-verify-jwt`) y después se corre la sonda.

### Fase 5 — El gran cambio (hecha: en pruebas desde el 2026-12-13, en producción desde el 2026-12-29)

1. Rebasar `feat/una-etiqueta-y-bandejas` sobre `main` con la Fase 1.
2. Desplegar la etiqueta única en pruebas (funciones, n8n y scripts de datos con ensayo).
3. Seguir con el plan maestro en pruebas.
4. A producción solo con «a producción»: hecho el 2026-12-29.

---

## 8. Lo que nunca se hace sin un OK explícito del dueño

- Borrar los 4 negocios de producción.
- Llamar al modelo: requiere la plantilla de costo.
- Tocar `n8n-padre` fuera de un «a producción» o de un arreglo urgente.
- Escribir en Vault, o crear o detener contenedores en Coolify. Eso lo hace el dueño.
- Escribir en un Chatwoot sin mostrar antes el ensayo.
- Hacer cobros reales en PayPhone.

---

## 9. Seguridad: quién entra como servicio

### 9.1 El hueco (cerrado el 2026-12-09)

**Qué pasaba:**
- Seis funciones corren con `verify_jwt = false`, así que la plataforma no comprueba ninguna firma antes de que el código se ejecute.
- Su camino de cron aceptaba cualquier JWT cuyo contenido **dijera** `role: "service_role"`. Lo hacían `isServiceRoleRequest` (`_shared/service-role-auth.ts`) y `hasExpectedServiceRoleClaims` (`_shared/service-role-jwt.ts`, ya borrado).
- Los dos suponían que el gateway ya había verificado la firma, y con la verificación apagada no la verifica nadie. Un token así se arma en cualquier navegador.

| Función (`verify_jwt = false`) | Cron | Qué permitía un token inventado |
|---|---|---|
| `cleanup-expired-trials` | `cleanup-expired-trials` | Borrar un negocio en prueba que no ha pagado, con su id |
| `meta-capi-sweeper` | `meta-capi-sweeper` | Disparar el barrido de Meta de todos los negocios |
| `qualification-handoff-dispatcher` | `qualification-handoff-notifications` | Entrar como el cron |
| `payments-onboarding-api` | `billing-generate-invoices` | Entrar como el cron |
| `marketing-api` | `marketing-campaign-sender` | Entrar como el cron |
| `partners-api` | `partner-rewards-third-period-scan` | Entrar como el cron |

La auditoría del 2026-08-24 ya lo había marcado como P1 ([`AUDITORIA_WAF_Y_PROTECCIONES_2026-08-24.md`](../operations/AUDITORIA_WAF_Y_PROTECCIONES_2026-08-24.md)): «es seguro únicamente si `verify_jwt=true` está activo».

### 9.2 El arreglo: `verifyServiceCaller` (`_shared/service-caller.ts`)

Entra como servicio solo quien trae **la llave de servicio exacta del entorno de la función**: `SUPABASE_SERVICE_ROLE_KEY` o una de `SUPABASE_SECRET_KEYS`, en `Authorization: Bearer` o en `apikey`. La comparación es en tiempo constante y no se le pregunta nada a nadie. Es lo que mandan los cron (Vault `cron_service_key`, la `sb_secret_…`, con `public.cron_service_headers()`) y otra función con supabase-js, por ejemplo `/admin → borrar prueba`.

**Un JWT no entra**, aunque diga ser `service_role` del proyecto y aunque Supabase Auth lo acepte como administrador. Ese segundo camino («confirmado por Auth», con `GET /auth/v1/admin/users?per_page=1`) solo servía para la llave antigua de los cron, que no era igual byte a byte a la del runtime (§9.3), y se quitó en el paso 9 de la Fase 4, con los dos entornos en `cron_service_key` y las llaves antiguas apagadas. Construido el 2026-12-24 en la rama `fix/fase4-sin-respaldo-antiguo`, hacia `staging`, y pendiente de desplegar; producción conserva el camino de Auth hasta «a producción». Después de redesplegar, se corre la sonda (§9.6).

Además:
- **Devuelve `{ trusted, via }` y no un booleano.** Si alguien olvida el `await`, `.trusted` de una promesa es `undefined` y se rechaza, y `deno check` lo marca. Una promesa suelta, en cambio, siempre es verdad.
- **`tests/features/serviceCallerAuth.test.mjs` vigila:**
  - que la llave exacta entre (Bearer, `apikey`, `sb_secret_…`) y que todo lo demás se rechace, también un JWT de `service_role`, sin llamar a `fetch`;
  - que `service-caller.ts` no le pregunte a nadie ni lea claims;
  - que las 17 funciones de los cron lo usen con `await`;
  - que nadie más lea claims sin verificar, salvo las funciones con `verify_jwt = true` de su lista;
  - que los helpers borrados no vuelvan.

### 9.3 Evidencia (producción, 2026-12-09)

- **La llave que mandan los cron no es la del runtime.**
  - Se comparó el digest SHA-256 que da `supabase secrets list` con el de la llave de `.env.qa`, que es igual a la de Vault `chatwoot_sync_jwt`. El método se validó con `SUPABASE_URL`, cuyo digest sí coincide.
  - Ni `SUPABASE_SERVICE_ROLE_KEY` ni `SUPABASE_ANON_KEY` del runtime son las llaves legacy del panel.
  - Por eso falló la comparación exacta el 2026-07-24 (commit `83cc8b4`), y por eso se agregó entonces la comprobación por claim.
- **Supabase Auth distingue lo genuino de lo inventado:**

  | Token | Respuesta de `/auth/v1/admin/users` |
  |---|---|
  | Llave de servicio de los cron | **200** |
  | Mismos claims con firma falsa | **401** |
  | `alg: none` | **401** |
  | Llave anon del navegador | **403** |

- **El proyecto ya tiene llaves nuevas:** `SUPABASE_SECRET_KEYS` y `SUPABASE_PUBLISHABLE_KEYS` no están vacías. Eso deja lista la Fase 4.
- **Banderas vivas:** 38 funciones; **18 con `verify_jwt = false`** y 20 con `true`.
- **Despliegue y comprobación:** ver la sección 9.6.

### 9.4 Hallazgos negativos

- **No sirve comparar solo contra `SUPABASE_SERVICE_ROLE_KEY`.** El runtime inyecta una llave distinta de la del panel, que es la que tienen Vault y los cron. Con comparación exacta, los seis cron habrían recibido 401, como pasó en julio.
- **No se puede verificar la firma de la llave legacy dentro de la función.** Es HS256 y el secreto JWT no está en el runtime. Por eso se le pregunta a Auth.
- **Encender `verify_jwt` en las seis no es una salida:**
  - `payments-onboarding-api`, `marketing-api` y `partners-api` tienen acciones públicas;
  - `qualification-handoff-dispatcher` recibe a n8n con su propio secreto.

### 9.5 Quién lee claims sin verificar la firma

Hasta la Fase 4, nueve funciones leían claims de un JWT sin verificar su firma. Eran seguras solo porque corrían con `verify_jwt = true`, y el gateway verificaba la firma antes. En la rama ya no queda ninguna en el camino del cron:

- **Las siete que llaman los cron usan `verifyServiceCaller`:** `chatwoot-sync`, `campaign-dispatch-worker`, `cron-heartbeat-monitor`, `lead-file-maintenance-api`, `support-api`, `provider-status-api` y `bot-delivery-worker`.
- **Se borraron** `_shared/service-role-auth.ts` (`isServiceRoleRequest`, `readJwtRole`), `hasExpectedServiceRoleClaims` (`provider-status-api/providerStatusModel.ts`) y la comprobación propia de `bot-delivery-worker`.
- **Quedan dos funciones de usuario,** con `verify_jwt = true`:
  - `chatwoot-repair-conversations` lee `sub`;
  - `internal-admin-api` lee `aal`/`amr` para el step-up.

**Regla:** ninguna de esas dos puede redesplegarse con `--no-verify-jwt` sin pasar antes a `auth.getUser`. `serviceCallerAuth.test.mjs` lo recuerda con su lista fechada.

### 9.6 Despliegue y rotación de la llave

- **Despliegue (2026-12-09, 06:41–06:47 UTC):** las seis, con `--no-verify-jwt`, su bandera viva. Primero el despachador, cuyo cron corre cada 2 minutos, y las otras cinco después de ver entrar a ese cron.

  | Función | Versión viva |
  |---|---|
  | `qualification-handoff-dispatcher` | 14 |
  | `cleanup-expired-trials` | 59 |
  | `marketing-api` | 32 |
  | `meta-capi-sweeper` | 17 |
  | `partners-api` | 23 |
  | `payments-onboarding-api` | 107 |

- **Comprobado después** con `node scripts/ops/probe-service-caller-auth.mjs`. Solo imprime códigos HTTP y sale con 1 si algo no es lo esperado. Desde la Fase 4 se vuelve a correr después de redesplegar cualquiera de las 17 funciones de los cron. La prueba exige que las cubra todas (eran seis en la Fase 0), y la sonda:
  - suma la llave pública del navegador, que debe recibir 401;
  - con `--env=pruebas`, mide el proyecto de pruebas.

  Lo medido en la Fase 0:
  - **Token inventado** (los claims de la llave del cron con otra firma): **401 en las seis**.
  - **La llave del cron**, en un ensayo de `meta-capi-sweeper` (`dryRun`), recibe 200. Entra por la confirmación de Auth, el mismo camino que usan los cron.
  - **Latidos después del despliegue:** `qualification-handoff-notifications` (06:44 y 06:50), `cleanup-expired-trials` (06:49), `marketing-campaign-sender` (06:50) y `meta-capi-sweeper` (06:58). Cada función anota el latido solo después de pasar la comprobación, así que un latido nuevo prueba que el cron entró.
  - **Los diarios** usan el mismo helper y la misma llave de Vault, y se confirman en su primera corrida después del despliegue. Si alguno falla, avisa `cron-heartbeat-monitor`.
    - `billing-generate-invoices`: confirmado el 2026-12-10 a las 05:29 UTC.
    - `partner-rewards-third-period-scan`: su última corrida (2026-12-09 06:30 UTC) fue antes del despliegue; se confirma con la del 2026-12-10 a las 06:30 UTC.
  - **Revisión del 2026-12-10 (05:46 UTC):** los seis latidos con 0 fallas seguidas, y la última falla de cualquiera es de septiembre.
- **Si se rota la llave de servicio, se actualiza Vault, o los cron dejan de entrar.** Eso lo hace el dueño. Depende de ella `cron_service_key` (la `sb_secret_…`), que tiene que ser igual a una de `SUPABASE_SECRET_KEYS` del runtime.

### 9.7 Segundo hueco: cron con `verify_jwt = true` y nada más (cerrado el 2026-12-11)

**Qué pasaba:** cuatro funciones que solo llaman los cron no comprobaban quién las llamaba. Las cubría solo `verify_jwt = true`, y ese portón acepta cualquier JWT válido del proyecto, también la llave pública del navegador (rol `anon`), que está en el código de la app. Con ella, cualquiera podía:

| Función | Cron | Qué permitía la llave pública |
|---|---|---|
| `send-scheduled-reports` | `send-scheduled-reports` (cada 5 min) | Con `{"force": true}`, reenviar los reportes programados de todos los negocios, con sus corridas de IA |
| `send-billing-reminders` | `billing-send-reminders` (diario) y `usage-alerts-sweep` (15 min) | Disparar los recordatorios de cobro y los avisos de uso |
| `operational-reminders-sweep` | `operational-reminders-sweep` | Disparar los recordatorios internos de activaciones y pagos atascados |
| `archive-onboarding-live-data` | `archive-onboarding-live-data` | Disparar el archivado de datos vivos |

Se encontró al revisar las 17 funciones que llaman los cron para la Fase 4. No hay registro de que alguien lo usara.

**El arreglo:** las cuatro llaman a `verifyServiceCaller` antes de cualquier trabajo y responden 401 «No autorizado.» si no es el cron. Su `verify_jwt` sigue en `true` en producción; con la Fase 4 pasan a `false`, como las otras funciones de los cron. Los cron entran por el camino 2 de §9.2, el mismo de las seis de §9.1.

**La guarda:** `serviceCallerAuth.test.mjs` exige que **toda función que aparece como destino de un cron en una migración** compruebe quién la llama (`verifyServiceCaller` o, con `verify_jwt = true`, los helpers de claims de §9.5). Con el código anterior, esa prueba falla con estas cuatro.

**Cómo se comprueba sin correr el barrido:** con la llave pública se espera 401. Solo se manda después de confirmar que la versión nueva está viva, porque con la anterior esa misma llamada corre el barrido y manda correos reales. El token inventado no sirve aquí: el portón lo rechaza antes del código, con la versión vieja y con la nueva.

**Despliegue (2026-12-11, 16:17–16:20 UTC):** las cuatro, con su bandera viva (`verify_jwt = true`).

| Función | Versión viva |
|---|---|
| `send-scheduled-reports` | 71 |
| `send-billing-reminders` | 53 |
| `operational-reminders-sweep` | 19 |
| `archive-onboarding-live-data` | 57 |

**Comprobado después:**
- **Llave pública:** 401 «No autorizado.» en las cuatro, enviada después de leer las versiones vivas. Los cuerpos fueron los más inofensivos de cada una: un id inexistente para `send-scheduled-reports`, un ensayo de solo avisos de uso para `send-billing-reminders` y `{}` para las otras dos.
- **Latidos:** cada función anota el suyo solo después de pasar la comprobación, así que un latido nuevo prueba que el cron entró. Revisados a las 18:15 UTC, todos con éxito y sin fallas desde el despliegue (`consecutive_failures` 0; la última falla de cada uno es de septiembre u octubre):

  | Cron | Corridas después del despliegue |
  |---|---|
  | `send-scheduled-reports` | Cada 5 min, la última a las 18:13 |
  | `usage-alerts-sweep` | Cada 15 min, la última a las 18:04 |
  | `operational-reminders-sweep` | 17:13 y 18:13 |
  | `archive-onboarding-live-data` | 16:59 y 17:59 |

- **`billing-send-reminders`** corre una vez al día, a las 13:00 UTC; la de hoy fue antes del despliegue. Llama a la misma función con la misma llave de Vault (`chatwoot_sync_jwt`) que `usage-alerts-sweep`, que ya entró, así que su corrida siguiente solo lo confirmaba. **Confirmado:** la del 2026-12-12 a las 13:00 UTC dejó latido sano (0 fallas seguidas), y ningún otro cron de producción estaba atrasado ni fallando.

### 9.8 `chatwoot-sync` anotaba latidos de cron que no eran del cron (en producción desde el 2026-12-13)

**Qué pasaba:** `chatwoot-sync` decidía qué latido anotar con el `purpose` del cuerpo, **antes** de saber quién llamaba. Cualquier error caía en el mismo `catch`, que anotaba una falla de ese cron, también el rechazo de un pedido sin autorización. Por eso:
- **Quien tuviera la llave pública del sitio podía hacer fallar los latidos.** Con el cuerpo `{}` anotaba fallas de `sync-chatwoot-diario`, y con `{"purpose": "inventory_reconciliation"}` del cron de 5 minutos. A las 3 seguidas, `cron-heartbeat-monitor` avisa: alarmas falsas. No entraba a nada; respondía 400 «Invalid authenticated user.».
- **Una sincronización puntual anotaba un éxito del cron diario.** `organization-integrations-api` sincroniza un negocio al conectar su Chatwoot (`organization_id`, sin `purpose`) y anotaba `sync-chatwoot-diario` aunque el barrido no hubiera corrido. Va contra la regla de `CLAUDE.md`: un job que también se llama de forma puntual solo deja latido en el barrido del cron.

**Evidencia:** la sonda de los cron en pruebas mandó 2 pedidos no autorizados a las 21:40 UTC. Minutos después, `sync-chatwoot-diario` tenía 2 fallas seguidas con «Authorization header is required.». Las otras 16 funciones rechazaron sin anotar nada.

**El arreglo** (`_shared/sync-cron-heartbeat.ts`):
- el latido se decide **después** de saber quién llama: solo la llave de servicio sin `organization_id` (el barrido) deja latido (`syncCronHeartbeatTarget`);
- un rechazo es `SyncAuthorizationError`: 401 sin credencial válida, 403 si la tiene y no le toca. Responde antes de tocar cualquier latido;
- si es el cron el que ya no entra (una llave mal cargada en Vault), su latido deja de llegar y el monitor avisa igual, por atraso.

**La guarda:** `tests/features/syncCronHeartbeat.test.mjs`. Con el código anterior fallan 2 de sus 3 pruebas.

**En producción desde el 2026-12-13**, con el resto de la Fase 1: `chatwoot-sync` va sin `verify_jwt` y la sonda de producción le da 401 con un token inventado y con la `anon`, como a las otras.

---

## 10. Los 5 Chatwoot de prueba pueden estar apagados

**Estado:** en producción desde el 2026-12-13, sola, por «a producción» del dueño: PR #74 (el commit `43e1679e` aplicado sobre `main`) y PR #75 (la exportación del flujo). Se siguió §10.6: `db push --include-all`, porque producción ya tenía `20261211140000`, más nueva; `chatwoot-sync` redesplegada con su `verify_jwt = true` vivo; el generador del flujo de errores con su comparación y `--apply`, `verify:n8n` y la exportación. El primer latido de `reconcile-chatwoot-inventory` después del despliegue trae `test_instances_unreachable` y `test_instance_failed_accounts`, con las 7 cuentas sincronizadas. Los tipos de `main` no se regeneraron: `_shared/chatwoot-test-instances.ts` usa `asUntypedRpcClient`. El arreglo de latidos de `chatwoot-sync` (§9.8) no subió: sigue en la rama.

**Hallazgos de la subida:**
- `main` no declaraba `@electric-sql/pglite`, que usa `chatwootSecretsRedaction.test.mjs` desde el arreglo de seguridad del 2026-12-11: con una instalación limpia, `npm run check` fallaba. Se agregó en el PR #74, misma versión que `staging`.
- Un `--apply` del generador con la salida a un filtro que falla (un `grep` con un patrón inválido) se cortó después del respaldo y antes de escribir. Antes de dar algo por aplicado, se vuelve a comparar: si no hay diferencia contra lo versionado, no se escribió.
- La exportación marca «DRIFT» en `citas.json`, `reuniones.json` y `campanas.json` solo por los finales de línea del working copy de Windows: `git diff` no les ve cambios.

### 10.1 Por qué

- **En 10 días fallaron 470 sincronizaciones, todas de estas 5 instancias.** Prodeseg y Metrovalores, en Chatwoot Cloud, no fallaron ni una vez.

  | Negocio | Chatwoot | Fallidas |
  |---|---|---|
  | Prodeseg Test | test3 | 177 |
  | Test 100 | test5 | 103 |
  | Test 3 | test1 | 101 |
  | testpayhone | test4 | 69 |
  | Test 4 | test2 | 20 |

- **No estaban apagados, sino lentos.** En los últimos 3 días hubo 185 fallas, todas «Chatwoot /conversations failed: 500», con 27 s de promedio hasta el error; las 4 548 exitosas tardaron 15 s. Cinco corridas quedaron en `running`: las cortó el límite de 150 s y no dejaron latido. De ahí el correo «[SimpliaLeads][Infra] job(s) sin latido: reconcile-chatwoot-inventory» (el último, el 2026-12-06). El diseño cubre los dos casos: apagado y lento.

### 10.2 La regla

- **Lista fija:** `public.chatwoot_test_instances` (migración `20261209150000`) tiene los 5 hosts. Cambiarla exige otra migración; no hay interruptor en `/admin`.
  - Se compara por host contra `organization_chatwoot_accounts.chatwoot_base_url`, con `public.chatwoot_url_host`.
  - Mayúsculas, puerto y ruta no importan. Un parecido (`chatwoot-test3.simpliaconsulting.com.evil.example`) no cuenta.
- **Marca de caída:** `unreachable_since` se pone en la primera falla seguida y se quita apenas responde. Junto a ella quedan `last_checked_at` y `last_error`. La escriben `chatwoot-sync` y el flujo de errores de n8n, con `record_chatwoot_test_instance_probe`.
- **Sonda:** `GET /api` con 5 s de límite. Vivo solo con 2xx, JSON con `version` de texto y `data_services` ausente u `ok`.
  - La regla existe en TS (`probeChatwootInstance`, `_shared/chatwoot-test-instances.ts`) y en SQL (`n8n_error_record_test_chatwoot_probe`). Cambia las dos juntas.
  - Un Chatwoot sano responde en ~1,7 s (medido el 2026-12-09: test1 en 4.19.1, test3 en 4.18.0).

### 10.3 Qué hace cada pieza

| Pieza | Qué hace |
|---|---|
| `chatwoot-sync` | Lee la lista (`chatwoot_test_instance_accounts`), sondea los hosts de prueba en paralelo y sincroniza **primero las cuentas reales** (`orderSyncTargets`). Una cuenta de prueba que no respondió se omite en segundos. Una que respondió tiene 20 s por pedido, y todos sus pedidos se cortan a los 125 s de corrida, para que el latido se escriba antes de los 150 s. Al terminar anota las sondas. |
| Latidos | `reconcile-chatwoot-inventory` y `sync-chatwoot-diario` fallan solo si fallaron **todas las cuentas reales** (`syncHeartbeatOutcome`); las de prueba no cuentan. Una falla en Cloud o en otro Chatwoot autoalojado sigue fallando el latido. El latido guarda `test_instance_failed_accounts` y `test_instances_unreachable`. |
| Repartos | Con la marca puesta, `claim_due_followups`, `claim_campaign_recipients` y el barrido de `claim_bot_event_deliveries` saltan al negocio (`organization_chatwoot_available`). Lo pendiente espera; no se consume ni se pierde. La entrega inmediata, con `p_delivery_id`, no salta. |
| Flujo de errores de n8n | Siempre registra. Solo calla el aviso si el pedido que falló iba a uno de los 5 hosts y ese host no responde en ese momento (§10.4). |
| Sync manual | La respuesta trae `error` (el primer motivo, que muestra la app) y `test_instances_unreachable`. |

**Al prenderlo:** la siguiente corrida de `chatwoot-sync` (5 min o menos) o la próxima sonda de n8n quita la marca, y todo sigue sin tocar nada.

### 10.4 El flujo de errores de n8n

`Log Error` → `Find Test Chatwoot Target` → `Targets Test Chatwoot?`:

- **Sí** → `Probe Test Chatwoot` → `Record Test Chatwoot Probe` → `Alert Needed?` → `Load Alert Recipients` y los avisos de siempre.
- **No** → `Load Alert Recipients` directo.

Puntos clave:

- **De dónde sale el destino:** `Build Error Report` deja `request_url`, tomado de `error.context.request.uri` (o `url`). Es donde n8n guarda el pedido HTTP que falló: la fila de `n8n_error_logs` del 2026-10-28 («Answer cita duplicada») lo trae con `chatwoot-test1`. Si no está, se usa la primera URL del mensaje.
- **No se usa la marca de `chatwoot-sync`:** una ejecución a medias cuando se apaga el contenedor falla en segundos, y la marca llega hasta 5 minutos después. Por eso n8n sondea en ese momento, y su sonda también pone la marca, así que los repartos paran de inmediato.
- **Falla hacia avisar:** si la base o la sonda no contestan, el aviso sale. Solo un `true` explícito de `n8n_error_record_test_chatwoot_probe` lo calla. Lo comprueba `technicalSupportTestChatwoot.test.mjs`.
- **No es el filtro que se descartó** en `N8N_WORKFLOW.md` §79 (callar por texto los avisos de la cuenta de OpenAI). Aquí no se lee el mensaje para decidir: se usa el destino del pedido y una sonda en vivo, y solo para los 5 hosts.

### 10.5 Hallazgos negativos: lo que no cambió, y por qué

- **`conversation_health_findings()` no cambia.** Ninguno de sus 5 hallazgos depende de que Chatwoot responda: `handoff_no_recipient`, `reopened_then_handoff`, `repeated_question`, `confirmed_without_booking` y `question_dropoff`. El plan lo listaba; revisado, no hacía falta.
- **Los otros latidos no fallan por el Chatwoot de un negocio:**
  - `campaign-dispatch-worker` solo falla si se cae la corrida entera;
  - `bot-delivery-worker` siempre registra éxito;
  - `qualification-handoff-dispatcher` falla solo si hubo fallas y ningún envío de correos o avisos (sus etiquetas reintentan con espera y no cuentan);
  - `cron-heartbeat-monitor` solo mira latidos.
- **`can_run_organization_automation` no se tocó:** decide suscripción y prueba, otra cosa.
- **`claim_email_campaign_recipients` no cambió:** las campañas por correo salen por Gmail o Microsoft, no por Chatwoot.
- **Nada caduca mientras tanto:** `bot_event_deliveries` solo tiene `pending`, `processing` y `delivered`, así que lo que el barrido salta espera.
- **`provider-status-api` no cambia:** solo vigila la página de estado de Chatwoot Cloud.
- **En 30 días, ningún aviso de n8n vino de un Chatwoot de prueba caído.** Las 8 filas de `n8n_error_logs` son OpenAI sin saldo, webhooks sin negocio y tiempos de espera del pooler. El ruido venía solo de `chatwoot-sync`. n8n le habla a un Chatwoot cuando ese Chatwoot le manda un webhook (apagado, no puede) o cuando se reclaman seguimientos o reentregas (ahora se saltan). Lo que queda es una ejecución a medias al apagar, y eso cubre §10.4.
- **Leyendo esos errores apareció un token de Chatwoot en claro** dentro de `error_payload` (el pedido HTTP fallido trae sus encabezados). Se corrigió aparte, con un disparador que limpia toda credencial al guardar: [`INCIDENTE_CREDENCIALES_EN_ERRORES_N8N_2026-12-09.md`](INCIDENTE_CREDENCIALES_EN_ERRORES_N8N_2026-12-09.md). La sonda del flujo de errores solo lee `request.uri`, nunca los encabezados.

### 10.6 Cómo sube a producción («a producción»)

1. `npx supabase db push --remote --yes`: migración `20261209150000`.
2. `node scripts/gen-database-types.mjs`. Con los tipos regenerados, `asUntypedRpcClient` de `_shared/chatwoot-test-instances.ts` puede pasar a llamadas tipadas.
3. Redesplegar `chatwoot-sync` con su `verify_jwt` vivo, leído del proyecto.
4. n8n:
   - `node scripts/n8n_technical_support_workflow.mjs` compara con lo vivo y no escribe. Se detiene si lo vivo no es igual a `n8n/workflows/soporte-tecnico.json` ni a una versión anterior de ese archivo en git: una copia vieja que nadie tocó a mano se actualiza, un cambio a mano no.
   - Después, `--apply`: guarda un respaldo, conserva las sticky notes, verifica, y `--restore` vuelve atrás.
   - Luego `npm run verify:n8n` y `node scripts/n8n_export_workflows.mjs`.
   - Ese mismo despliegue trae el asunto del catálogo de correos («[SimpliaLeads][n8n][Error] …») y el logo de `simplialeads.com`, que estaban pendientes.
5. **Comprobar:**
   - el siguiente latido de `reconcile-chatwoot-inventory` en verde;
   - `select * from public.chatwoot_test_instances`;
   - en la Fase 3, el humo de apagar test3 (§7).

### 10.7 Pruebas

- `tests/features/chatwootTestInstances.test.mjs`, `chatwootSyncBudget.test.mjs` y `technicalSupportTestChatwoot.test.mjs`.
- **El SQL se probó en Postgres 17 (Docker) con tablas de apoyo:**
  - lectura del host y rechazo del parecido;
  - disponibilidad que se apaga y se prende;
  - fecha de la primera caída estable, y Cloud que nunca entra a la lista;
  - el CHECK y los permisos;
  - el barrido de entregas salta a un negocio caído y la entrega inmediata no;
  - la decisión de n8n en cada caso: 404, sin respuesta, HTML con 200, base de Chatwoot caída, versión numérica, arreglo, 302, y `data_services` ausente cuenta como vivo.

---

## 11. Cómo sabe cada pieza en qué entorno corre

**Estado:** construido en la rama `feat/entorno-de-pruebas` (2026-12-09), Fase 1, puntos 1 a 3. **En producción no cambia nada:** sin variables nuevas, cada valor es el de producción.

### 11.1 Las variables

| Variable | Dónde | Producción | Pruebas |
|---|---|---|---|
| `APP_ENV` | Funciones | Sin definir (o `production`) | `staging`. Cualquier otro valor es un error: un typo no convierte pruebas en producción |
| `APP_BASE_URL` | Funciones | Sin definir: `https://simplialeads.com` | Obligatoria, https y fuera de los hosts de producción (`https://pruebas.simplialeads.com`) |
| `N8N_BASE_URL` | Funciones | Sin definir: `https://n8n-padre.simpliaconsulting.com` | Obligatoria y https: `https://n8n-padre.simpliaconsulting.com`, el mismo n8n. Es el único host de producción que pruebas acepta, y solo en esta variable (`SHARED_N8N_HOST`) |
| `EMAIL_ASSET_BASE_URL` | Funciones | Sin definir: `https://simplialeads.com` | Opcional: sin definir, la `APP_BASE_URL` de pruebas |
| `BILLING_REPLY_DOMAIN` | Funciones | Sin definir: `recepcion.simplialeads.com` | Obligatoria y fuera de producción |
| `EMAIL_ALLOWED_RECIPIENTS` | Funciones | Se ignora | A quién puede salir un correo (§11.3). Vacía = no sale ninguno |
| `META_TEST_EVENT_CODE` | Funciones | Se ignora | Opcional: con ella, todo evento de Meta CAPI sale como prueba; sin ella, como en producción (§11.4) |
| `LEGAL_SYNC_PEER_URL` | Funciones | Sin definir: producción no copia los textos legales a ningún lado. Definida: la `legal-terms-sync` de pruebas, nunca un host de producción | Sin definir: la `legal-terms-sync` de producción. Es la única dirección que va al revés: desde pruebas **debe** ser producción, porque los textos legales son siempre iguales en los dos (`docs/legal/README.md`) |
| `LEGAL_SYNC_SECRET` | Funciones | El mismo valor que en pruebas | Desde `.env.pruebas.local`. Firma la copia de los textos legales entre los dos; sin él, lo publicado en /admin → Legal rige solo en ese entorno |
| `VITE_APP_ENV` | Navegador, horneada al compilar | Sin definir (o `production`) | `staging`: banda «Entorno de pruebas», título «[PRUEBAS]», `noindex` y Faro con `environment = pruebas` |
| `billing_settings.environment` | Base (`public.app_environment()`) | Sin fila: `production` | Fila `"staging"`. Un CHECK solo acepta `"production"` o `"staging"` |

- **Las direcciones de producción viven solo en `_shared/environment.ts`.** Una función que trae fija una o que lee esas variables por su cuenta hace fallar `environmentIsolation.test.mjs`. El 2026-12-09 eran 12 direcciones fijas y 25 lecturas sueltas.
- **Se leen en cada llamada, no al cargar la función:** en pruebas, una variable faltante rompe solo la acción que la usa.
- **`APP_BASE_URL` es el único nombre.** `APP_PUBLIC_URL` se quitó. En producción no cambia nada: no estaba definida, y su respaldo ya era `APP_BASE_URL`. Se comprobó el 2026-12-09 comparando huellas SHA-256 de los secretos vivos, sin leerlos: `APP_BASE_URL`, `EMAIL_ASSET_BASE_URL` y `BILLING_REPLY_DOMAIN` son iguales a los valores por defecto, y `N8N_BASE_URL` y `APP_ENV` no existen.
- **PayPhone ya no vuelve al origen del navegador:** `publicOrigin` de `payments-onboarding-api` usa la app del entorno. En producción no cambia, porque `APP_BASE_URL` siempre estuvo definida y le ganaba al origen.

### 11.2 Los webhooks del asistente y de Chatwoot

- **Cada entorno tiene sus propias rutas de n8n** (`BOT_WEBHOOK_PATHS` en `_shared/n8n-bot-webhook.ts`), porque el host es el mismo `n8n-padre`:

  | Flujo | Producción | Pruebas |
  |---|---|---|
  | Citas | `/webhook/a78de2b5-…` | `/webhook/9b02205a-…` |
  | Reuniones | `/webhook/d0a94982-…` | `/webhook/461f9f54-…` |

  La variante de n8n cambia la ruta del nodo Webhook con el mismo mapa (`webhookPaths` de `n8n/environments/pruebas.json`), y `n8nEnvironmentVariant.test.mjs` compara los dos. Los nodos Wait no cambian: n8n ya los comparte entre citas y reuniones.
- **Cada entorno borra solo sus propios webhooks.** `deleteForeignSimpliaWebhooks` solo borra las URL cuya base está en su lista (su webhook de sincronización y sus rutas de n8n). Como las rutas son distintas, producción nunca borra las de pruebas, ni al revés (`n8nBotWebhookUrl.test.mjs`).
- Por eso, **en la Fase 3 hay que retirar los webhooks de producción de test2 a test5** por API, con ensayo primero (§7, Fase 3, punto 6). Mientras existan, un mensaje de esos Chatwoot llegaría a los dos entornos.
- **La copia de negocios lleva la fila `n8n` de `integration_project_ids` a la ruta de pruebas** y no copia la de `google_calendar_oauth` (§15.2).

### 11.3 El correo en pruebas

`_shared/staging-email-guard.ts`. Los negocios copiados traen correos de clientes y leads reales.

- **Solo sale a `EMAIL_ALLOWED_RECIPIENTS`:** direcciones completas o dominios con `@` delante, separados por comas (`dueno@ejemplo.com, @simpliaconsulting.com`).
  - Un dominio de correo gratuito entero (`@gmail.com`, `@hotmail.com`…) se rechaza: dejaría pasar a cualquier persona. Para esas cuentas va la dirección completa.
  - Una entrada mal escrita es un error, no se ignora.
  - Un subdominio no cuenta como su dominio.
- **O a quien un administrador agregó a su equipo** (decisión del dueño, 2026-12-23: «que en pruebas sea igual que en producción»). Antes había que sumar a mano cada correo nuevo del equipo a la lista, y si se olvidaba, la invitación no llegaba (Operadores 3, 4 y 5 de Prodeseg Test, 2026-12-22).
  - `invite-organization-member` anota en `public.staging_team_email_recipients` (migración `20261223130000`) la dirección que el administrador escribió al **invitar**, **«Reenviar invitación»**, **«Actualizar contacto»** y al **cambiar un correo**. La anota antes de enviar, porque Auth manda la invitación dentro de la misma llamada a `inviteUserByEmail`.
  - `sendSimpliaEmail` (SES) lee esa tabla y se la pasa a la guarda. Así le llega todo lo que manda Simplia a esa persona: invitación, recuperación de contraseña, confirmación de correo nuevo y avisos de derivación al asesor. Código: `_shared/staging-team-recipients.ts`.
  - **No entran solas las personas copiadas de producción** (§15): sus correos son reales y nadie los escribió en pruebas. Siguen necesitando la lista, salvo que un administrador las reinvite o les reenvíe la invitación.
  - **El buzón del negocio y los cobros no la miran:** le escriben a leads y clientes, y siguen solo con la lista.
  - Si la tabla no se puede leer, decide solo la lista y el envío sigue. En producción la tabla existe vacía y el código no la lee ni la escribe.
  - Guarda: `stagingEmailGuard.test.mjs`.
- **El asunto lleva «[PRUEBAS] »** delante.
- **Lo retenido se registra enmascarado** en los logs de la función: `[pruebas] correo (support): correo retenido para cl***@gmail.com; …`.
- **Si todos los destinatarios quedan retenidos, el flujo sigue:**
  - SES devuelve el id `bloqueado-en-pruebas:<uuid>`;
  - en las campañas por correo, ese id queda como `provider_message_id` de la fila;
  - la confirmación de pago de `lead-payments-api` se omite.
- **Auth también pasa por la guarda** (invitaciones, recuperación de contraseña y confirmaciones salen por `auth-email-hook`, que usa SES), **pero da el correo por enviado aunque se retenga:** el usuario se crea y el pedido responde 200. Por eso cada camino de Equipo que invita (invitar, «Actualizar contacto», «Reenviar invitación» y el cambio de correo de quien nunca entró) devuelve `emailRetainedInStaging`. Desde el 2026-12-23 solo es verdadero si el correo no se pudo anotar en la lista del equipo y tampoco está en `EMAIL_ALLOWED_RECIPIENTS`, y entonces la pantalla dice «no le llegará el correo…» en vez de «Invitación enviada». Hasta el 2026-12-13 decía «Invitación enviada» igual, y el dueño esperó un correo que nunca iba a llegar. En producción el aviso nunca aparece. Para que le llegue a alguien que quedó retenido: «Reenviar invitación» en Equipo, que vuelve a anotar el correo (un usuario sin confirmar recibe otra). La recuperación de contraseña no avisa: responde igual exista o no la cuenta, a propósito.
- **Pasan por ahí los tres caminos que entregan correo desde las funciones:**
  - `sendSimpliaEmail` (SES);
  - `sendBusinessEmail` (Gmail o Microsoft 365 del negocio);
  - el Gmail de `lead-payments-api`.

  `stagingEmailGuard.test.mjs` falla si aparece un cuarto camino sin el filtro.
- **n8n manda sus propios correos** y no pasan por este filtro:
  - las confirmaciones al lead salen del buzón que el negocio conecte en pruebas;
  - los avisos de Soporte Técnico salen con la credencial de Gmail de los avisos, que es la de producción (§11.5).

  Por eso en los negocios de pruebas solo conversan contactos de QA.

### 11.4 Meta CAPI en pruebas

- **Meta CAPI en pruebas funciona igual que en producción** (decisión del dueño, 2026-12-13): un evento de un negocio de pruebas llega a su conjunto de datos y Meta lo cuenta como real. La copia trae Meta «sin token y apagado» (§15.2), así que se enciende negocio por negocio, al reconectarlo.
- **Con `META_TEST_EVENT_CODE` en las funciones de pruebas, todo evento sale como prueba** (`withStagingTestEventCode`, en `_shared/meta-capi-transport.ts`, el único lugar que envía eventos a Meta): Meta lo muestra en «Eventos de prueba» y no lo cuenta como conversión. Hoy no está cargado.
- Uno que ya trae su código, como el del botón «Probar», lo conserva.
- **Sin probar en pruebas: el botón «Probar» con un anuncio y sin él.** Lo prueba el dueño más adelante, en pruebas, con Prodeseg Test (decisión del 2026-12-13). Un evento con anuncio necesita una conversación real que llegue desde uno (`META_ADS_Y_CAPI.md` §9).
- **Hallazgo:** hasta el 2026-12-13 el código global era obligatorio en pruebas. Sin él no salía ningún evento, ni siquiera el del botón «Probar», que ya trae el código del negocio; así no se podía usar CAPI como en producción.
- **En producción, un evento real nunca lleva código de prueba**, aunque la variable exista.

### 11.5 Las alertas en pruebas

- **`public.n8n_alert_targets()`** (migración `20261209160000`): con `app_environment() = 'staging'` y sin destinatarios cargados, devuelve vacío en lugar de caer en el correo y el WhatsApp sembrados del dueño.
  - En producción devuelve lo mismo que antes.
  - Con la lista vacía, `cron-heartbeat-monitor` no envía el aviso.
- **Los avisos de n8n sí salen, marcados como de pruebas** (decisión del dueño, 2026-12-10). La copia «Technical Support Simplia Leads - Entorno Pruebas» conserva sus nodos de aviso:
  - los flujos de pruebas la nombran en `errorWorkflow`, así que solo recibe errores de pruebas;
  - escribe en `n8n_error_logs` de la base de pruebas;
  - `n8n_alert_targets()` de pruebas devuelve vacío, y el aviso cae en los respaldos fijos del flujo: el WhatsApp del dueño en «Fan Out WhatsApp Recipients» y su correo en «Notify by Email»;
  - el mensaje (plantilla `aviso_crash`) lleva el nombre del flujo que falló, que en pruebas termina en « - Entorno Pruebas». Así el dueño sabe que es de pruebas sin cambiar la plantilla de WhatsApp.
- **`cron-heartbeat-monitor` de pruebas no avisa:** usa `n8n_alert_targets()`, vacío, y no tiene respaldos fijos.

### 11.6 Pruebas y evidencia

- **Pruebas automáticas:**
  - `tests/features/environmentIsolation.test.mjs`, que además fija que `n8n-padre` solo vale en `N8N_BASE_URL` y que lo que pruebas crea en n8n lleva el sufijo (`n8nObjectName`)
  - `n8nBotWebhookUrl.test.mjs`, con las rutas de cada entorno
  - `durableBotDelivery.test.mjs`
  - `stagingEmailGuard.test.mjs`
  - `tests/domain/appEnvironment.test.mjs`
- **El SQL se probó en Postgres 17 (Docker):**
  - producción con y sin destinatarios;
  - pruebas con y sin destinatarios;
  - el CHECK rechaza `"pruebas"` y un objeto;
  - `anon` y `authenticated` sin acceso, y un JWT de usuario rechazado;
  - la migración aplicada dos veces.
- **Al subir («a producción»):**
  - `db push` de `20261209160000`, que no cambia lo que devuelve `n8n_alert_targets()` en producción;
  - `node scripts/gen-database-types.mjs`, para que aparezca `app_environment`;
  - redesplegar las funciones que cambiaron, con su `verify_jwt` vivo.

  Todo es inerte en producción mientras `APP_ENV` no exista.

---

## 12. Migraciones repetibles

**Estado:** construido en la rama `feat/entorno-de-pruebas` (2026-12-09), Fase 1, punto 5. **Producción no cambia:** ya corrió estas migraciones y no las vuelve a correr. `db push` compara versiones, no el contenido de los archivos.

El proyecto de pruebas se arma aplicando todas las migraciones sobre una base vacía. Tres cosas lo impedían:

| Migración | Qué pasaba en una base nueva | Ahora |
|---|---|---|
| `20260426190000` | Sembraba en Vault `chatwoot_sync_project_url` con la URL de un proyecto viejo (`oqmjnvbbznzsnecvswex`): todos los cron habrían llamado a otro proyecto | Si el secreto falta, solo avisa. La URL la carga en Vault quien prepara el proyecto |
| `20260914060000`, `…080000`, `…090000` y `…100000` | `cron.alter_job((select jobid …))` con un job que no existe aborta la migración: `could not find valid entry for job <NULL>`. `provider-status-chatwoot` solo se agenda si sus secretos ya están en Vault | Reprograman solo los jobs que existen y avisan de los que faltan |
| `20261026150000` | Abortaba: «No se encontró la organización Prodeseg» | Sin negocios, no hay historial que reescribir y sale. Con negocios y sin Prodeseg sigue abortando, como antes |

**Evidencia** (Postgres 17 en Docker, con `cron` y `vault` simulados; `alter_job` lanza ante un id nulo, como el real):
- **Las versiones de antes, en una base vacía:** sembraban la URL vieja, abortaban por Prodeseg y abortaban con `job <NULL>`.
- **Las nuevas, en una base vacía:**
  - la de Vault solo avisa y no crea nada;
  - la de cobros sale sin error;
  - las de cron dan 18 avisos y ningún error.
- **Con los 15 jobs presentes, como en producción:** la versión de antes y la nueva dejan las mismas agendas (misma huella MD5), que son las de producción.
- **Con el secreto de Vault ya cargado:** la nueva no lo toca.

**Revisado y sin cambios:**
- **Las tres llamadas a `cron.unschedule('…')` por nombre** ya estaban protegidas, con `exception when others` o `if exists`.
- **Las dos migraciones con ids fijos no hacen nada en una base vacía:**
  - `20261013100000`: un `insert … select … where r.id = …`;
  - `20261208190000`: un `update … where organization_id = …` de Metrovalores.
- **Los `insert into public.organizations`** viven dentro de funciones: no corren al migrar.

**En pruebas, Vault** (lo imprime `preparar-proyecto.mjs`, §16.5; lo corre el dueño):
- `chatwoot_sync_project_url` con la URL del proyecto de pruebas;
- `cron_service_key` con su llave secreta (`sb_secret_…`, Fase 4), seguido de `select public.schedule_provider_status_cron();`.

Pueden crearse antes o después del primer `db push`: los cron los leen en cada corrida.

**La reproducción completa, en el proyecto de pruebas (2026-12-11).** El primer `db push` aplicó 45 de las 283 migraciones y se detuvo en `20260709170000`. Para ver todas las fallas de una vez sin dejar nada escrito, se ensayaron las pendientes contra la base de pruebas **dentro de una transacción que se deshace al final**, con un savepoint por migración (así una falla no tapa a las siguientes). Las cinco migraciones con su propio `begin;`/`commit;` se ensayan sin esas líneas. Fallaron dos:

| Migración | Qué pasaba en una base nueva | Ahora |
|---|---|---|
| `20260708185417` | Era un archivo vacío («placeholder»): la migración se aplicó en producción el 2026-07-08 fuera del repositorio. Creaba `public.set_n8n_chat_history_tenant_columns()` y su disparador, y sin ellos `20260709170000` aborta al revocarle permisos | El SQL se recuperó del historial de producción (`supabase_migrations.schema_migrations`, «n8n_chat_histories_tenant_backfill») y el archivo lleva ese nombre. El relleno de filas viejas solo corre si la tabla tiene `session_id` |
| `20261022162000` | Abortaba: «No se encontró la referencia esperada a public.meta_capi_events». La migración base ya trae `cw.meta_capi_events` en una instalación nueva | Si ya usa `cw.meta_capi_events`, no hay nada que corregir y sale. Sin ninguna de las dos referencias sigue abortando |

Con las dos corregidas, el ensayo pasa las 239 pendientes sin fallas. `20260708185417` ya había quedado registrada en pruebas como aplicada (vacía), así que se marca como no aplicada (`supabase migration repair --status reverted`, solo metadatos de pruebas) antes del siguiente `db push`.

**`20260709171217` sigue vacía, a propósito:** en el historial de producción tiene el mismo nombre que `20260709170000` y hace lo mismo. Es la única migración vacía, y la prueba lo exige.

**Pasar el ensayo no prueba que el esquema sea igual al de producción**, porque producción tiene objetos creados fuera de las migraciones. Por eso, después del `db push`, se compara el esquema completo con producción (Fase 3, paso 2) y toda diferencia se corrige.

### 12.1 Comparación de esquemas con producción (2026-12-11)

**Cómo se compara, sin escribir en ninguno de los dos:**
- Una consulta al catálogo saca una huella MD5 por objeto: columnas, restricciones, índices, disparadores, políticas, permisos y RLS de cada tabla, vistas, funciones (cuerpo, `security definer` y permisos), enums, extensiones, cron y buckets.
- Las huellas de pruebas se leen por Postgres directo. Viajan como una lista `values` dentro de una consulta de solo lectura a producción, que devuelve únicamente las diferencias.
- Se baja por niveles: primero por tipo de objeto y esquema, después por tabla y al final por objeto.
- Antes de comparar se quita `chr(13)` de los dos lados (ver «Fin de línea»).

**Diferencias esperadas** (no son deriva):
- **Lo que solo tiene la rama:** 17 funciones (`app_environment`, `cron_service_headers`, `redact_*`, …; las `chatwoot_test_instance_*` y la tabla `chatwoot_test_instances` ya están en producción desde el 2026-12-13), el CHECK `billing_settings_environment_valid`, los disparadores `redact_secrets` y los comandos de cron con `cron_service_headers()`. Producción los recibe con «a producción».
- **De la plataforma:** versiones de `pg_net` (0.20.3 frente a 0.20.4) y `supabase_vault` (0.3.1 frente a 0.3.2), y la publicación `supabase_realtime_messages_publication`.
- **De los datos de pruebas:** el cron de Partners apagado, y `provider-status-chatwoot`, que se agenda después de cargar Vault.
- **Siete funciones solo difieren en comentarios.** Producción perdió los `--` de su cuerpo: `claim_billing_notification_deliveries`, `claim_due_lead_payments`, `enqueue_billing_dunning_events`, `enqueue_usage_alerts`, `is_valid_ec_ruc`, `register_payment_proof` y `suspend_overdue_subscriptions`. Sin comentarios son idénticas.

**Deriva encontrada y corregida** con la migración `20261211130000_converge_schema_with_production.sql`:

| Objeto | Producción | Base nueva | La migración |
|---|---|---|---|
| `public.n8n_chat_histories` | La forma que crea el nodo «Postgres Chat Memory» de n8n: `id bigint` identity, `session_id`, `message`, `pipeline_stage`, datos del contacto, y `conversation_id`/`role`/`content` opcionales. Más dos índices por `session_id` | La forma de `20260630120000` (`id uuid`, columnas obligatorias). n8n no puede escribir ahí, y el archivo a `cw.*` falla (`uuid` contra `bigint`) | La reconstruye **solo si no tiene `session_id`**. En producción no hace nada |
| `public.scheduled_appointments` | 11 columnas que puso n8n o el editor (`agency`, `meeting_link`, `product`, recordatorios, `meeting_id`, `identification`, `age`, `city`) y sin `location_name` | Sin esas 11, con `location_name` (nadie la lee) | `add column if not exists` y `drop column if exists`. En producción no hace nada |
| `public.n8n_lead_payments_sent` | RLS encendida | Sin RLS | La enciende |
| Disparador de eventos `ensure_rls` → `public.rls_auto_enable()` | Existe: es la opción «auto-enable RLS» del panel de Supabase y enciende la RLS de toda tabla nueva de `public` | No existe | Los crea con la misma definición y los mismos permisos, solo si faltan |

**Ensayo de la migración** contra la base de pruebas, aplicada dos veces dentro de una transacción que se deshace al final:
- La primera pasada deja las dos tablas con las columnas de producción, la secuencia `n8n_chat_histories_id_seq`, la RLS y `ensure_rls`. Los permisos de `rls_auto_enable` quedan como en producción: `{postgres=X/postgres,service_role=X/postgres}`.
- La segunda pasada, que simula producción, deja exactamente lo mismo.
- Una tabla nueva de `public` creada después nace con RLS.

**Fallo de producción que salió de la comparación:** `archive-onboarding-live-data` copia `select *` de cada tabla de `public` a su espejo en `cw` (`n8n_error_logs`, `n8n_chat_histories`, `n8n_followups_sent`, `scheduled_appointments`).
- **Citas:** a `cw.scheduled_appointments` le falta `lead_payment_intent_id`, porque `20260910130000` solo la puso en `public`. Su CHECK de estado tampoco acepta `pending_payment`. El archivo de citas falla en cada corrida: 2922 corridas con `PGRST204` en 30 días. La última copia buena de citas es del 2026-08-26: 12 filas en `cw` contra 34 en `public`.
- **Seguimientos:** a `cw.n8n_followups_sent` le faltan `status`, `skip_reason` y `error_message`. Hoy no falla solo porque `public.n8n_followups_sent` está vacía; la primera fila lo habría roto igual.
- **Nada se perdió:** `public.*` nunca se purga y sigue teniendo todo. Al llegar las columnas, el siguiente archivo copia lo atrasado desde su marca de agua.
- **Por qué no avisó:** el latido daba «éxito» si al menos un negocio archivaba. Ahora falla si falla cualquier negocio, y su mensaje nombra los primeros tres con su error. `cron-heartbeat-monitor` avisa a los tres fallos seguidos.

La migración agrega esas columnas al espejo (sin llaves foráneas: el archivo sobrevive a lo que se borre en vivo) y amplía su CHECK. **No es urgente:** espera «a producción». Al subir, va primero la migración y después la función, para que el latido nuevo no avise por un hueco que la migración ya cerró. Después hay que regenerar `database.types.ts` (`node scripts/gen-database-types.mjs`), porque cambian dos tablas de `cw`.

**Fin de línea.** Con `core.autocrlf=true`, un checkout nuevo en Windows sacaba las migraciones con CRLF, y `supabase db push` manda el archivo tal cual. Resultado en pruebas: `\r` en 214 de 214 funciones, en 18 comandos de cron y en 6 de los 10 textos legales sembrados. En producción hay `\r` en 12 funciones y 2 comandos de cron, por migraciones aplicadas desde una copia con CRLF.
- **Arreglo de raíz:** `.gitattributes` fija `supabase/migrations/*.sql text eol=lf`. El contenido del repositorio ya era LF; solo cambian las copias de trabajo.
- **`main` no tenía `.gitattributes` hasta el 2026-12-12.** Ese día, el arreglo urgente de las bandejas subió `20261211140000` desde un checkout de `main` con CRLF. No pasó nada: esa migración no tiene textos de varias líneas ni bloques `$$`, así que el `\r` quedó solo como espacio entre palabras del SQL. Desde entonces `main` tiene el mismo `.gitattributes`, porque un arreglo urgente con una función habría guardado `\r` en su cuerpo.
- **Una copia que ya tenía las migraciones con CRLF sigue igual hasta reescribirlas.** Sin cambios pendientes en esa carpeta:

  ```sh
  git ls-files -z supabase/migrations | xargs -0 rm -f && git checkout -- supabase/migrations
  ```

  Hasta hacerlo, `npm run check` falla y lo dice. Un `git checkout -- supabase/migrations` solo no basta: git no reescribe un archivo que da por igual.
- **Pruebas se rehízo** desde archivos LF (abajo).
- **Producción no se rehace.** Sus 12 funciones con `\r` funcionan igual; se limpian solas cuando una migración futura las reemplace desde un archivo LF.

**Rehecha desde LF y comparada otra vez (2026-12-11).** Con la convergencia ya en `staging`:
- `supabase db reset --remote` borró la base de pruebas (estaba vacía: sin usuarios, negocios ni filas de chat o citas) y aplicó las 284 migraciones desde archivos LF.
- Después: `\r` en 0 de 215 funciones, en 0 de 26 comandos de cron y en 0 textos legales; `ensure_rls` existe; Vault conserva su única entrada.
- Se volvieron a aplicar los datos de pruebas (§16, paso `datos`): `environment = staging`, cobranza en ensayo, emisor y cuenta bancaria ficticios, sin destinatarios de alertas ni de proveedores, y Partners apagado.

**Resultado de la segunda comparación: no queda deriva.** Solo quedan:
- las diferencias esperadas de arriba (lo que solo tiene la rama, la plataforma, los datos de pruebas y las siete funciones que solo difieren en comentarios);
- el bloque del espejo `cw.*` de la convergencia (`cw.scheduled_appointments.lead_payment_intent_id` con su CHECK, y las tres columnas de `cw.n8n_followups_sent`), que producción recibe con «a producción».

Los cron tienen los mismos horarios; los que no llaman por HTTP son idénticos, y los HTTP solo difieren en `cron_service_headers()`. Funciones de `bre` y `cw`, políticas, vistas y buckets, que antes solo diferían por `\r`, ahora son idénticos.

**Después de un `db reset --remote`, reiniciar el proyecto** (hallado el 2026-12-13). El programador de `pg_cron` es un proceso que arranca con Postgres y guarda la lista de jobs en memoria. Se entera de los cambios por la tabla `cron.job`, pero solo por la que existía cuando arrancó: `db reset` borra la extensión y crea otra tabla, y el programador sigue corriendo la lista vieja hasta que Postgres reinicia. En pruebas pasó así:
- el programador arrancó el 2026-12-11 a las 05:46 UTC, antes del `db reset` de esa tarde;
- `cron.job_run_details` registraba ids de job (119 a 145) que no existían en `cron.job` (1 a 35, `cron.jobid_seq` en 35). Cada función corría una sola vez por ciclo y respondía 200, porque la lista vieja tenía los mismos comandos;
- `provider-status-chatwoot`, creado después por el SQL de Vault (§16.5), **nunca corrió**: 0 corridas y `provider_status_sync_runs` vacía;
- y ningún cambio de cron en pruebas se habría aplicado: una migración de la Fase 5 que tocara un job habría pasado en pruebas sin probarse.

Se arregló reiniciando el proyecto con la Management API (`POST /v1/projects/{ref}/restart`, o Settings → General → Restart project). Para comprobarlo: el `backend_start` del proceso «pg_cron scheduler» en `pg_stat_activity` debe ser posterior al último `db reset`, y los `jobid` de las corridas nuevas deben existir en `cron.job`. Después del reinicio (23:57:52 UTC), las 13 primeras corridas usaron ids de `cron.job`, ninguna falló, y `provider-status-chatwoot` corrió por primera vez a las 00:01. Producción nunca se rehace, así que no le aplica.

**Guarda:** `tests/features/schemaConvergence.test.mjs`. Falla si:
- `.gitattributes` pierde la regla o una migración en disco tiene CRLF;
- una tabla de `public`, `cw` o `bre` que dejan las migraciones no tiene `enable row level security` en ninguna migración (directo o en un bucle con `%I`). Sin la convergencia, encuentra `public.n8n_lead_payments_sent`;
- a un espejo `cw.*` del archivo le falta una columna de su tabla de `public`, o su CHECK no acepta un valor que `public` sí acepta. Lee las tablas de `SOURCE_TABLES` de la función. Sin la convergencia, encuentra los huecos de arriba;
- la convergencia deja de saltarse en producción;
- el latido de un job vuelve a darse por bueno con que un solo elemento salga bien (`heartbeat… = ….some(`).

**Guarda:** `tests/features/migrationsReplayGuards.test.mjs`. Falla si una migración nueva:
- trae fija la URL de un proyecto;
- llama a `cron.alter_job` con un id que podría no existir;
- llama a `cron.unschedule` por nombre sin protección;
- revoca, concede o altera una función que ninguna migración anterior crea (salvo con `to_regprocedure`);
- queda vacía (solo `20260709171217` lo está, a propósito).

---

## 13. La app de pruebas

**Estado:** construido en la rama `feat/entorno-de-pruebas` (2026-12-09), Fase 1, punto 6. Todavía no se publica: falta el proyecto de Supabase de pruebas (Fase 3).

### 13.1 Las piezas

| Pieza | Producción | Pruebas |
|---|---|---|
| Worker | `simplia-leads-saas` (`wrangler.jsonc`) | `simplia-leads-saas-pruebas` (`wrangler.staging.jsonc`) |
| Dominio | `simplialeads.com`, `www` y el `.workers.dev` | Solo `pruebas.simplialeads.com`, sin `.workers.dev` ni direcciones de versión |
| Variables del navegador | `.env.production` | `.env.staging`, con `VITE_APP_ENV=staging` |
| Build | `npm run build` → `dist/` | `npm run build:staging` → `dist-staging/` |
| Publicar | `npm run deploy:prod` | `npm run deploy:staging` (ensayo: `npm run deploy:staging -- --dry-run`) |
| Buscadores | `robots.txt` con `Allow` | `robots.txt` con `Disallow: /` y `noindex` en el HTML |
| Logs del Worker | Cloudflare y Grafana | Solo Cloudflare |

Los dos `.env` se versionan: solo tienen valores públicos. La dirección de la app de pruebas tiene una sola fuente, `routes` de `wrangler.staging.jsonc`.

### 13.2 La regla del build (`scripts/lib/build-environment.mjs`)

Vite junta `.env`, `.env.local`, `.env.<modo>` y `.env.<modo>.local`, y gana el último. En la máquina de quien compila, `.env` tiene los valores de producción. **Comprobado en esta máquina:** sin `.env.staging`, un build de pruebas habría recibido el Supabase de producción y ningún `VITE_APP_ENV`, sin ningún error.

`vite.config.ts` aplica la regla antes de compilar:
- **modo `staging`:** exige `VITE_APP_ENV=staging`, una URL https que no sea la de producción y una llave que no sea la de producción. Si la llave es un JWT, además debe ser del mismo proyecto que la URL;
- **modo `production`:** exige el Supabase de `.env.production`, exactamente la llave de `.env.production` (una `sb_publishable_…` no dice de qué proyecto es, así que solo se puede comparar) y rechaza `VITE_APP_ENV=staging`;
- **los dos modos:** rechazan una llave secreta en `VITE_SUPABASE_ANON_KEY` (`sb_secret_…` o un JWT `service_role`): el bundle lo descarga cualquiera, y con ella se saltaría la RLS de todos los negocios. Se agregó el 2026-12-13, al pasar producción a la `sb_publishable_…`;
- **desarrollo:** sin reglas.

Los valores de producción se leen de `.env.production`: la regla no repite ninguna dirección.

**`.env.staging` declara todas las variables que lee la app**, aunque sea vacías, para que ninguna llegue desde `.env`. Una variable `VITE_*` nueva se agrega a los dos archivos, o falla `stagingApp.test.mjs`.

### 13.3 Publicar (`scripts/deploy-staging.mjs`)

1. Exige la rama `staging`, sin cambios sin confirmar, igual a `origin/staging` y conteniendo `origin/main` (política 1). Lo publicado es exactamente un commit que está en GitHub. El ensayo (`--dry-run`) avisa en vez de detenerse.
2. Usa la misma regla que los scripts (`branchProblems`, §14.1).
3. Verifica, salvo que la «Verificación» de GitHub ya haya aprobado exactamente ese código: el propio commit o, si es el merge de un PR, la punta del PR cuando el merge no agregó nada (`scripts/lib/ci-verified.mjs`, 2026-12-27). Si no puede probarlo, corre `npm run check:sin-build` (todo `npm run check` menos la compilación de producción, que aquí sobra). `-- --verificar` obliga a verificar. Detalle: [`CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md`](CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md) §3 bis.
4. Compila con `npm run build:staging`.
5. Revisa el build: noindex, «[PRUEBAS]», el `robots.txt`, y que el JavaScript lleve el Supabase de pruebas y no el de producción.
6. Escribe `/version.json` (commit, rama y hora) y publica con `--tag` y `--message` del commit.
7. Comprueba lo servido: `/version.json` con ese commit y el `robots.txt` de pruebas. Reintenta hasta 3 minutos (`waitForServed`): la primera publicación crea el dominio, y hasta que el DNS lo resuelve la consulta falla con `ENOTFOUND`. Si se agota, el error dice que el Worker sí se publicó. En Windows, una consulta fallida queda en la caché del sistema (`ipconfig /flushdns`).

`deploy:prod` hace la revisión inversa: un build con noindex, con «[PRUEBAS]», con el `robots.txt` de pruebas o sin el Supabase de producción no se publica. Y comprueba `https://simplialeads.com`. Antes pedía `leads.simpliaconsulting.com`, que solo redirige: pasaba siguiendo el 301.

### 13.4 Evidencia (2026-12-09)

- **El build de pruebas con el `.env.staging` de hoy, que todavía no tiene URL:** se frena con «Falta VITE_SUPABASE_URL del proyecto de pruebas» y no escribe nada.
- **Con un proyecto inventado** (en variables del proceso, sin publicar):
  - compila en `dist-staging/`;
  - el `robots.txt` lleva `Disallow: /` y reemplaza al de `public/`;
  - el HTML lleva noindex y «[PRUEBAS] SimpliaLeads»;
  - la revisión de pruebas no le encuentra problemas, y la de producción le encuentra 4;
  - `dist/` no se tocó.
- **El build de producción de `npm run check`:** la revisión de producción no le encuentra problemas.
- **`wrangler deploy --config wrangler.staging.jsonc --dry-run`:** lee los 165 archivos y no sube nada.

**Primera publicación (2026-12-12, commit `29864733`):**
- `wrangler` subió 163 archivos y creó el dominio propio `pruebas.simplialeads.com` (versión `7cb83e31`).
- La comprobación del paso 7 falló con `ENOTFOUND`: consultó el dominio segundos después de crearlo, y la caché DNS de Windows guardó la respuesta negativa. El DNS público (1.1.1.1) ya lo resolvía. Desde entonces el paso 7 reintenta.
- Comprobado por DNS sobre HTTPS:
  - `/` responde 200 con «[PRUEBAS] SimpliaLeads» y `noindex, nofollow`;
  - `robots.txt` tiene `Disallow: /`;
  - el JavaScript lleva el Supabase de pruebas, la llave `sb_publishable_` y Faro, y ninguna referencia a producción.
- **`tsc -p tsconfig.node.json`:** sin errores. `build-environment.d.mts` da los tipos a `vite.config.ts`.
- **Revisado y sin cambios:** lo único que el código del navegador trae fijo de producción son textos de ejemplo, la vista previa del enlace de baja de las plantillas de correo y servicios compartidos (videos, partners). Los enlaces de las guías hacia `simplialeads.com` se muestran como texto, no como enlaces (`GuideRichText.tsx`). Nada lleva a un usuario de pruebas a producción.

### 13.5 Pendiente y límites

- **Fase 3:**
  - llenar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en `.env.staging`;
  - publicar. La primera vez, wrangler crea el DNS y el certificado de `pruebas.simplialeads.com`, que pueden tardar unos minutos en servir.
- **ESLint:** `npm run lint` también recorre `dist-staging/` cuando existe. No da errores, pero tarda unos 20 s más. El hook `config-protection` no deja agregarlo a `ignores` en `eslint.config.js` desde la sesión: es un cambio de una línea que el dueño puede hacer a mano.

---

## 14. Scripts y n8n por entorno

**Construido el 2026-12-09 en la rama (Fase 1, puntos 7 y 8).** En producción no cambia nada de lo que hacen los scripts. Lo nuevo es que escribir exige decir dónde, y que los mismos scripts sirven para pruebas.

### 14.1 La regla de los scripts (`scripts/lib/environment.mjs`)

- **Un script que escribe exige `--env=pruebas` o `--env=produccion`.** Escribe en n8n, en Supabase o en un Chatwoot. Sin `--env` no hace nada y lo dice.
- **Escribir en producción exige además `--confirmar-produccion`.** Esa bandera junto a `--env=pruebas` es un error.
- **Escribir exige la rama del entorno** (política 1 de §4): `main` para producción y `staging` para pruebas, sin cambios sin confirmar y con el commit ya subido a GitHub. Pruebas además debe contener `origin/main`. Leer no mira la rama.
- **Un script que solo lee, sin `--env`, lee producción.** Lo avisa en la primera línea: «Entorno: producción … (por defecto, solo lectura; para pruebas: --env=pruebas)».
- **De dónde sale cada cosa:**

  | | Producción | Pruebas |
  |---|---|---|
  | Supabase | `.env.production` | `VITE_SUPABASE_URL` de `.env.staging`; vacío hasta la Fase 3, y entonces el script lo dice |
  | App | `https://simplialeads.com` | `wrangler.staging.jsonc` |
  | n8n | `n8n-padre` | `n8n-padre`, el mismo (`SHARED_N8N_BASE_URL`): lo que separa a pruebas son los ids de sus flujos, del mapa |
  | Llaves | Del proceso (`N8N_API_KEY`/`N8N_API_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`) o de `.env.qa` (`N8N_API_KEY`, `SUPABASE_SERVICE_ROLE`) | **Solo** de `.env.pruebas.local` (`N8N_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), nunca del proceso |

- **Las llaves de pruebas no salen de la terminal:** así, una llave de producción exportada en la terminal no puede terminar escribiendo en pruebas, ni al revés.
- **La `N8N_API_KEY` de pruebas es una segunda clave de API de `n8n-padre`**, distinta de la de producción (se rechaza si es igual). Las dos llegan al mismo n8n: lo que impide que un script de pruebas toque un flujo de producción es que solo usa los ids del mapa, y `productionLeftovers` se detiene ante cualquier id de producción.
- **Postgres directo existe solo en pruebas** (`databaseUrl()`, `SUPABASE_DB_URL` de `.env.pruebas.local`). Lo usa la copia de negocios (§15). Se rechaza una conexión de producción o de otro proyecto que el de `.env.staging`. **En producción, `databaseUrl()` siempre da error:** producción se lee por PostgREST y se cambia con una migración.
- **El token de la Management API (`managementToken()`, `SUPABASE_ACCESS_TOKEN`) y los secretos de las funciones (`stagingLocalValue()`) existen solo en pruebas** y salen solo de `.env.pruebas.local`. Los usa la preparación del proyecto (§16). En producción, los dos dan error.
- **`.env.pruebas.local` está en `.gitignore`. Lo llena el dueño** a partir de `.env.pruebas.example`, que se versiona vacío. El script se niega en tres casos:
  - una llave es igual a la de producción;
  - la llave de servicio es de producción;
  - la llave de servicio es de otro proyecto que el de `.env.staging`.

  Las dos últimas solo se pueden comprobar con una llave antigua (JWT), que trae el ref del proyecto. Desde la Fase 4, la de pruebas es la `sb_secret_…`, que no lo trae; para ella vale la primera.
- **Las direcciones de producción de los scripts son las mismas que las de las funciones** (`_shared/environment.ts`); la prueba las compara.
- **Ningún script nuevo trae fija una dirección de producción.** Los 137 que ya la traían están en `tests/features/scriptsEnvironment.baseline.json`, y esa lista solo se achica: al adoptar el entorno en uno, sale de la lista.
- **Los 39 scripts fechados** (cambios de una sola vez de octubre a diciembre) llevan en la primera línea «SOLO PRODUCCIÓN, NO REUTILIZAR».
  - La lista está congelada en la prueba.
  - Un script fechado nuevo no entra solo: los de la Fase 5 se corren también en pruebas, con `--env`.
- **`scripts/lib/organization-chatwoot.mjs` adopta la regla en la Fase 5.** Vive en la rama `feat/una-etiqueta-y-bandejas`, no en esta.

### 14.2 n8n por entorno (`scripts/n8n/environment-variant.mjs`)

**Los archivos de `n8n/workflows/` siguen teniendo la forma de producción.** La versión de pruebas no se guarda: se arma desde ellos cada vez.

**Un solo n8n para los dos entornos** (decisión del dueño, 2026-12-10). Los flujos de pruebas viven en `n8n-padre`, en la carpeta «Simplia Leads SaaS Pruebas» (`folder` del mapa, id `mhtxLF0OBOlYfn6T`, creada por la API el 2026-12-10), junto a la de producción, «Simplia Leads SaaS».

- **Por qué alcanza:** cada flujo de pruebas es otro flujo, con otro id, otro nombre, otras rutas de webhook y otras credenciales de base de datos. Una edición o un despliegue de pruebas nunca toca un flujo de producción, porque los scripts solo usan los ids del mapa.
- **Qué no aísla, y se acepta:**
  - comparten proceso, cola y memoria: un flujo de pruebas en bucle puede frenar a los clientes. Por eso solo se prende el Chatwoot que se prueba y se mide la memoria antes (§3);
  - comparten versión de n8n: una actualización no se puede probar antes en pruebas;
  - comparten Redis, Gmail y WhatsApp. La llave de Redis (el búfer de mensajes, nodos `Get_Messages`, `Save` y `Delete storage`) es `project_id::conversation_id`:
    - un cliente real nunca comparte llave con pruebas, porque su `project_id` es otro;
    - los 4 negocios que se mudan conservan su `project_id` en la copia (§15), así que en pruebas usan las mismas llaves que usaban en producción. No se pisan solo porque cada negocio está activo en un único entorno: por eso, en la Fase 3, sus webhooks de producción se retiran antes de probar (punto 6). Mientras sigan ahí, un mensaje entraría dos veces al mismo búfer.

- **Qué cambia:**
  - el nombre: el de producción más `nameSuffix` (« - Entorno Pruebas»), así que en la lista de n8n se ve de qué entorno es cada flujo. La inversa se lo quita, y un flujo de pruebas sin el sufijo cuenta como resto de producción;
  - **la ruta del nodo Webhook de citas y de reuniones**, con `webhookPaths` del mapa (§11.2). Los nodos Wait no cambian;
  - la URL de Supabase y la de la app. Se reemplaza cada una entera: un host nunca se toca dentro de otro más largo. El cambio llega a los nodos, al código de los nodos Code y a la versión activa. La de n8n no cambia, porque es el mismo;
  - las credenciales de la base (Postgres, Supabase y el secreto de cobros), por id. Las marcadas `shared` (Redis, Gmail y WhatsApp) quedan las de producción;
  - los ids de los flujos, entre ellos `settings.errorWorkflow`: los flujos de pruebas mandan sus errores a la copia de Soporte Técnico de pruebas, que sí avisa (§11.5);
  - además se quitan `pinData` y el historial de publicación de producción (`activeVersion.workflowPublishHistory`).
- **Qué no cambia:**
  - las imágenes de marca de los correos (`/brand/`), que son archivos públicos sin datos;
  - **las sticky notes, que se copian tal cual.** Nunca se editan (decisión del dueño), así que los flujos de pruebas tendrán en ellas el mismo texto que producción.
- **La inversa (`fromEnvironment`) es exacta**, salvo lo que se quita. Gracias a ella, un parche escrito contra la forma de producción se aplica igual en pruebas.
- **Aislamiento:** antes de escribir en pruebas, y en `verify:n8n`, `productionLeftovers` busca cualquier resto de producción. Cuenta como resto una dirección (salvo `/brand/` y el host de n8n, que es el mismo), un id de flujo, un id de credencial que no sea `shared`, una ruta de webhook de producción o un nombre sin el sufijo. Uno solo detiene todo.
- **El mapa `n8n/environments/pruebas.json` no guarda secretos.** Solo lleva:
  - `nameSuffix`, `folder` y `webhookPaths`;
  - los ids de los 4 flujos de pruebas;
  - los ids de las credenciales, y cuáles son compartidas;
  - el nombre con que el dueño crea cada credencial;
  - los nodos que se quitan (hoy ninguno).

  `null` significa que todavía no existe. Las credenciales propias de pruebas en `n8n-padre` (Fase 2, punto 11; creadas el 2026-12-12):

  | Tipo | Nombre en `n8n-padre` | Id en pruebas | Reemplaza a la de producción |
  |---|---|---|---|
  | Postgres (pooler del proyecto de pruebas) | «Simplia Leads SaaS Pruebas» | `dupc5LVjXsI5v1u6` | `0bbeSrwCut57D5Gb` |
  | Supabase API | «Simplia Leads SaaS Pruebas» | `k5CFVw2tStbEpwyU` | `RfnT0Jyory1JVv2b` |
  | Header Auth (secreto de cobros de pruebas) | «Lead Payments Worker Secret (pruebas)» | `UB0HLEG5l4OrmbBe` | `s7d9eNWL1e8IyO49` |

  Compartidas, sin crear nada: Redis (`IqPbGnXkW8ColeTy`), Gmail de los avisos (`cP4ocxbIzELoCphX`) y WhatsApp de los avisos (`fjbYosqmvz5gRehX`). Una compartida que ningún flujo usa es un error del mapa.
- **Lo que crean las funciones de pruebas en `n8n-padre`** (la credencial de Google de cada negocio) lleva el mismo sufijo (`n8nObjectName`, `_shared/environment.ts`), y la copia de negocios no trae el id de la credencial de producción (§15.2).

  Al crearlas, su id (el que muestra n8n en la dirección de la credencial) se anota en el mapa y se commitea.
- **Comandos:**
  - `node scripts/n8n/environment-variant.mjs --env=pruebas`: dice, sin red, qué falta para armar cada flujo.
  - `--env=pruebas --crear`: crea en `n8n-padre` los flujos de pruebas que falten, con su sufijo, desactivados y en orden (Soporte Técnico primero, porque los demás lo nombran en `errorWorkflow`). Anota cada id en el mapa apenas lo crea.
    - Se niega en producción.
    - Se niega si ya hay un flujo con el mismo nombre con sufijo (lee todas las páginas de la lista de n8n).
    - Después hay que commitear el mapa, comprobar que quedaron en la carpeta de pruebas y activar a mano citas y reuniones (Fase 3, punto 4).
  - `--env=pruebas --adoptar=citas:<id>,reuniones:<id>`: pone la variante sobre una copia hecha con «Duplicate» en la interfaz de n8n y la deja en lugar del flujo anotado en el mapa. Existe porque la API pública descarta `settings.binaryMode` al crear (`N8N_WORKFLOW.md` §0), y un `PUT` lo conserva: la copia de un flujo de producción ya trae `"separate"`, que `verify:n8n` exige en citas y reuniones por los audios.
    - Comprueba la copia: apagada, sin archivar, con el `binaryMode` del versionado y que no sea un flujo de producción.
    - Orden: apaga el anterior (n8n no activa dos flujos en la misma ruta), hace el `PUT` y comprueba nombre, `binaryMode` y nodos. Después prende la copia si el anterior estaba prendido, anota el id y borra el anterior.
    - Si algo falla antes de anotar, vuelve a prender el anterior: la ruta de pruebas nunca queda sin flujo.
    - Se niega en producción. Después hay que commitear el mapa.
    - **En un entorno nuevo:** `--crear`, y después, en la interfaz de n8n, duplicar citas y reuniones de producción, moverlas a la carpeta de pruebas y `--adoptar`. Campañas y soporte técnico también nacen sin `binaryMode`, pero no reciben audios y `verify:n8n` no lo exige en ellos.

### 14.3 Cada script de n8n

| Script | Producción | Pruebas (`--env=pruebas`) |
|---|---|---|
| `n8n_guarded_deploy.mjs` | Igual que antes. Escribir exige `--env=produccion --confirmar-produccion --apply` | Lo vivo pasa por la inversa, después el parche y después la variante, y se compara con la variante de lo versionado. Los respaldos llevan el prefijo `pruebas_` |
| `n8n_export_workflows.mjs` | Exporta y `--check`, como antes | **Solo `--check`.** Compara comportamiento (nodos, conexiones, `errorWorkflow`) con la variante y lista los restos de producción. Los archivos versionados solo se escriben desde producción |
| `verify-n8n.mjs` (`npm run verify:n8n -- --env=pruebas`) | Como antes | Primero el aislamiento («FALLA Aislamiento» si queda algo de producción); después, las mismas reglas sobre la inversa |
| `n8n_technical_support_workflow.mjs` | Como antes | Arma la copia de pruebas, que avisa con el nombre del flujo marcado (§11.5) |
| `n8n_followup_campaigns_workflow.mjs` | Como antes | Arma la variante del generador, compara con lo vivo y conserva notas e identidad (`scripts/n8n/generated-workflow.mjs`, como soporte técnico) |
| `n8n_set_wait_seconds.mjs` | Ver abajo | Ver abajo |

**`n8n_set_wait_seconds.mjs`:**
- El perfil se llama `--perfil-rapido` o `--perfil-normal`. Los nombres viejos (`--pruebas`, `--produccion`) siguen valiendo con un aviso: se confundían con el entorno.
- **Sin `--apply` es un ensayo.** Antes escribía salvo con `--dry-run`.
- Manda los ajustes vivos del flujo. Antes mandaba `settings: { executionOrder: "v1" }` y nada más.
- Después de escribir comprueba que no cambiaron `active`, `binaryMode` ni `errorWorkflow`, y los montos.

Ejemplo: `node scripts/n8n_set_wait_seconds.mjs --perfil-rapido --env=pruebas --apply`.

### 14.4 Guardas

- **`tests/features/scriptsEnvironment.test.mjs`** (23 pruebas). Cubre:
  - las banderas y las fuentes de las llaves;
  - los rechazos de pruebas;
  - la rama del entorno (§4);
  - Postgres directo solo en pruebas;
  - las direcciones iguales a las de `_shared/environment.ts`, y que el n8n de pruebas sea el de producción;
  - el ratchet de los 134;
  - las 39 marcas;
  - que los 9 scripts adoptados importen la regla y declaren si escriben;
  - que importar el arnés de QA no exija `--env` (§14.7);
  - los perfiles de `set_wait`;
  - el CRLF del export (§14.6).
- **`tests/features/n8nEnvironmentVariant.test.mjs`** (16 pruebas, sobre los 4 JSON reales). Comprueba que:
  - en producción, la variante deja todo igual;
  - en pruebas, no quedan restos de producción, y Redis compartido ni el host de n8n cuentan como resto;
  - cambian las rutas de los Webhook y no las de los Wait, y el mapa de rutas es el del código;
  - las sticky notes no cambian;
  - la copia de soporte conserva sus avisos y el nombre lleva el sufijo;
  - la ida y vuelta es exacta;
  - un parche da la misma forma en los dos entornos;
  - una doble transformación se rechaza;
  - el mapa es completo y no lleva nombres «Production»;
  - `--crear` respeta su orden y sus rechazos, pagina la lista de n8n y usa los nombres con sufijo.
  - `--adoptar`, contra un n8n de mentira que da 400 a un `PUT` con `binaryMode`, conserva el que ya tiene y no activa dos flujos en la misma ruta:
    - deja la copia activa con su `binaryMode` y la variante encima;
    - apaga el anterior antes del `PUT` y lo borra al final;
    - si el `PUT` falla, vuelve a prender el anterior y no anota nada;
    - rechaza un flujo de producción, una copia activa o sin `binaryMode`, y producción.

### 14.5 Evidencia (2026-12-09)

**En producción, solo lectura:**

| Comando | Resultado |
|---|---|
| `npm run verify:n8n` | OK en citas, reuniones y campañas |
| `n8n_export_workflows.mjs --check` | «igual» en los 4 |
| `n8n_set_wait_seconds.mjs --perfil-normal` | «sin cambios» en los dos |
| `n8n_technical_support_workflow.mjs` | Solo el cambio del punto 4 (§10.4), en producción desde el 2026-12-13 |
| `n8n_followup_campaigns_workflow.mjs` | 16 nodos |
| `n8n_guarded_deploy.mjs` con un parche identidad | «coincide con lo versionado» en los dos |

**En pruebas:** cada script se niega y dice qué falta:
- `.env.pruebas.local`;
- los ids de flujos y credenciales en el mapa;
- la URL de Supabase de la Fase 3.

**Escribir sin `--env`, o en producción sin confirmar,** se niega con salida 2 y sin traza.

### 14.6 Hallazgos

- **`export --check` daba DRIFT en citas y reuniones con flujos idénticos.**
  - **Causa:** con `core.autocrlf=true` (Windows), git deja esos archivos con CRLF al hacer checkout, y el script comparaba bytes.
  - El script anterior da el mismo DRIFT, así que no lo causó este cambio. Nodo por nodo, lo vivo es igual a lo versionado.
  - **Arreglo:** `sameAsVersioned` compara sin los `\r`. Lo vigila la prueba de §14.4.
  - Los demás lectores de `n8n/workflows/` usan `JSON.parse`, que ignora el fin de línea.
- **`n8n_set_wait_seconds.mjs` escribía por defecto:** el `--apply` de los comandos documentados no hacía nada, y solo `--dry-run` lo detenía. Ahora es al revés.
- **La variante creía que le faltaba el id de citas:** el propio id aparece en `activeVersion.workflowPublishHistory`, el historial de publicación del n8n de producción. Ese historial se quita: en otro n8n no significa nada.

### 14.7 La batería de QA por entorno (2026-12-13)

Los 4 negocios de prueba ya viven en pruebas, así que el arnés conversacional tenía que seguirlos. Antes solo sabía hablar con producción, por tres direcciones fijas:

| Script | Qué traía fijo |
|---|---|
| `scripts/qa/bot-conversation.mjs` | La URL de Supabase de producción, `SUPABASE_SERVICE_ROLE` leída del proceso y las rutas de webhook de producción en una constante |
| `scripts/qa/lib/ajustes.mjs` | La `sb_publishable_…` de producción, incrustada como respaldo |
| `scripts/qa/widget-multi-business-suite.mjs` | El ref de producción en la URL de la Management API, con `MGMT_TOKEN` del proceso |

Ahora los cuatro resuelven el entorno con `resolveScriptEnvironment({ writes: true })`, y **las rutas de webhook salen de la variante** (`n8n/environments/pruebas.json`), que ya es la fuente única: no hay una segunda copia que se pueda desfasar.

**El hub es perezoso a propósito.** `bot-conversation.mjs` exporta `environment()`, una función, no una constante de módulo. `run-bot-suite.mjs` lo importa al cargar, **antes** de leer `--plan`; con el entorno resuelto en la constante, `--plan` moría pidiendo `--env` aunque no escribe nada. Lo vigila la prueba «importar el arnés de QA no exige `--env`» (§14.4): con una versión ansiosa del hub, falla.

De dónde sale cada credencial:

| Credencial | Producción | Pruebas |
|---|---|---|
| Supabase (URL, `service_role`, llave pública) | `.env.qa` y `.env.production` | **Solo** `.env.pruebas.local` |
| Token de la Management API | `MGMT_TOKEN` del proceso | `managementToken()`, de `.env.pruebas.local` |
| Token de Chatwoot del negocio | Vault del entorno, por `get_organization_secret` | Igual, en el proyecto de pruebas |
| `openai_api_key_bot` | El dueño lo carga en la app del negocio | Igual, en `pruebas.simplialeads.com` |
| `openai_api_key_qa` | El dueño lo carga en `/admin` → Conexiones técnicas | Igual, en el `/admin` de pruebas. **Obligatoria** desde el 2026-12-14 (§14.8) |

Si el negocio no tiene token de Chatwoot en ese entorno, el script lo dice así —«ese negocio no vive en este entorno»— en vez de fallar más abajo con un 401 sin explicación.

**Evidencia (2026-12-13, pruebas):**

| Comando | Resultado |
|---|---|
| `widget-multi-business-suite.mjs --business=prodtest --plan` | «Total prodtest: 9 casos, 40 turnos», sin `--env` |
| `run-bot-suite.mjs --plan` | El plan completo, sin `--env` |
| `run-bot-suite.mjs` sin `--env` (corrida real) | Se niega: «Este paso escribe: indica `--env=pruebas` o `--env=produccion`» |
| `widget-multi-business-suite.mjs --business=prodtest --env=pruebas --solo-preflight --bandeja-temporal --limpiar` | «Entorno: pruebas · Supabase `fhbprhcqynsqfafceuxk` · app `pruebas.simplialeads.com`» → bandeja temporal 3 creada sin agentes → «Preflight OK: contacto 140 con `simplia_prueba=silenciosa`, sin mensajes enviados» → «Limpieza: 1 contactos, bandeja 3» |

Esa última línea es la cadena completa en pruebas sin gastar un centavo: Management API → Supabase de pruebas → Chatwoot `test3` → bandeja temporal → marca silenciosa → limpieza.

### 14.8 La clave de QA paga toda corrida (2026-12-14)

**Qué pasó.** La primera corrida conversacional en pruebas (Prodeseg Test, 7 escenarios, 30 turnos, el 2026-12-14) salió bien —cada conversación terminó con **una sola etiqueta**, que era lo que la Fase 5 debía demostrar— pero **la pagó la clave del negocio, no la de QA**. La clave de QA del 2026-12-13 estaba atada a la marca `simplia_prueba = silenciosa`, y el arnés solo la ponía en las suites de negocios reales (`silentTest`), porque esa marca existía para callar los avisos. En un negocio de prueba no marcaba nada, así que `Resolve Business` caía en `openai_api_key_bot`. Se vio en los datos: 7 conversaciones, 0 marcadas, y el atributo ausente en el payload de `bot_event_deliveries`.

**La regla del dueño:** «tanto los negocios de prueba como los de producción, las cosas que sean de QA deben cobrar el API key que está seteado en el campo de QA. Y si todavía no hay ningún valor en ese campo, debe de pedir obligatoriamente».

**Cómo quedó.** Las dos cosas que la marca hacía juntas se separaron:

| Marca del contacto | Quién paga | Avisos al negocio | Dónde se usa |
|---|---|---|---|
| `silenciosa` | clave de QA | ninguno | suites `silentTest` (Prodeseg, Test 3, Metrovalores) |
| `qa` | clave de QA | **salen normales** | negocios de prueba |
| sin marca | clave del negocio | normales | clientes de verdad |

- **El arnés marca siempre.** `MARK_VALUE = suite.silentTest ? SILENT_VALUE : QA_VALUE`, y comprueba por la API de administración que la marca quedó antes de mandar el primer mensaje.
- **Y exige la clave:** la lee del vault con `get_organization_secret(org,'openai_api_key_qa')` antes de crear nada y aborta con el motivo si falta, también en `--solo-preflight`. El flujo conserva el respaldo que cae en la clave del negocio, así que el freno tiene que estar en el arnés.
- **También paga el visitante simulado**, que es la única parte que el arnés le pide a OpenAI directamente: `QA_OPENAI_KEY` en el entorno quedó como anulación opcional. Eso desbloquea los dos escenarios con `persona` (S01 y S09), que antes no corrían por falta de esa variable.
- **Se comprueba que la marca viajó por el webhook.** Tras el primer turno el arnés mira `bot_event_deliveries`: de ahí es de donde `Resolve Business` decide la clave, y si no llegó corta la corrida. La comprobación contra `cw.conversations_current_v2` se queda solo para las suites silenciosas, porque esa copia es la que leen el despachador y el registro de incidentes.
- **En n8n** hace falta el segundo parche, después del primero: `scripts/n8n_qa_openai_key_toda_qa_2026-12-14.mjs` (`QA_OPENAI_KEY_TODA_QA_2026_12_14`). La condición pasó de `= 'silenciosa'` a `nullif(trim(...),'') is not null`, y el tercer parámetro a una lista cerrada de dos valores comprobada con `Array.includes` —no con una búsqueda por clave en un objeto, que para `constructor` devolvería una función—.
- **Y un tercero, que el guardián obligó a escribir el mismo día** (`scripts/n8n_qa_openai_key_marca_contacto_2026-12-14.mjs`, `QA_OPENAI_KEY_MARCA_CONTACTO_2026_12_14`). La corrida de comprobación se detuvo en el turno 1 con «MARCA NO LLEGÓ AL WEBHOOK (null)»: los parches leían la marca de `conversation.messages[0].sender.custom_attributes`, que **en el primer webhook de una conversación nueva viene null**. Es decir, el primer turno de **cada** conversación lo pagaba el negocio, también con la marca `silenciosa` en un cliente real; solo funcionaba del segundo mensaje en adelante. La ruta buena es el contacto de la conversación, `conversation.meta.sender`, lleno desde el primer webhook; `body.sender` y la ruta vieja quedan de respaldo. El guardián del arnés mira las tres, en ese orden, y en la **primera** entrega de la conversación.
- Guardas: `tests/features/qaOpenAiKey.test.mjs` (incluida la regresión: falla si el arnés vuelve a marcar solo las suites silenciosas) y `tests/features/silentTestConversation.test.mjs` (la marca `qa` **no** silencia).

**Lo que la corrida sí dejó probado**, con el perfil rápido de espera aplicado y restaurado:

| Escenario | Etiqueta final |
|---|---|
| S02 Pregunta concreta primero | `interesado` |
| S03 Pide una persona | `tiene_dudas` |
| S04, S05, S06, S08 | `solicita_informacion` |
| S10 | `tiene_dudas` |

Ninguna con dos etiquetas, ninguna bandera de fallo, 0 citas. Los dos escenarios que piden una persona derivaron de verdad: 2 correos `sent` y 2 asesores asignados, que en un negocio de prueba es lo correcto, y en pruebas el guardián de correo solo los deja salir a `EMAIL_ALLOWED_RECIPIENTS` y con «[PRUEBAS]» en el asunto.

**La regla de costo no cambia en pruebas** (§4, política 8): una corrida real sigue exigiendo la plantilla de aprobación y el «aprobado» del dueño para esa corrida, con su clave y su presupuesto.

### 14.9 El flujo completo, hasta «Leads por atender» (2026-12-22)

Las suites anteriores terminan donde termina el chat, y por eso nada probaba lo que el dueño quiere ver: **que el lead llegue a la bandeja de un asesor y que el SQL se cobre cuando toca, y solo cuando toca**. La suite `flujoProdtest` lo recorre entero; el detalle vive en [`BATERIA_CONVERSACIONAL.md`](../qa/BATERIA_CONVERSACIONAL.md) §«La suite del flujo completo».

Lo comprobado el 2026-12-22, **sin gastar un centavo**, antes de pedir la aprobación:

| Comprobación | Resultado |
|---|---|
| Migraciones del repo aplicadas en pruebas | Todas, hasta `20261222130000`: `migration list` no deja ninguna local sin su remota |
| Funciones | Las 39 desplegadas; las últimas, `onboarding-bre-api` y `payments-onboarding-api`, ese mismo día |
| App de `pruebas.simplialeads.com` | **Byte a byte igual al build de `staging`** (`index-BvvPl7Ay.js` y el fragmento de Facturación, que ya trae «Objetar este SQL») |
| n8n de pruebas | `citas` y `reuniones` **iguales** a lo versionado y activos; `campanas` y `soporte-tecnico` con DRIFT |
| Clave de QA de Prodeseg Test | `openai_api_key_qa` cargada: la corrida no se le cobraría al negocio |
| Asesores | 2 `operator` activos, más el propietario |
| Corte del SQL v3 | `2026-12-22 23:05:54 UTC`, con **`qualification_sql_events` en 0 filas** |

Esa última fila es la razón de la suite: la regla está viva y **nunca ha producido un SQL**.

**Fuera de horario la corrida no sirve y se paga igual.** Se descubrió al preparar esto: a las 22:40 de Guayaquil el asistente habría contestado el aviso de horario sin entrar al árbol. Desde ahora el arnés **se niega a arrancar** fuera de horario en una suite `silentTest` o `inboxEvidence`, y dice la hora local del negocio. El huso sale de `bre.agenda_configs`, no de `bre.service_hours`.

**El arnés exige un commit.** `resolveScriptEnvironment` rechaza un árbol con cambios sin confirmar («lo publicado debe ser exactamente un commit»), también en `--solo-preflight`: hay que confirmar los cambios de la propia suite antes de poder probarla.

**El preflight del 2026-12-22 pasó completo:** bandeja temporal 8 creada sin agentes → «clave de QA cargada y contacto 162 con `simplia_prueba=qa`, sin mensajes enviados» → limpieza de los dos. La marca es `qa`, no `silenciosa`: paga la clave de QA y **los avisos al negocio salen normales**, que es justo lo que los escenarios comprueban.

#### Por qué `campanas` seguirá marcando DRIFT en pruebas

Se regeneró el flujo de pruebas ese día (`BfQRVzHHHIgcBdvi`, 16 nodos, **sigue apagado**; el generador nunca toca `active`) y `export --check --env=pruebas` **siguió** marcando DRIFT. La causa no es una edición a mano: **el generador va por delante del archivo versionado**. El diff, hecho sin tocar la red:

| Nodo | Generador | `n8n/workflows/campanas.json` |
|---|---|---|
| `Lead Still Eligible?` | 791 caracteres de parámetros | 545 |
| `Every 5 Minutes` | 63 | 43 |
| Los otros 14 | solo cambia el orden de las claves | — |

El generador cambió en `fb2a654b` (el encendido del seguimiento desde el Historial, 2026-12-21) y el JSON versionado se quedó en `4a0aa1fd`. Como el versionado tiene forma de producción y **solo se refresca exportando desde producción**, el DRIFT de `campanas` en pruebas es el estado correcto hasta que producción se regenere, con «a producción». **No se arregla a mano**: el generador escribe un respaldo, nunca el archivo versionado.

### 14.10 Cuando un entorno se queda más de un parche atrás (2026-12-22)

`n8n_guarded_deploy.mjs` acepta **un solo parche por corrida** y, antes de escribir, exige que **lo vivo + ese parche
dé exactamente lo versionado**. Es lo que lo hace seguro, y también lo que lo bloquea cuando a un entorno le faltan
dos parches: aplicar el primero no llega a lo versionado, así que el guardián aborta — con razón.

**La salida no es saltarse el guardián.** Es un `.mjs` temporal que importe los `patchWorkflow` que faltan y los
encadene en el orden en que se escribieron, y pasarle **ese** al guardián. **`scripts/publicar.mjs` lo hace solo**
(2026-12-27, §4 política 12): busca el commit más nuevo cuyo `citas.json` y `reuniones.json` son iguales a lo vivo,
toma los parches agregados después (`patchWorkflow` exportado, en el orden en que entraron), comprueba en memoria que
la cadena dé lo versionado y recién entonces escribe el archivo temporal y llama al guardián. Para producción, el
2026-12-27 encontró 7 parches desde `ef611c03` y la cadena dio lo versionado en los dos flujos. A mano, el archivo
es así:

```js
import { patchWorkflow as primero } from "./n8n_<el_mas_viejo>.mjs";
import { patchWorkflow as segundo } from "./n8n_<el_mas_nuevo>.mjs";
export const patchWorkflow = (workflow) => segundo(primero(workflow));
```

Así se conservan las tres garantías: no toca sticky notes, guarda respaldo y comprueba que lo aplicado quedó igual a lo
versionado. El archivo temporal se borra después; no se versiona.

Pasó el 2026-12-22: pruebas estaba dos parches atrás (`n8n_sede_y_horario_2026-12-21` y
`n8n_address_form_2026-12-21`). Después de aplicarlos encadenados, `export --check` dio «igual» en citas y reuniones.

**Y una regla de `verify:n8n` puede quedar obsoleta por un parche legítimo.** La de §79 exigía
`'declined_interest', 'postponed', 'no_booking_to_manage']` con el corchete pegado, y el parche de sede sumó
`'location_info'` al final de `directActions`. Lo que la regla cuida es que esas tres acciones estén, no que cierren el
arreglo: se le quitó el ancla. Antes de «arreglar» un flujo porque `verify:n8n` falla, **comprueba la regla contra el
JSON versionado**: si también falla ahí, lo obsoleto es la regla, no el flujo.

---

## 15. Copia de negocios (`scripts/pruebas/clonar-negocios.mjs`)

**Construido el 2026-12-09 en la rama (Fase 1, punto 9). Se usa en la Fase 3, punto 5.** Copia a pruebas los 4 negocios que se mudan (Prodeseg Test, Test 100, Test 4 y testpayhone) con su historial. No copia secretos ni nada que pueda salir hacia gente real.

### 15.1 Cómo funciona

- **Producción solo se lee, y solo con GET:** PostgREST con la llave de servicio (los esquemas `cw` y `bre` con `Accept-Profile`), la Admin API de Auth y Storage. El lector (`createProductionReader`) no sabe mandar otro método, y la prueba lo comprueba con un `fetch` falso.
- **Pruebas se escribe por Postgres**, con `SUPABASE_DB_URL` de `.env.pruebas.local`.
  - **Ningún script se conecta por Postgres a producción:** `databaseUrl()` de `scripts/lib/environment.mjs` lanza un error en producción.
  - En pruebas rechaza una conexión de producción o de otro proyecto que el de `.env.staging`. El proyecto se lee del host directo (`db.<ref>.supabase.co`) o del usuario del pooler (`postgres.<ref>`).
- **Todo en una sola transacción, con `session_replication_role = replica`:**
  - no corren los disparadores: ni `handle_new_user`, ni la auditoría, ni los que ponen `updated_at`;
  - no se comprueban las llaves foráneas;
  - si algo falla, no queda nada escrito.
- **La integridad la pone la herramienta antes de escribir** (`enforceIntegrity`), porque la base no la comprueba en ese modo:
  - una referencia opcional a algo que no se copia queda en `null`;
  - una obligatoria hace que la fila no se copie, y lo que colgaba de ella tampoco;
  - todo sale en el informe.
- **Cómo se escribe:**
  - las filas viajan como un solo `jsonb` y `jsonb_populate_recordset` les da los tipos de la tabla (vectores del catálogo, arreglos, enums);
  - una identidad «always» se escribe con `overriding system value`;
  - las columnas generadas no se escriben, y las que se omiten toman su valor por defecto.
- **Secuencias:** cada secuencia queda detrás del id más alto copiado. Eso incluye la que comparten `public.n8n_chat_histories` y `cw.n8n_chat_histories`, porque una tabla clonada con `LIKE … INCLUDING DEFAULTS` usa la secuencia de la original sin ser su dueña.
- **Planes y descuentos:** cada entorno genera sus propios ids al aplicar las migraciones, así que las referencias se traducen por `code` (`GLOBAL_REMAPS`). Si un plan no tiene equivalente en pruebas, el informe lo dice y se aplica la regla de integridad.

### 15.2 Qué se copia y qué no

**Cada tabla de un negocio tiene que estar decidida en `TABLE_PLAN`** (`scripts/pruebas/clone-plan.mjs`): se copia, o se omite con su motivo.
- Cuenta como tabla de un negocio toda la de `public`, `cw` o `bre` que tenga `organization_id` o `project_id`, o que cuelgue de una tabla que se copia.
- **Foto del 2026-12-09:** 213 tablas. Se copian 126 y se omiten 36. Las otras 51 son globales (planes, países, configuración) y no se tocan.
- **Una tabla nueva sin decidir detiene la herramienta,** que compara el plan con el catálogo vivo de pruebas antes de leer nada. La lista no sale de `purge_organization_data` sino del catálogo, para que una tabla nueva no pueda quedar fuera sin que se note.

**Se copia:**
- la configuración, el equipo y sus grupos;
- el asistente: proyecto, versiones del prompt, preguntas filtro, catálogo con sus vectores, sedes y agenda;
- las conversaciones: contactos, mensajes, etiquetas y sus eventos;
- la memoria del asistente;
- la calificación, las asignaciones y las citas;
- la facturación: suscripción, períodos, comprobantes y SQLs;
- los cobros de leads, las campañas, el soporte y la actividad;
- los archivos de Storage de 10 columnas (`STORAGE_REFS`): documentos del catálogo y del scraping, imágenes de correo, comprobantes de pago, archivos de leads, documentos de venta, adjuntos de soporte, y el PDF y el XML de las facturas.

**No se copia:**

| Qué | Por qué |
|---|---|
| Secretos (`organization_integration_secrets`), tokens de Meta pendientes y el estado de la clave de OpenAI | El dueño los carga en pruebas |
| Invitaciones y tokens de checkout | Un token de producción no debe aceptarse en pruebas |
| Colas: entregas al asistente, correos de derivación, avisos al equipo, avisos de cobro y eventos de Meta CAPI | Se enviarían desde pruebas |
| Audiencias de campañas (`campaign_recipients`, `campaign_imports`) | Pueden ser personas reales |
| Cobranza: intentos, casos, bloqueos y mensajes | En pruebas corre en ensayo y empieza de cero |
| Registros de producción: errores de n8n, webhooks crudos, sincronizaciones, archivado, webhooks de PayPhone, prueba gratuita, aceptaciones legales y auditoría del equipo | Son evidencia de producción, y los errores viejos pueden guardar credenciales |
| Partners y el marketing interno de Simplia | Partners está apagado en pruebas; el marketing es de Simplia, no del negocio |
| Registro de importaciones de Excel (`cw.import_batches`, `cw.import_batch_errors`) | La migración `20260504190000` solo se las concedió a `authenticated`, así que `service_role` (con la que se lee producción) recibe 403. Tienen 0 filas en producción (2026-12-11) |

**Se copia cambiado:**

| Tabla | Cambio | Por qué |
|---|---|---|
| `organization_chatwoot_accounts` | Sin `webhook_route_token` y con `webhook_routed_at` vacío | Pruebas genera su propio token y, al conectar, crea el webhook hacia pruebas |
| `campaigns` | Las programadas o en envío quedan en pausa | Nada sale solo |
| `organization_campaign_settings` | Seguimiento automático apagado | Nada sale solo |
| `cw.automated_reports` | Apagados | No salen correos programados |
| `cw.meta_ads_configs` y `cw.meta_capi_configs` | Sin token y apagados | Meta se reconecta en pruebas, y CAPI solo con código de prueba |
| `checkout_intents` | Los del negocio y, además, los que apuntan las filas copiadas (`payment_intents`, `payment_proofs`, `payment_reviews`, `tax_documents` y `organization_subscriptions.source_checkout_intent_id`), aunque no tengan negocio (`referencedBy` en el plan, `referencedIds`) | Un checkout hecho antes de crear el negocio tiene `organization_id` vacío. Sin él, el pago quedaba sin origen y violaba `payment_intents_single_origin_check`. Toda tabla copiada que apunte a `checkout_intents` tiene que estar en esa lista: la prueba la compara con la foto del catálogo |
| `cw.inboxes_v2` | `raw_payload` sin los secretos de Chatwoot (`redactChatwootSecrets`, el mismo helper de `chatwoot-sync`) | Producción los guardó hasta la migración `20261211140000` ([`INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md`](INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md)) |
| `integration_project_ids` | La fila `n8n` pasa a la ruta de webhook de pruebas (`external_project_id` y `metadata.webhookUrl`). La fila `google_calendar_oauth` no se copia. Una ruta que no está en el mapa detiene la copia | n8n es el mismo en los dos entornos (§14.2). Esa fila de Google guarda el id de la credencial de producción en `n8n-padre`: al guardar Google en pruebas, `organization-integrations-api` la habría sobrescrito con los datos de pruebas. Sin la fila, pruebas crea la suya, con sufijo, al reconectar. Con la ruta de producción, `cleanup-expired-trials` de pruebas borraría el webhook de producción. La fila de Microsoft guarda el id de la app de Azure, no algo de n8n, y viaja igual. Foto del 2026-12-10: Prodeseg Test tiene una fila de Google; las 4 filas `n8n` usan rutas del mapa |

### 15.3 Usuarios

- **Quiénes se crean en `auth.users`, con el mismo id y correo:**
  - los miembros de los 4 negocios;
  - todo `platform_admin` (Simplia);
  - quien nombre una columna obligatoria, por ejemplo el creador de un proyecto.
- **Sin contraseña y sin MFA.**
- **Se escriben directo en `auth.users` y `auth.identities`,** no por la Admin API, por dos razones: `handle_new_user` lanza un error ante un registro que no trae negocio, y la Admin API exige una contraseña.
- **Cómo se entra:** con «¿Olvidaste tu contraseña?» en `pruebas.simplialeads.com`. Simplia vuelve a registrar el MFA.
  - **El correo de recuperación pasa por la guarda de pruebas** (§11.3): los correos de los usuarios copiados tienen que estar en `EMAIL_ALLOWED_RECIPIENTS`, o no les llega.
- **Un usuario que ya está en pruebas no se toca.** Si su correo lo tiene otra cuenta con otro id, la copia se detiene.

### 15.4 Cómo se corre

1. **Pruebas tiene que tener todas las migraciones** (Fase 3, punto 2). Si producción tiene una columna que pruebas no, la herramienta lo dice y no sigue.
2. **En `.env.pruebas.local`:**
   - `SUPABASE_SERVICE_ROLE_KEY`;
   - `SUPABASE_DB_URL` (Supabase de pruebas → Connect → Session pooler);
   - opcional, `SUPABASE_DB_CA_FILE`, el certificado de Supabase. Sin él, la conexión va cifrada pero no verifica el certificado, y la herramienta lo avisa.

   Producción se lee con su llave de siempre, del proceso o de `.env.qa`.
3. **Ensayo:** `node scripts/pruebas/clonar-negocios.mjs --env=pruebas`. Lee todo y **prueba la escritura completa en pruebas, dentro de una transacción que deshace** (`writeClone` con `dryRun`). Así ve lo que solo Postgres comprueba al escribir (`CHECK`, únicos, `NOT NULL`) y que `enforceIntegrity` no conoce. Las secuencias no se mueven, porque `setval` no se deshace, pero su consulta corre igual y calcula a qué valor quedarían. Comprueba también que existan en pruebas los buckets de los archivos, que suben recién con `--apply`. Si algo falla, termina con error y no queda nada. Informa:
   - filas por tabla;
   - ids traducidos;
   - referencias a lo que no se copia (cuántas quedan en `null` y cuántas filas no se copian);
   - usuarios, con el correo enmascarado;
   - archivos por bucket;
   - lo que tiene forma de credencial: tabla, columna, tipo y cuántas filas, **nunca el valor**.
4. **Copia:** `--apply`, desde la rama `staging` limpia y subida (§4).
   - Si el ensayo marcó algo con forma de credencial, se revisa en producción. Si no lo es, se agrega `--copiar-aunque-haya-credenciales`.
   - `--negocios=<id>,<id>` copia solo algunos de los 4.
   - Un negocio que ya está en pruebas se rechaza. Para copiarlo otra vez, se borra antes desde `/admin` de pruebas. `--solo-archivos` vuelve a subir solo sus archivos.
5. **Al terminar**, imprime para cada negocio los nombres de sus secretos de producción, nunca los valores.
   - El dueño los carga en pruebas: el token de Chatwoot desde `/admin`, y las dos claves de OpenAI propias de cada negocio en los mismos sitios que en producción (punto 4 de la Fase 2).
   - Al conectar Chatwoot, `chatwoot-sync` crea el webhook hacia pruebas.

**Salida:**
- 0: todo bien.
- 1: algo que revisar: el plan, un negocio ya copiado, columnas que pruebas no tiene, credenciales, un usuario que falta o un archivo que falló.
- 2: error.

### 15.5 Guardas

- **`tests/features/cloneOrganizationsPlan.test.mjs`** (25 pruebas). Cubre:
  - la lista de negocios y el destino;
  - toda tabla decidida, contra la foto `tests/features/cloneCatalog.2026-12-29.json`;
  - **y al revés: ninguna entrada del plan sin tabla en la foto.** Una tabla que todavía no llegó a producción se agrega **a mano** a la foto, en orden alfabético, con una línea en `_comentario` que diga de qué migración viene (hoy no hay ninguna: la foto del 2026-12-29 se sacó con producción igual a pruebas). La copia real no depende de la foto: compara contra el catálogo vivo de pruebas;
  - las tablas que nunca se copian;
  - las transformaciones, Storage y el orden de lectura;
  - `integration_project_ids`: sin la credencial de Google de producción, con la ruta de n8n de pruebas, y una ruta desconocida detiene la copia (falla con el plan anterior);
  - la integridad: `null`, omitir, la cascada, la llave compuesta, y un id que llega como número o como texto;
  - los usuarios que una columna obligatoria exige y la traducción de planes;
  - que las credenciales se informen sin su valor;
  - que el lector haga solo GET.
- **La escritura se prueba de verdad en PGlite** (Postgres en WebAssembly). La prueba comprueba que:
  - los disparadores que lanzan un error no corren;
  - entran la identidad «always», la columna generada y `auth.users` sin `handle_new_user`;
  - el token toma un valor nuevo;
  - la secuencia compartida queda al día;
  - una copia repetida falla sin dejar nada.
- **`tests/features/scriptsEnvironment.test.mjs`** comprueba que Postgres directo exista solo en pruebas y solo con una conexión de su propio proyecto.
- **La foto de producción es del 2026-12-29**, después de la publicación de ese día. Producción no tiene Postgres directo para scripts, así que se saca así, y solo cuando los dos esquemas coinciden (justo después de una publicación): las firmas con `CATALOG_SQL` de `scripts/pruebas/clone-db.mjs` sobre pruebas, pasadas por `signaturesFromCatalog`, y la lista de tablas comprobada contra producción por PostgREST (solo GET, la raíz OpenAPI de `public`, `cw` y `bre`). Ese día las 229 tablas estaban en los dos; salió `bre.location_references` (la borró `20261222130000`) y entraron 14, decididas en `TABLE_PLAN`: se copian `lead_ad_attributions` y `qualified_sql_objections`; se omiten las de gestión y registro de clientes reales (`lead_history_entries`, `lead_approval_requests`, `followup_enrollments`, `lead_attend_reminders`, `channel_off_notices`, `website_whatsapp_invites`), las de estado que pruebas rehace (`lead_attend_reminder_checks`, `lead_inbox_reads`), la de tokens (`organization_member_email_changes`) y `staging_team_email_recipients`; `chatwoot_test_instances` y `user_identity_history` no tienen negocio y no se deciden. Mientras tanto, la herramienta compara contra el catálogo vivo de pruebas, así que una tabla nueva también la detiene.

### 15.6 Por qué así

- **No `pg_dump`:** no filtra por negocio ni sabe omitir secretos, colas y audiencias.
- **No PostgREST para escribir en pruebas:**
  - correrían los disparadores (`handle_new_user` lanza un error);
  - no se puede escribir una identidad «always»;
  - habría que ordenar 126 tablas por sus llaves foráneas, y algunas se apuntan a sí mismas (una pregunta filtro apunta a la siguiente), lo que obligaría a ordenar fila por fila.
- **Postgres solo en pruebas:** producción se cambia con migraciones, y una cadena de conexión a producción en un script es un riesgo que no aporta nada.

---

## 16. Preparación del proyecto (`scripts/pruebas/preparar-proyecto.mjs`)

**Estado:** construido en la rama `feat/entorno-de-pruebas` (2026-12-10), Fase 1, punto 10. Se usa en la Fase 3, punto 3, cuando el proyecto de pruebas exista y tenga las migraciones. Sin proyecto, la herramienta lo dice y sale sin leer nada.

### 16.1 Qué hace

Seis pasos, siempre en este orden: **secretos → funciones → auth → api → datos → vault**.

1. **Secretos de las funciones.** Cada variable que lee el código de `supabase/functions/` está clasificada en `FUNCTION_SECRET_PLAN` (`scripts/pruebas/project-setup-plan.mjs`). Hoy son 51:

   | De dónde sale en pruebas | Cuáles |
   |---|---|
   | **Derivada** del entorno | `APP_ENV=staging`, `APP_BASE_URL`, `N8N_BASE_URL`, `BILLING_REPLY_DOMAIN` (el host de la app de pruebas), `CHATWOOT_BASE_URL` y `VITE_CHATWOOT_BASE_URL` (de `.env.staging`) |
   | **`.env.pruebas.local`**, obligatoria | `N8N_API_KEY`, `OPENAI_API_KEY`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `TURNSTILE_SECRET_KEY`, `EMAIL_ALLOWED_RECIPIENTS` |
   | **`.env.pruebas.local`**, opcional | `SMTP_HOST`, `SMTP_PORT`, `META_TEST_EVENT_CODE`, `PAYPHONE_TOKEN`, `PAYPHONE_STORE_ID`, `PAYPHONE_PROXY_URL`, `PAYPHONE_PROXY_SECRET`, `LEAD_PAYMENTS_WORKER_SECRET` |
   | **Generada** (32 bytes), una sola vez | `BILLING_REPLY_TOKEN_SECRET`, `BRE_WORKER_SECRET`, `CAMPAIGN_UNSUBSCRIBE_SECRET`, `GOOGLE_OAUTH_STATE_SECRET`, `OAUTH_STATE_SECRET`, `LEAD_FILE_LINK_SECRET`, `MARKETING_UNSUBSCRIBE_SECRET`, `TRIAL_IDENTITY_PEPPER`. `AUTH_EMAIL_HOOK_SECRET` la pone el paso auth |
   | **La plataforma** | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEYS` |
   | **El valor del código** | `EMAIL_ASSET_BASE_URL`, los modelos `BRE_*_MODEL` y `OPENAI_REPORT_*`, las versiones de Graph de Meta y WhatsApp, `EMAIL_FROM_<ROL>` |
   | **Apagada** | `HEALTHCHECKS_PING_URL`, `GCP_*` (el worker de scraping no corre en pruebas), `LEAD_FILE_*` (archivos de leads deshabilitados) |

   - Lo derivado y lo local se escriben en cada corrida. Lo generado **solo si falta**: reescribirlo invalidaría enlaces de baja, estados de OAuth y la memoria antiabuso.
   - Nada derivado puede apuntar a producción (se compara con `productionAddressPattern`), y nunca se fija un `SUPABASE_*`. La única excepción es `N8N_BASE_URL` = `n8n-padre`, con el host exacto: el n8n es uno solo (§1), y `_shared/environment.ts` acepta lo mismo (`SHARED_N8N_HOST`). Ese host en otra variable, o uno parecido, se rechaza.
   - El informe dice qué define producción y pruebas no (lo apagado y lo que vale el código), **solo por nombre**.
2. **Funciones.** Despliega cada carpeta de `supabase/functions/` con `index.ts`, con el `verify_jwt` que tiene **viva en producción** (GET a la Management API, nunca de memoria).
   - Una función que producción aún no tiene toma el de pruebas, si ya está ahí. Si no está en ninguno, se decide a mano con `--verificar-jwt=<slug>` o `--sin-verificar-jwt=<slug>`; sin eso, no se escribe nada.
   - Son dos llamadas al CLI, una por valor de `verify_jwt`, con `--remote=<ref de pruebas> --use-api --jobs=4 --yes`. Al terminar, lee la lista viva de pruebas y compara función por función.
   - El informe nombra las funciones que viven en producción y ya no están en el repo, comparando con **todas** las del repo, aunque `--funciones=` despliegue solo algunas (`repoSlugs`).
3. **Auth.**
   - **De producción se copian solo 28 ajustes sin secreto** (`AUTH_COPIED_KEYS`): registro, contraseña, MFA, sesiones, OTP y límites. Nunca SMTP propio, captcha, otros ganchos ni proveedores externos: el informe los nombra («Encendido en producción y no copiado»).
   - **Las plantillas** salen del repo (`buildAuthMailerPatch`, las mismas que publica `deploy-auth-email-brand-v2.mjs`).
   - **Lo propio de pruebas:** `site_url` y `uri_allow_list` = la app de pruebas, y el gancho de correo apuntando a `auth-email-hook` de pruebas.
   - **El secreto del gancho** (`v1,whsec_<base64>`) se genera solo si falta en la función, si Auth no apunta a ella o con `--rotar-gancho`. El mismo valor va a `AUTH_EMAIL_HOOK_SECRET` y a Auth, en esa corrida. Lo maneja solo este paso, porque la API nunca devuelve el valor para compararlo.
   - Si `auth-email-hook` no está desplegada en pruebas (ni en este despliegue), no se enciende el gancho.
   - **Auth aplica un cambio segundos después de aceptarlo:** la herramienta relee hasta 12 veces, cada 5 s, antes de dar un ajuste por no aplicado (`waitForSettings`).
4. **API de datos.** Copia de producción solo `POSTGREST_COPIED_KEYS`: `db_schema` (los esquemas expuestos), `db_extra_search_path` y `max_rows`.
   - Un proyecto nuevo expone solo `public` y `graphql_public`, y las funciones leen `cw` y `bre` por PostgREST.
   - La respuesta de `GET /postgrest` trae `jwt_secret`: el cliente se queda con la lista blanca ahí mismo, y el PATCH no devuelve nada.
   - Se comprueba igual que Auth, releyendo.
5. **Datos propios de pruebas** (`STAGING_DATA_SQL`, por Postgres, en una transacción, idempotente):
   - `billing_settings.environment = "staging"`: desde aquí `public.app_environment()` dice `staging`;
   - la cobranza en ensayo (`billing_collection_features.dry_run`);
   - el emisor de facturas ficticio («SIMPLIA PRUEBAS (FICTICIO)», RUC 9999999999999);
   - la cuenta para transferencias ficticia, en `payment_bank_account_public` y en `payment_bank_accounts`; las cuentas reales quedan inactivas;
   - los destinatarios que siembran las migraciones (`n8n_alert_recipients`, `provider_status_notification_recipients`) apagados;
   - los cron `partner-%` apagados.

   El límite de capacidad de Pro (`log_retention.database_limit_mb = 8192`) no está aquí: lo pone la migración `20261210120000`, igual en los dos proyectos.

   En el ensayo se aplica y se deshace (`rollback`), y el informe muestra cada valor antes → después.
6. **Vault.** Nunca escribe. Lee los nombres de `vault.secrets` de pruebas e imprime el SQL que corre el dueño, solo con lo que falta (§16.5).

### 16.2 A producción solo se le lee

- El cliente de la Management API tiene, para producción, solo cuatro lecturas: funciones, ajustes de Auth, los de la API de datos (solo `POSTGREST_COPIED_KEYS`) y **nombres** de secretos. Toda escritura va al ref de pruebas, y el cliente se niega a otro método contra otro ref.
- Los ajustes de Auth de producción se leen enteros, porque la API no deja pedir solo algunos. Quedan en memoria: de ellos salen las 28 claves copiadas y los nombres de lo no copiado, y nunca se imprimen.
- **Ningún secreto se imprime:** ni los de `.env.pruebas.local`, ni los generados, ni el del gancho. Las plantillas tampoco: el informe dice «(plantilla del repo)».

### 16.3 Cómo se corre

1. **Antes:**
   - el proyecto de pruebas existe y tiene todas las migraciones (Fase 3, punto 2);
   - `.env.staging` trae su URL;
   - `.env.pruebas.local` trae `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_URL` y los secretos obligatorios. La plantilla es `.env.pruebas.example`.
2. **Ensayo:** `node scripts/pruebas/preparar-proyecto.mjs --env=pruebas`. Lee todo y dice qué cambiaría. Lo único que «escribe» son los datos, dentro de una transacción que se deshace.
3. **Aplicar:** `--apply`, desde la rama `staging` limpia y subida (§4). Primero se planea todo; si algo no cuadra (un secreto obligatorio que falta, una función sin `verify_jwt` decidido, la base inalcanzable), **no se escribe nada**.
4. **Por partes:** `--pasos=funciones` (o cualquier lista), `--funciones=<slug>,<slug>`. Los pasos siempre corren en el orden fijo.
5. **Después:** correr el SQL de Vault que imprimió (§16.5).

**Salida:** 0, todo bien; 1, algo que revisar (lo dice el informe); 2, error.

### 16.4 Si algo falla a mitad de camino

- **Despliegue:** se ve en la comparación final («se pidió verify_jwt=… y quedó …»). Se repite con `--pasos=funciones --funciones=<slug>`.
- **Auth después de poner el secreto del gancho:** la función y Auth pueden quedar con secretos distintos, y el registro falla (a propósito, §«Correo» de `CLAUDE.md`). Se arregla con `--pasos=auth --rotar-gancho`. La herramienta lo dice en el error.
- **Datos:** la transacción se deshace entera. El mensaje sugiere comprobar las migraciones.

### 16.5 Vault (lo corre el dueño)

La herramienta imprime, solo con lo que falta o no sirve:

| Nombre | Valor | Para qué |
|---|---|---|
| `chatwoot_sync_project_url` | la URL del proyecto de pruebas (ya puesta) | a qué proyecto llaman los cron |
| `cron_service_key` | **la llave secreta (`sb_secret_…`) de pruebas**, se pega a mano | con qué entran los cron a las funciones. Después se corre `select public.schedule_provider_status_cron();`, que el SQL ya trae |

- **Cada secreto va en un bloque `do $vault$ … $vault$;` que lo crea o lo reemplaza**, así que el mismo SQL arregla un valor mal pegado.
  - Lo pegado se comprueba antes de guardar: si `cron_service_key` no empieza con `sb_secret_`, el bloque falla con «pega la llave que empieza con sb_secret_…» y no guarda nada.
  - La herramienta lee `vault.decrypted_secrets` solo para saber si cada valor sirve (`vaultStatusSql`: la URL es la de pruebas; la llave empieza con `sb_secret_`). Nunca imprime un valor. Si uno existe pero no sirve, lo dice y vuelve a imprimir su bloque.
  - Motivo: el 2026-12-11 el SQL era un `select vault.create_secret('<PEGA AQUÍ …>', …)` y se corrió sin reemplazar el texto. Quedó guardado tal cual, y `cron_service_headers()` habría mandado `Bearer <PEGA AQUÍ…>` en cada cron.
- **Es la `sb_secret_…`, no la `service_role` JWT:** pruebas apaga las llaves antiguas (Fase 4). `public.cron_service_headers()` la manda en `apikey`, y las funciones que llaman los cron la comprueban con `verifyServiceCaller`.
- **No se cargan:**
  - `chatwoot_sync_jwt` y `provider_status_cron_jwt`: la llave antigua, que ningún cron lee desde `20261224130000`;
  - `qualification_runtime_shared_secret`: lo genera su propia migración en una base nueva, y n8n lo lee de la base en cada turno con su credencial de Postgres, así que no se copia a ningún lado;
  - los dos `partner_network_*`: Partners está apagado en pruebas, y `partners-api` dice que faltan y nunca toca la red real.

### 16.6 Guardas

**`tests/features/stagingProjectSetup.test.mjs`** (22 pruebas), en `npm run test:features`. Comprueba:
- **Las variables:** cada una que leen las funciones está en `FUNCTION_SECRET_PLAN`, y el plan no tiene ninguna que ya nadie lea. Una variable nueva en una función hace fallar la prueba hasta decidir de dónde sale en pruebas.
- **La plantilla:** `.env.pruebas.example` trae, vacía, cada variable local.
- **Los secretos:**
  - ningún `SUPABASE_*`;
  - lo generado, solo si falta;
  - nada derivado apunta a producción, salvo `N8N_BASE_URL` = `n8n-padre`. Otro host de producción en esa variable, uno parecido o `n8n-padre` en otra variable se rechazan.
- **El gancho:** el secreto generado se verifica con el verificador real de `auth-email-hook` (`_shared/standard-webhooks.ts`), y uno distinto se rechaza.
- **Auth:** solo claves permitidas, ningún secreto de producción en el cambio, y nada apunta a producción.
- **El despliegue:**
  - el orden de precedencia de `verify_jwt`: a mano, después las funciones de los cron (`SERVICE_CALLER_FUNCTIONS`, siempre sin `verify_jwt`), producción y pruebas;
  - `--remote=` con el ref de pruebas, sin `--project-ref`;
  - nombres y ref validados antes de llegar a la shell.
- **La Management API:** con un `fetch` falso, a producción solo GET, y de `/postgrest` el cliente devuelve solo la lista blanca, sin `jwt_secret`.
- **La API de datos:** se pide solo lo que difiere de producción (`"public, extensions"` y `"public,extensions"` son lo mismo), y `jwt_secret` nunca aparece en el cambio ni en la salida.
- **La espera:** un Auth que aplica tres lecturas después queda «aplicado y comprobado»; uno que nunca aplica falla tras 12 lecturas, sin un ciclo sin fin.
- **Vault:**
  - cada nombre que leen las migraciones (`vault.decrypted_secrets … name = '…'`) o las funciones (`getPartnerNetworkSecret`) está cargado o descartado con su motivo;
  - el SQL del dueño, corrido en PGlite sobre una Vault con las mismas firmas: con el texto de ejemplo falla y no guarda la llave; un valor mal pegado (el caso del 2026-12-11) se detecta y se reemplaza sin duplicarlo; una URL de otro proyecto también se reemplaza; y con todo bien no imprime nada.
- **Los datos, en PGlite,** sobre las tablas copiadas del texto de sus migraciones:
  - dos corridas dejan lo mismo, con pg_cron y sin él;
  - se conserva lo demás de cada ajuste;
  - la restricción de `environment` rechaza un valor mal escrito;
  - la herramienta no toca `log_retention`: el límite de Pro lo pone la migración `20261210120000`, que sube 500 a 8192, respeta un valor más alto, no hace nada sin la fila y se puede repetir.
- **La herramienta entera, con dobles:**
  - el ensayo no escribe nada;
  - `--apply` escribe en el orden secretos → funciones → gancho → Auth → datos;
  - con algo faltante no escribe nada;
  - ningún secreto aparece en la salida;
  - producción se rechaza.

`scriptsEnvironment.test.mjs` cubre `managementToken()` y `stagingLocalValue()`: solo pruebas, y solo de `.env.pruebas.local`.

### 16.7 Hallazgos

- **El CLI de Supabase 3.5 depreca `--project-ref`** («will be removed in v4»): el destino es `--remote=<ref>`. Comprobado contra un ref inventado, sin tocar nada real.
- **Sin `supabase/config.toml`, `verify_jwt` queda encendido** salvo con `--no-verify-jwt`. Por eso la herramienta pasa la bandera en cada tanda; no hay otra fuente que pueda contradecirla.
- **`BILLING_REPLY_DOMAIN` es un host sin esquema:** la comprobación contra producción le pone uno antes de comparar, o un host de producción escrito así habría pasado.
- **La cuenta pública para transferencias se lee con dos nombres** (`account_holder` o `holder`; `tax_id` o `holder_id`) en `BillingPeriodsSection.tsx` y `_shared/billing-emails.ts`: la ficticia trae los dos.
- **Auth tarda en aplicar un cambio (2026-12-11):** el PATCH respondió bien y la lectura inmediata devolvió lo de antes en los 33 ajustes. La herramienta reportó «Auth no quedó como se pidió», y un ensayo minutos después decía «nada que cambiar». Por eso ahora relee antes de comparar.
- **Un proyecto nuevo no expone `cw` ni `bre` (2026-12-11):** las migraciones crean los esquemas, pero exponerlos es un ajuste del proyecto. Sin él, las funciones fallan con `PGRST106 Invalid schema: cw`. Lo encontró la sonda de los cron, en el ensayo de `meta-capi-sweeper`.
- **`GET /v1/projects/{ref}/postgrest` trae `jwt_secret`** junto con los esquemas. Una comparación hecha a mano el 2026-12-11 lo imprimió, el de producción incluido; por eso se revocó en los dos entornos (Fase 4, paso 8: pruebas el 2026-12-13, producción el 2026-12-24). Toda lectura de la Management API pasa por una lista blanca de campos.
- **Hasta el 2026-12-11 la preparación se detenía con el n8n compartido.** Rechazaba `N8N_BASE_URL` = `n8n-padre`, porque la comprobación era anterior a la decisión del 2026-12-10. La prueba no lo veía: usaba un host ficticio (`n8n-pruebas`) y exigía que `n8n-padre` fallara. Apareció en el primer ensayo real del paso de secretos. Ahora la prueba usa el mismo valor que la herramienta (`STAGING_N8N_BASE_URL`).
- **Las plantillas de Auth traen el logo desde la app de producción** (`supabase/templates/email/auth-email-templates.mjs`). Es una imagen pública, y en pruebas los correos los arma el gancho, así que no se cambió.

## 17. Negocios de prueba y escenarios (`scripts/pruebas/configurar-negocios-demo.mjs`)

**Pedido del dueño (2026-12-25):** dejar Test 100 y Prodeseg Test completos, de punta a punta, como dos corredoras de seguros profesionales, para probar cada flujo en pruebas antes de decir «a producción». Test 100 es el de **citas** y Prodeseg Test el de **reuniones**.

### 17.1 La herramienta

- **Una especificación por negocio** en `scripts/pruebas/negocios-demo/` (`test100.json`, `prodeseg-test.json`): catálogo, «Qué preguntar antes», datos del lead, «Cómo conversa el asistente», agenda, horario del asistente y productos de cada asesor. Sin correos ni datos personales: el repositorio es público, y la validación lo rechaza.
- **Guarda con las mismas acciones que la pantalla, como el propietario del negocio** (sesión por enlace mágico generado desde el servidor; no sale ningún correo):
  - `onboarding-bre-api`: `update_bot_settings_module` (`catalog`, `qualifying_flow`, `lead_messages`, `contact_offer`, `agenda`), después `publish_prompt_version` con el borrador que quedó, y `update_service_hours`;
  - `invite-organization-member`: `set_member_products` y `set_member_lead_settings` por cada asesor, buscado por su grupo («Operador 1»…).

  Pasa por las mismas validaciones y queda en Actividad. Nunca toca `save_operational_objective`, que borra en cascada y apaga el asistente.
- **Sin `--apply` es un ensayo:** valida cada especificación en local con los validadores del servidor (`validateQualifyingTreeForSave`, `validateCatalogItems`, `pruneLeadFieldExitRefs`) y lo que el guardado rechazaría: agenda y horarios (formato, fin después del inicio, zona horaria), la etiqueta de cada dato activo, la oferta de contacto, correo y ciudad obligatorios en reuniones, datos de cada salida activos, productos de cada asesor en el catálogo y un asesor para cada producto de una derivación. Esas reglas viven dentro de `onboarding-bre-api` y no se pueden importar, así que el ensayo las copia: si cambian allá, cambia el ensayo (una etiqueta faltante pasaba el ensayo y el servidor la rechazaba a mitad del guardado; la encontró Codex en el PR #148). No usa la red.
- **El catálogo es lo único que llama a un modelo:** calcula los embeddings (`text-embedding-3-small`, con `openai_api_key_app` del negocio o la clave global de pruebas). Por eso solo se guarda si cambió: repetir la corrida no los vuelve a cobrar. Una corrida que cambie el catálogo necesita antes la aprobación de costo (`docs/qa/BATERIA_CONVERSACIONAL.md`). El borrador y su publicación se compilan sin IA.
- **Solo pruebas:** con otro `--env` se niega antes de tocar nada. Escribir exige la rama `staging` limpia e igual a `origin/staging` (§14.1).

```sh
node scripts/pruebas/configurar-negocios-demo.mjs                                    # ensayo de los dos
node scripts/pruebas/configurar-negocios-demo.mjs --env=pruebas --negocio=test100 --apply
node scripts/pruebas/configurar-negocios-demo.mjs --env=pruebas --apply             # los dos
```

Guarda: `tests/features/negociosDemo.test.mjs`. Comprueba que las dos especificaciones pasan las reglas del servidor y que el script se niega a escribir en producción. Además corre los escenarios de abajo con el simulador conversacional (el motor real y los nodos de n8n, sin modelo): la sede directa, el cambio de sede, las descalificaciones y el asesor de cada derivación.

### 17.2 Test 100: citas, en `chatwoot-test5`

**Catálogo (10 servicios, USD):** Seguro Vehicular Particular (desde 350 al año), Seguro Vehicular Comercial (según evaluación), Seguro Médico Individual (desde 45 al mes), Seguro Médico Familiar (desde 120 al mes), Seguro de Vida (desde 15 al mes), Seguro de Hogar (desde 120 al año), Accidentes Personales (desde 8 al mes), Seguro Corporativo Pyme (según evaluación), Inspección vehicular (sin costo) y Gestión de siniestros.

**Preguntas** (tope de 5 por conversación; «sin respuesta clara» pasa al equipo):

| Pregunta | Respuestas |
|---|---|
| ¿En qué le podemos ayudar? | Cotizar un seguro → tipo de seguro · Agendar una inspección vehicular → sede · Reportar un siniestro → **al equipo**, con «Gestión de siniestros», pide nombre, celular y correo · Hablar con un asesor → **al equipo**, sin producto |
| ¿Qué seguro le interesa? | Vehicular → uso · Salud → para quién · Vida, Hogar o Accidentes → sede · Para mi empresa → **al equipo**, con «Seguro Corporativo Pyme», pide datos |
| ¿El vehículo es de uso particular o comercial? | Particular → sede · Comercial (taxi, carga o plataformas) → **al equipo**, con «Seguro Vehicular Comercial», pide datos · Motocicleta → **descalifica** |
| ¿Para quién es el seguro médico? | Solo para mí o con mi familia → sede · Para los empleados de mi empresa → **al equipo**, con «Seguro Corporativo Pyme» |
| ¿En qué sede prefiere su cita? (obligatoria) | Sede Norte (Quito): lunes a viernes 09:00–17:00 · Sede Cumbayá: lunes a viernes 10:00–18:00 y sábado 09:00–13:00 · Sede Guayaquil: lunes a viernes 08:00–13:00. Cada una con dirección y sinónimos («norte», «cumbayá», «gye») |

**Datos:** nombre, celular, correo y ciudad obligatorios; cédula opcional; **placa del vehículo obligatoria solo en la ruta vehicular** (inspección o uso particular). Todos en un mensaje. Ofrece «hablar con un asesor sin agendar» al mostrar los horarios.

**Agenda:** citas de 60 minutos cada 60, **un cupo por bloque y por sede**, en el huso de Guayaquil. Manda el horario de cada sede. El asistente responde todos los días a toda hora, para probar a cualquier hora: el horario que se prueba es el de la sede.

**Equipo:** solo el propietario. El dueño agrega a los asesores en Ajustes → Equipo y les asigna productos ahí mismo (o se suman a `advisors` de la especificación y se corre otra vez). Mientras no haya asesores, una derivación queda sin asesor y la ve el administrador.

### 17.3 Prodeseg Test: reuniones, en `chatwoot-test3`

**Catálogo (8):** Seguro Vehicular (desde 400 al año), Seguro Médico Individual (desde 55 al mes), Seguro Médico Familiar (desde 140 al mes), Seguro de Vida (desde 18 al mes), Seguro de Accidentes Personales (desde 10 al mes), Seguro de Hogar (desde 150 al año), Seguro Corporativo (según evaluación) y Revisión de pólizas (sin costo).

**Preguntas:** se conservó el árbol que tenía, con tres cambios:
- cada respuesta de «Quiero asesoría» pasa al equipo **con su producto** (Vehicular, Médico Individual, Vida, Hogar, Accidentes); «No estoy seguro» va sin producto;
- en «Quiero una cotización», una respuesta nueva, **«Seguro para mi empresa»** → al equipo con «Seguro Corporativo», pide nombre, celular, correo y ciudad;
- en el seguro médico, **«Ya tengo un seguro médico y no busco cambiarlo»** → descalifica.

**Datos:** los de siempre, con los de cada ruta (placa, valor del vehículo, edades de los asegurados…); correo y ciudad obligatorios, como en toda reunión. Con «Pedir los datos en varios mensajes» encendido.

**Agenda:** reuniones de 30 minutos cada 30, **3 cupos por bloque**, lunes a viernes 09:00–18:00. Horario del asistente: todos los días, todo el día (se corrigió el de martes y miércoles, que estaba al revés).

**Asesores** (todos con peso 1 y disponibles):

| Grupo | Productos | Turno |
|---|---|---|
| Operador 1 | Seguro Vehicular | sin turno (todo el día) |
| Operador 2 | Seguro Médico Individual, Seguro Médico Familiar | sin turno |
| Operador 3 | Seguro de Vida, Seguro de Accidentes Personales | sin turno |
| Operador 4 | Seguro de Hogar, Seguro Corporativo | sin turno |
| Operador 5 | generalista (lo que llega sin producto) | lunes a viernes 09:00–13:00 |

### 17.4 Aplicado el 2026-12-26

Con `--env=pruebas --apply` desde `staging` (`655fcfd8`), negocio por negocio. Los embeddings del catálogo los aprobó el dueño («Sí, haz todo de lo que se necesita», 2026-12-25), con `text-embedding-3-small`.

| | Test 100 | Prodeseg Test |
|---|---|---|
| Versión publicada | 5 (22:39 UTC) | 9 (22:39 UTC) |
| Preguntas en la instantánea | 5 | 4 |
| Catálogo | 10 activos, 10 fragmentos con embedding | 8 activos, 8 fragmentos con embedding |
| Agenda | 60 min cada 60, 1 cupo, `America/Guayaquil` | 30 min cada 30, 3 cupos, `America/Guayaquil` |
| Horario del asistente | los 7 días, 00:00–23:59 | los 7 días, 00:00–23:59 |

**Asesores de Prodeseg Test, leídos de la base:** Operadores 1 a 4 con sus productos, peso 1, disponibles y sin turno (`has_schedule = false`); Operador 5 sin productos y con turno de lunes a viernes, 09:00–13:00.

**Ensayo del reparto** (`assign_lead_to_advisor` dentro de una transacción que se deshace; no quedó nada):

| Producto de la derivación | Asesor | `routing_pool` |
|---|---|---|
| Seguro Vehicular | Operador 1 | `product` |
| Seguro Médico Individual / Familiar | Operador 2 | `product` |
| Seguro de Vida / de Accidentes Personales | Operador 3 | `product` |
| Seguro de Hogar / Seguro Corporativo | Operador 4 | `product` |
| sin producto | Operador 5 | `generalist` |

Cada guardado devuelve el aviso de siempre del negocio, «el texto de protección de datos personales sigue pendiente de revisión legal»: ya estaba y la corrida no lo cambia. **Test 100 conserva sus preguntas frecuentes y plantillas**, que vienen del sitio de Prodeseg y dicen «Prodeseg»: la herramienta no toca el contexto del negocio.

### 17.5 Escenarios para probar

**Test 100 (citas):**
1. **Directo a la rama:** «Quiero cotizar el seguro de mi carro particular» → el motor deduce cotizar → vehicular → uso particular y pregunta directamente la sede. Pide la placa con los demás datos.
2. **Sede que no atiende ese día:** elige Sede Guayaquil y pide el sábado → no agenda: le dice que ese día esa sede no atiende y le ofrece hasta cuatro horas libres de los días más cercanos. Si escribe «mejor en la sede de Cumbayá», cambia de sede («Perfecto, cambiamos a Sede Cumbayá»), y Cumbayá sí atiende el sábado de 09:00 a 13:00. Aunque el modelo confirmara una hora fuera del horario, `authorize_booking` la frena (`outside_branch_hours`).
3. **Hora fuera del horario de la sede:** Sede Guayaquil a las 15:00 de un martes → igual que el anterior (cierra a las 13:00).
4. **Bloque lleno:** dos clientes en la misma sede y la misma hora → el segundo recibe otras horas. En otra sede, la misma hora sí está libre (el cupo es por sede).
5. **Preguntas sobre sedes, sin modelo:** «¿Dónde tienen sedes?», «¿Qué horario tiene la sede de Cumbayá?».
6. **Descalificación:** vehicular → «es una moto» → mensaje amable y sin cita.
7. **Al equipo con producto:** uso comercial, empresa o siniestro → pide los datos de esa salida y pasa a «Leads por atender» con su producto. Con asesores que tengan ese producto, le llega a uno de ellos; sin asesores, queda sin asignar.
8. **Al equipo sin producto:** «Quiero hablar con un asesor», en cualquier momento: deriva de inmediato, sin pedir datos.
9. **Seguimiento y recordatorio:** el recordatorio al asesor está encendido con 1 hora (§ «Lo nuevo en pruebas»).

**Prodeseg Test (reuniones):**
1. **Reunión completa:** cotización → Vehicular → datos de la ruta (placa, valor) → horario → invitación con enlace de Meet en el correo.
2. **3 cupos:** tres clientes pueden tomar la misma hora; el cuarto recibe otras.
3. **Cada derivación a su asesor:** «Quiero asesoría» con Vehicular → Operador 1; Médico → Operador 2; Vida o Accidentes → Operador 3; Hogar → Operador 4; «Seguro para mi empresa» (en cotización) → Operador 4; «No estoy seguro» o «quiero hablar con un asesor» en cualquier momento → Operador 5 (sin producto: el producto sale solo de la respuesta que lo pasó al equipo, `resolveHandoffProduct`). Se ve en «Leads por atender» con el filtro de asesor y en `lead_assignments.routing_pool`.
4. **Descalificación:** cotización → Médico → «Ya tengo un seguro médico y no busco cambiarlo».
5. **Turno del Operador 5:** es el único generalista, así que recibe lo que llega sin producto aunque esté fuera de turno (el turno nunca deja un lead sin asesor). Su recordatorio, en cambio, solo cuenta las horas de su turno: un lead suyo que entra un viernes a las 12:30 se le recuerda el lunes desde las 09:30 (el barrido pasa cada 15 minutos).
6. **Seguimiento automático:** recordatorio a los 20 minutos, a las 3 horas y paso a seguimiento humano a las 16 horas (`docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`).
7. **Recordatorio al asesor:** un lead asignado sin respuesta durante 1 hora del turno → correo al asesor (solo a correos de la lista blanca de pruebas, §11.3).
8. **Venta a Meta desde el servidor:** registrar una venta (aprobada, manual o por Excel) deja su evento en `cw.meta_capi_events` (`docs/integraciones/META_ADS_Y_CAPI.md` §4ter). Sin `META_TEST_EVENT_CODE`, cuenta como real (§11.4).

Toda conversación real con el asistente se cobra con la clave de QA del negocio y necesita la plantilla de costo y su «aprobado» (§14.8); el dueño la hace desde el widget o el canal de cada Chatwoot de prueba.

---

## Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-12-09 | Plan del entorno de pruebas aprobado por el dueño; Fase 0 (seguridad) construida y desplegada |
| 1.1 | 2026-12-09 | §10: los 5 Chatwoot de prueba apagados (Fase 1, punto 4), construido y pendiente de «a producción», con sus hallazgos negativos |
| 1.2 | 2026-12-09 | §11: identidad del entorno, direcciones fuera del código, correo filtrado, Meta CAPI con código de prueba y alertas sin respaldo en pruebas (Fase 1, puntos 1 a 3), construido en la rama |
| 1.3 | 2026-12-09 | §12: migraciones repetibles sobre una base vacía (Fase 1, punto 5), construido en la rama, con la evidencia en Postgres y lo revisado sin cambios |
| 1.4 | 2026-12-09 | §13: la app de pruebas (Fase 1, punto 6), construida en la rama: Worker propio, regla del build, despliegue y revisión de los dos builds. Faro se suma a la lista del dueño |
| 1.5 | 2026-12-09 | §14: scripts y n8n por entorno (Fase 1, puntos 7 y 8), construidos en la rama: regla `--env`, llaves de pruebas, ratchet de direcciones, scripts fechados marcados, variante de n8n con su mapa y `--crear`, y el DRIFT falso de `export --check` en Windows |
| 1.6 | 2026-12-09 | §4: una rama de GitHub por entorno (`main` = producción, `staging` = pruebas); publicar o escribir exige la rama del entorno, limpia y subida (`branchProblems`), también en `deploy:staging`. Supabase Pro pagado |
| 1.7 | 2026-12-09 | §15: copia de negocios (Fase 1, punto 9), construida en la rama: lectura de producción solo con GET, escritura en pruebas por Postgres en una transacción en modo replica, plan con cada tabla decidida, usuarios sin contraseña, y la prueba en PGlite. §14.1: Postgres directo solo en pruebas (`SUPABASE_DB_URL`) |
| 1.8 | 2026-12-10 | §16: preparación del proyecto (Fase 1, punto 10), construida en la rama: secretos con cada variable clasificada, funciones con el `verify_jwt` vivo de producción, Auth sin secretos de producción y con el gancho de correo, datos propios de pruebas idempotentes y el SQL de Vault para el dueño. `.env.pruebas.example` suma el token de la Management API y los secretos de las funciones |
| 1.9 | 2026-12-10 | Fase 1, punto 11: el resto de la documentación (capacidad de n8n §14.2, plan de pruebas de pagos, retención con Pro, `.env.example`). Punto 12: qué sube a producción de esta fase. El límite de capacidad de Pro pasa de los datos de §16 a la migración `20261210120000` |
| 2.0 | 2026-12-10 | Decisión del dueño: **n8n compartido**. Los flujos de pruebas van en `n8n-padre`, carpeta «Simplia Leads SaaS Pruebas», con « - Entorno Pruebas» en el nombre, sus rutas de webhook y sus credenciales de base de datos; Redis, Gmail y WhatsApp compartidos; los avisos de n8n de pruebas salen marcados por el nombre del flujo (§1, §2, §11, §14.2). La copia de negocios no trae la credencial de Google de producción y lleva la fila `n8n` a la ruta de pruebas (§15.2). Fase 2: segunda clave de API de `n8n-padre` en vez de `n8n-pruebas`, y los valores para crear el proyecto de Supabase a mano |
| 2.1 | 2026-12-11 | Fase 4 (llaves nuevas de Supabase) construida en la rama, por decisión del dueño de hacerla primero en pruebas: llaves de las funciones por `_shared/supabase-keys.ts`, las 17 funciones de los cron con `verifyServiceCaller` y sin `verify_jwt`, cron con `public.cron_service_headers()` y Vault `cron_service_key`, navegador con la `sb_publishable_…` de pruebas, scripts y sonda. Hallazgo de seguridad: cuatro funciones de cron se abrían con la llave pública. Vault de pruebas y §9.5 al día |
| 2.2 | 2026-12-11 | §9.7: cuatro funciones de cron con `verify_jwt = true` sin otra defensa; arreglo urgente con `verifyServiceCaller`, desplegado en producción (rama `fix/cron-funciones-sin-autorizacion`, integrada aquí) |
| 2.3 | 2026-12-11 | Fase 3, paso 2: reproducción completa de las migraciones en el proyecto de pruebas (§12) y comparación de esquemas con producción (§12.1). Deriva corregida con `20261211130000` (historial del asistente, citas, RLS y `ensure_rls`); fallo de producción del archivo `cw.*` (citas sin archivar desde 2026-08-26) y su latido que no avisaba; migraciones siempre con LF |
| 2.4 | 2026-12-11 | §9.7: evidencia del despliegue en producción (versiones vivas, 401 con la llave pública, latidos de los cinco cron), desde `main`. §12.1: la base de pruebas rehecha desde archivos LF con `db reset`, sus datos otra vez, y una segunda comparación sin deriva |
| 2.5 | 2026-12-11 | Fase 2: clave de API de `n8n-padre` para pruebas, Turnstile con el host de pruebas (por la API) y SES con el mismo usuario SMTP (decisión del dueño). §16.5: el SQL de Vault rechaza el texto de ejemplo y reemplaza un valor que no sirve, después de que `cron_service_key` quedara guardada con ese texto |
| 2.6 | 2026-12-11 | Fase 2: clave de OpenAI de pruebas, `EMAIL_ALLOWED_RECIPIENTS` (Simplia y los usuarios copiados), Faro, Vault comprobado y producción en Micro. §16: la preparación acepta `N8N_BASE_URL` = `n8n-padre`, y su prueba usa el valor real (§16.7) |
| 2.7 | 2026-12-11 | Fase 3: secretos, funciones y Auth en pruebas; resultado de la sonda de los cron. §16: paso `api` (esquemas expuestos, sin `jwt_secret`) y espera antes de comprobar Auth. §9.8: `chatwoot-sync` y los latidos de pedidos no autorizados. Fase 4 en producción: revocar el secreto JWT antiguo (paso 8) |
| 2.8 | 2026-12-11 | Fase 3: la sonda de los cron da 35 de 35 y el ensayo de la copia corre limpio. §15.2: se omiten las dos tablas de importación (sin permiso para `service_role`) y `cw.inboxes_v2` se copia sin secretos. §16.1: `--funciones=` ya no lista las demás como «solo en producción» |
| 2.9 | 2026-12-12 | Fase 2, punto 11: las 3 credenciales de pruebas en `n8n-padre`, creadas por API, y sus ids en el mapa. §13: primera publicación de la app de pruebas, y la comprobación reintenta mientras el dominio nuevo se propaga |
| 2.10 | 2026-12-12 | Fase 3, paso 4: los 4 flujos de pruebas creados en `n8n-padre`, citas y reuniones activas. La API pública descarta `binaryMode` al crear: queda pendiente fuera de la API |
| 2.12 | 2026-12-12 | Fase 3, paso 5: el segundo `--apply` falló al llevar las secuencias detrás de lo copiado (folios de texto `INV-`/`SUP-`) y no escribió nada. El folio usa el número del final, y el ensayo corre la consulta de las secuencias sin moverlas y comprueba los buckets |
| 2.21 | 2026-12-13 | Fase 3, paso 7: humo completo (asesor y `chatwoot-test3` de vuelta). Fase 4 en pruebas: comprobada, llaves antiguas apagadas y secreto JWT antiguo revocado por la Management API. §12.1: después de un `db reset --remote`, el programador de `pg_cron` sigue con la lista vieja hasta reiniciar el proyecto (el monitor de proveedores nunca había corrido en pruebas) |
| 2.29 | 2026-12-24 | Fase 4 en producción: Vault `cron_service_key` confirmada por los registros, el navegador con la publicable (PR #138), qué falta del paso 6 (credencial de n8n por la interfaz, worker BRE), cómo ver en los registros quién usa las antiguas (paso 7) y qué pasa con los enlaces de Storage al revocar el HS256 (paso 8). Paso 9 desplegado en pruebas. |
| 2.30 | 2026-12-24 | Fase 4 terminada en producción salvo el paso 9: credencial de n8n y worker BRE con las llaves nuevas (paso 6), llaves antiguas apagadas a las 15:49 UTC (paso 7), secreto HS256 revocado en Auth y llave de firma de Storage rotada a ES256 (paso 8). Hallazgo: Storage tiene llaves de firma propias, y revocar en Auth no las cambia. |
| 2.31 | 2026-12-25 | Estado: las fases 4 a 9 del anexo están en pruebas (la línea decía que faltaban). Lo nuevo en pruebas del 2026-12-25: venta a Meta desde el servidor, seguimiento automático en Prodeseg Test y recordatorio al asesor. |
| 2.32 | 2026-12-25 | El recordatorio al asesor quedó desplegado en pruebas (migración, 5 funciones, app `0a3538ad`) y encendido con 1 hora en Test 100 y Prodeseg Test. |
| 2.33 | 2026-12-26 | §17 nuevo: Test 100 (citas, tres sedes con su horario) y Prodeseg Test (reuniones, cinco asesores por producto) se configuran con `scripts/pruebas/configurar-negocios-demo.mjs`, y la lista de escenarios para probarlos. |
| 2.34 | 2026-12-26 | §17.4: aplicado en pruebas (Test 100 v5, Prodeseg Test v9), con el ensayo del reparto. |
| 2.35 | 2026-12-27 | Fase 3, paso 4 y §10.6: el generador de soporte técnico actualiza una copia vieja que nadie tocó a mano (la de pruebas, del 2026-10-26); un cambio a mano sigue deteniéndolo. |
| 2.36 | 2026-12-27 | Fase 3, paso 4: soporte técnico aplicado en pruebas; `export --check` seguía en DRIFT por la identidad de los nodos (`id`, `webhookId`), que ahora sale de lo versionado. |
| 2.37 | 2026-12-27 | §14.3: el generador de campañas compara con lo vivo, conserva las notas y toma la identidad de lo versionado (antes escribía el flujo entero con ids al azar). |
| 2.38 | 2026-12-27 | §4 política 12: publicar es un comando (`scripts/publicar.mjs`) que calcula lo que falta en cada entorno, con la lista de pasos de datos de esta subida. Soporte técnico de pruebas, igual a lo versionado. La segunda §14.5 pasa a §14.10, y la cadena de parches la arma `publicar.mjs`. |
| 2.39 | 2026-12-27 | §4 política 12: la primera publicación en pruebas con `publicar.mjs --apply` (2 min 29 s), y la regla de salida de los scripts (`process.exitCode`). |
| 2.40 | 2026-12-29 | «A producción» del dueño: producción quedó igual que pruebas (38 migraciones, 38 funciones, 7 parches de n8n más el generador de campañas, los datos y la app). Después: el envío del seguimiento desde el Historial, `LEGAL_SYNC_SECRET` y `LEGAL_SYNC_PEER_URL` en producción (`publicar` no los pedía: ahora van en `REQUIRED_IN_PRODUCTION`), la foto del catálogo de producción del 2026-12-29 con 14 tablas nuevas decididas en `TABLE_PLAN`, los tipos y los flujos exportados desde producción, y los pasos a mano de la subida fuera de `RELEASE_STEPS` |
| 2.28 | 2026-12-24 | Fase 4, paso 9 construido en `fix/fase4-sin-respaldo-antiguo`: `verifyServiceCaller` acepta solo la llave exacta (§9.2) y `cron_service_headers()` falla si no hay `cron_service_key` (migración `20261224130000`, que se niega a aplicarse sin ella). Los textos que describían el respaldo pasan al estado vigente. |
| 2.27 | 2026-12-23 | §11.3: en pruebas, el correo que un administrador agrega a su equipo sale sin tocar `EMAIL_ALLOWED_RECIPIENTS` (tabla `staging_team_email_recipients`, `_shared/staging-team-recipients.ts`; decisión del dueño). Las personas copiadas de producción, el buzón del negocio y los cobros siguen solo con la lista |
| 2.26 | 2026-12-14 | Fase 3, paso 6 cerrado: el dueño borró los 4 negocios de producción, después de un arreglo urgente porque una llave `restrict` de `partner_referrals` impedía borrar cualquier negocio referido por un partner. Tercer parche de n8n de la clave de QA: el primer turno de cada conversación lo pagaba el negocio, también con `silenciosa`, porque la marca se leía solo de `messages[0].sender`. La corrida 3 pasó con los 9 escenarios |
| 2.25 | 2026-12-14 | §14.8: la clave de QA paga TODA corrida, en negocios de prueba y reales, y el arnés no arranca sin ella (decisión del dueño). La primera corrida en pruebas pasó con una sola etiqueta en los 7 escenarios, pero la pagó la clave del negocio: la marca `silenciosa` solo se ponía en las suites de negocios reales. Marca nueva `qa`, que cobra la clave de QA sin silenciar los avisos. Segundo parche de n8n y prueba de regresión |
| 2.24 | 2026-12-13 | §14.7: la batería de QA por entorno. Los 4 arneses dejan de traer fijas la URL de Supabase, la llave pública y el ref de producción, y las rutas de webhook salen de la variante. El hub es perezoso a propósito, o `--plan` moría pidiendo `--env`. Evidencia: preflight completo en pruebas sobre Prodeseg Test, sin gastar modelo. **Corrección:** las fechas de la versión 2.22 y 2.23 decían 2026-12-14, un día de más por usar UTC; todo ese trabajo es del 2026-12-13 |
| 2.23 | 2026-12-13 | Fase 5 en pruebas: la etiqueta única desplegada (4 funciones, el parche de n8n en citas y reuniones, el generador de campañas). Trampa nueva: el generador de campañas buscaba su flujo por nombre y creó un duplicado en pruebas, porque el flujo se renombró a mano el 2026-09-29; ahora va por id (`BANDEJAS_Y_APROBACIONES.md` §8). Fase 3, paso 4: `soporte-tecnico` de pruebas quedó viejo (pendiente) |
| 2.22 | 2026-12-13 | «A producción» (aprobado por el dueño el 2026-12-13): Fase 1 completa en producción (`db push` de 5 migraciones, 38 funciones con 29 sin `verify_jwt`, app `bc88b7ea`), con evidencia en el punto 12; Fase 4 en producción, pasos 1 a 3 hechos, el SQL de Vault del paso 4 para el dueño y el paso 5 en `fix/produccion-llave-publicable`; §13.2: el build rechaza una llave secreta y, en producción, otra llave que la de `.env.production`; §9.8 en producción; Fase 3, paso 6: cómo borra el dueño los 4 negocios de producción (aprobado) y qué no toca; §11.4: «Probar» de Meta CAPI con y sin anuncio, sin probar; Fase 5 empieza |
| 2.20 | 2026-12-13 | Fase 3, paso 7: el humo, salvo entrar como asesor y prender `chatwoot-test3`; PayPhone sin probar por decisión del dueño. §11.3: Auth da por enviado un correo retenido, y Equipo ahora lo avisa (`isRetainedInStaging`). Fase 2, punto 8: la lista permitida pasa a 10 correos |
| 2.19 | 2026-12-13 | Fase 3, paso 8: la conversación real con el asistente de Prodeseg Test, toda en pruebas. §10: la exención de los 5 Chatwoot de prueba, en producción (sola, PR #74 y #75), con sus hallazgos. Meta CAPI de Prodeseg Test: las 3 citas copiadas sin evento son de octubre y Meta las rechaza por viejas |
| 2.18 | 2026-12-13 | §11.4 y política 5: Meta CAPI en pruebas funciona como en producción (decisión del dueño); `META_TEST_EVENT_CODE` pasa a ser opcional. Meta CAPI de Prodeseg Test, encendido como en producción |
| 2.17 | 2026-12-13 | Fase 3, paso 6: los 4 negocios, conectados en pruebas y comprobados (webhooks solo hacia pruebas, sincronización sin errores, nada llega a producción). Test 4 sin Outlook (modo «sin correo»). Meta CAPI de Prodeseg Test, apagado: por qué y qué falta |
| 2.16 | 2026-12-12 | Fase 3, paso 6: Prodeseg Test y Test 100 no se podían conectar en pruebas (400, clave temporal del bot). `admin_save_chatwoot_credentials` decide «en prueba» con `organization_plan_tier` y ya no con la sola fila de `organization_trials`; la clave del bot se pone después, desde «Cuenta y objetivo» |
| 2.15 | 2026-12-12 | Fase 3, paso 6: los 5 webhooks de producción, borrados. OpenAI: cada negocio de prueba con su clave del negocio y su clave de Simplia propias, como en producción (decisión del dueño). Direcciones de retorno de Google y Microsoft en pruebas, y por qué son distintas. CAPI sin `META_TEST_EVENT_CODE` no envía |
| 2.14 | 2026-12-12 | Fase 3, paso 4: citas y reuniones de pruebas con `binaryMode` (copias del dueño + `--adoptar`); `verify:n8n` de pruebas sin fallas. Paso 6: ensayo de los webhooks de producción en test2 a test5 (5, todos de producción) y el orden: retirarlos antes de conectar en pruebas |
| 2.13 | 2026-12-12 | §14.2: `environment-variant.mjs --adoptar` pone la variante sobre una copia hecha con «Duplicate» en n8n, que conserva `binaryMode` (la API pública lo descarta al crear) |
| 2.11 | 2026-12-12 | Fase 3, paso 5: el primer `--apply` de la copia falló sin escribir nada (checkouts sin negocio, `payment_intents_single_origin_check`). `checkout_intents` trae los checkouts referenciados, y el ensayo prueba la escritura dentro de una transacción que deshace |
