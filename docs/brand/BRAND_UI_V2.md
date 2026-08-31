# SimpliaLeads Brand UI V2

## Alcance

Brand UI V2 es la fuente viva de presentación para toda la interfaz web: recorrido público, app del cliente, dashboard, onboarding BRE y portal interno. No modifica lógica, datos, permisos ni integraciones. Desde 2026-08-06 la misma paleta rige los correos Resend, facturación, Supabase Auth y n8n/Gmail; su contrato editorial y técnico detallado vive en `docs/email/Manual_Integral_Correos_SimpliaLeads_Brand_V2.md`.

## Tokens

| Uso | Valor | Token recomendado |
|---|---:|---|
| Fondo | `#F5F5F8` | `bg-background` |
| Superficie | `#FFFFFF` | `bg-card` |
| Navy | `#071D4F` | `text-foreground` / títulos |
| Navy profundo | `#000B3A` | énfasis excepcional |
| Violeta principal | `#773AFB` | `primary` |
| Violeta secundario | `#8F64F4` | gradiente/acento |
| Borde lavanda | `#DFDDED` | `border-border` |
| Texto secundario | `#5F6F8C` | `text-muted-foreground` |

El gradiente oficial es `#773AFB → #8F64F4` mediante `brand-gradient`. Verde, ámbar, rojo y azul se reservan para éxito, advertencia, error e información; nunca sustituyen el violeta de marca.

**Contraste (verificado 2026-08-28, `docs/operations/ANALISIS_CALIDAD_2026-08-28.md` §5)**: `#8F64F4` sobre blanco da 3.96:1 — pasa el umbral WCAG 2.1 de texto grande (≥3:1) pero NO el de texto normal (4.5:1). Es seguro como se usa hoy (fondos/gradientes), pero **no usar `#8F64F4` como color de texto de cuerpo normal** sobre blanco; para texto usar `#773AFB` (violeta principal) o `#071D4F`/`#000B3A` (navy), que sí cumplen AA.

## Tipografía y marca

- Montserrat 600–800 (`font-display`): títulos y encabezados.
- Inter 400–600 (`font-sans`): contenido, tablas, formularios y controles.
- Barlow Condensed 700–800 (`font-wordmark`): únicamente `BrandWordmark` y `BrandMonogram`.
- Las fuentes se empaquetan con `@fontsource`; no se cargan Google Fonts ni recursos tipográficos externos.
- El nombre visible es `SimpliaLeads`, sin símbolo `$`. `Simplia` usa navy y `Leads` violeta.

## Componentes obligatorios

- `BrandWordmark` / `BrandMonogram`: identidad compartida en shells.
- `BrandPattern`: puntos, arco o esquina solo en acceso público, onboarding, encabezados relevantes y estados vacíos.
- `PageHeader`: título, contexto y acciones de ruta.
- `StatusBadge`: estados semánticos consistentes.
- `EmptyState`: vacíos con acción y jerarquía accesible.
- Primitivas de `src/components/ui`: botones, inputs, tabs, tarjetas, tablas, diálogos, sheets, toasts y skeletons. No recrear controles equivalentes dentro de un feature.

## Reglas de composición

1. Usar el ancho disponible con un límite legible (`max-w-[1600px]` o `max-w-[1800px]`) y padding responsive; nunca fijar un lienzo que provoque franjas u overflow horizontal.
2. Controles táctiles de al menos 44 px y foco violeta visible.
3. Tarjetas y diálogos con radio de 16–20 px, borde lavanda y sombras suaves; controles con 10–12 px.
4. En datos densos mantener títulos de 24–32 px, tarjetas de 18–20 px, contenido de 14–16 px y tablas de 13–14 px.
5. Tabs y tablas deben permitir scroll horizontal contenido en móvil, sin ensanchar el documento.
6. Gráficos usan navy, azul, violeta y lavanda. Estados críticos conservan su color semántico y siempre incluyen etiqueta, icono o texto; nunca dependen solo del color.
7. Respetar `prefers-reduced-motion`, navegación por teclado, labels, contraste WCAG AA y estados hover/focus/disabled/loading/error.

## Rutas verificadas

- Público: `/login`, `/forgot-password`, `/reset-password`, `/checkout`, `/checkout/status*`, `/register*`, `/terminos`.
- Cliente: dashboard (nueve vistas), `/ayuda`, `/ajustes/*`, `/asistente-de-ventas`, `/integraciones`, `/campanas` y bloqueos de acceso.
- Operación: `/onboarding-bre*`, `/admin` y view-as.

## Checklist para cambios futuros

- [ ] Usar tokens semánticos; no introducir colores de marca ad hoc.
- [ ] Reutilizar componentes compartidos y wordmark oficial.
- [ ] Verificar 1920×1080, 1440×900, 1024×768 y 390×844 sin overflow horizontal.
- [ ] Cubrir normal, vacío, loading, error, disabled, hover, focus, diálogo y contenido largo.
- [ ] Ejecutar `npm run check` y `npm run lint`.
- [ ] En correos, reutilizar `renderBrandEmail`, asignar un `templateId` estable y conservar salida HTML + texto plano.
- [ ] No introducir `#152252`, `#203885`, `#f8c630`, fuentes remotas ni CSS dependiente de un cliente de correo.
- [ ] Actualizar `docs/email/email-catalog.json` y regenerar evidencias/DOCX cuando cambie un asunto, cuerpo, CTA o disparador.
