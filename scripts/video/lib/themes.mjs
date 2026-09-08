// Visual themes for the video pipeline: one shared Brand V2 identity, several
// distinct looks. A 26-video catalog rendered with a single slide template
// reads as one long video cut into pieces — each video picks a theme so it
// feels like its own piece while staying unmistakably SimpliaLeads (same
// wordmark, same violet, same navy, same type).
//
// A theme only decides palette + ambient motion. Layout (title/bullets/steps/
// chapter, see slides.mjs) is chosen per shot, independently — so a video can
// mix layouts inside one theme, which is what keeps a 5-minute explainer from
// feeling repetitive.

export const BRAND = {
    background: "#F5F5F8",
    surface: "#FFFFFF",
    navy: "#071D4F",
    navyDeep: "#000B3A",
    violet: "#773AFB",
    violetSecondary: "#8F64F4",
    border: "#DFDDED",
    muted: "#5F6F8C",
};

/**
 * Ambient (always-running) background motion. Kept separate from entrance
 * animations because it must never stop: a frame that finishes animating and
 * then sits still for 10s of narration reads as dead air — the exact review
 * note that killed the first version of this pipeline.
 */
const AMBIENTS = {
    // Light ground, two drifting blurred brand-color blobs. The original look.
    blobs: {
        css: `
  .bg-motion { position:absolute; inset:0; overflow:hidden; z-index:0; }
  .blob { position:absolute; border-radius:50%; filter: blur(70px); opacity:.5; }
  .blob-a { width:900px; height:900px; left:-220px; top:-260px; background: radial-gradient(circle, ${BRAND.violetSecondary}, transparent 70%); animation: floatA 9s ease-in-out infinite alternate; }
  .blob-b { width:820px; height:820px; right:-240px; bottom:-260px; background: radial-gradient(circle, ${BRAND.violet}, transparent 70%); animation: floatB 11s ease-in-out infinite alternate; }
  @keyframes floatA { from { transform: translate(0,0) scale(1); } to { transform: translate(70px,50px) scale(1.1); } }
  @keyframes floatB { from { transform: translate(0,0) scale(1); } to { transform: translate(-60px,-40px) scale(1.12); } }`,
        html: `<div class="bg-motion"><div class="blob blob-a"></div><div class="blob blob-b"></div></div>`,
    },
    // Light ground, slow-drifting cyan/teal blobs plus a faint dotted grid —
    // cooler and more "operational" than aurora's warm violet.
    signal: {
        css: `
  .bg-motion { position:absolute; inset:0; overflow:hidden; z-index:0; }
  .dots { position:absolute; inset:-10%; background-image: radial-gradient(${BRAND.navy}1A 2px, transparent 2px); background-size: 34px 34px; animation: dotsDrift 30s linear infinite; }
  .blob { position:absolute; border-radius:50%; filter: blur(80px); opacity:.42; }
  .blob-a { width:820px; height:820px; left:-200px; bottom:-220px; background: radial-gradient(circle, #2FD9C4, transparent 70%); animation: floatA 10s ease-in-out infinite alternate; }
  .blob-b { width:760px; height:760px; right:-220px; top:-240px; background: radial-gradient(circle, ${BRAND.violetSecondary}, transparent 70%); animation: floatB 12s ease-in-out infinite alternate; }
  @keyframes dotsDrift { from { transform: translate(0,0); } to { transform: translate(34px,34px); } }
  @keyframes floatA { from { transform: translate(0,0) scale(1); } to { transform: translate(60px,-40px) scale(1.12); } }
  @keyframes floatB { from { transform: translate(0,0) scale(1); } to { transform: translate(-50px,40px) scale(1.1); } }`,
        html: `<div class="bg-motion"><div class="dots"></div><div class="blob blob-a"></div><div class="blob blob-b"></div></div>`,
    },
    // Deep magenta-violet ground with a slow-pulsing radial core and drifting
    // sparks — more energetic, used for AI-assistant-flavored videos.
    pulse: {
        css: `
  .bg-motion { position:absolute; inset:0; overflow:hidden; z-index:0; }
  .core { position:absolute; left:50%; top:46%; width:1500px; height:1500px; margin:-750px 0 0 -750px; border-radius:50%;
          background: radial-gradient(circle, #C13AFB55, transparent 62%); animation: corePulse 5.5s ease-in-out infinite; }
  .spark { position:absolute; width:8px; height:8px; border-radius:50%; background:#FFFFFF; opacity:.55; animation: sparkDrift linear infinite; }
  @keyframes corePulse { 0%,100% { transform: scale(1); opacity:.75; } 50% { transform: scale(1.18); opacity:1; } }
  @keyframes sparkDrift { from { transform: translateY(0) scale(1); opacity:0; } 10% { opacity:.8; } to { transform: translateY(-620px) scale(.4); opacity:0; } }`,
        html: `<div class="bg-motion"><div class="core"></div>${Array.from({ length: 14 })
            .map((_, i) => {
                const left = (i * 137) % 100;
                const dur = (9 + (i % 5) * 2.1).toFixed(1);
                const delay = (i * 0.9).toFixed(1);
                return `<div class="spark" style="left:${left}%; bottom:-20px; animation-duration:${dur}s; animation-delay:${delay}s;"></div>`;
            })
            .join("")}</div>`,
    },
    // Deep navy ground, faint violet grid, a slow diagonal light sweep and a
    // breathing glow. Reads as "product / technical" rather than "welcome".
    grid: {
        css: `
  .bg-motion { position:absolute; inset:0; overflow:hidden; z-index:0; }
  .grid {
    position:absolute; inset:-40%;
    background-image: linear-gradient(${BRAND.violet}22 1px, transparent 1px), linear-gradient(90deg, ${BRAND.violet}22 1px, transparent 1px);
    background-size: 92px 92px;
    animation: gridDrift 26s linear infinite;
  }
  .glow { position:absolute; width:1250px; height:1250px; border-radius:50%; left:52%; top:-38%; filter: blur(110px); opacity:.42;
          background: radial-gradient(circle, ${BRAND.violet}, transparent 68%); animation: breathe 10s ease-in-out infinite alternate; }
  .glow-2 { position:absolute; width:900px; height:900px; border-radius:50%; left:-16%; bottom:-34%; filter: blur(120px); opacity:.34;
            background: radial-gradient(circle, ${BRAND.violetSecondary}, transparent 70%); animation: breathe 13s ease-in-out infinite alternate-reverse; }
  .sweep { position:absolute; top:-60%; left:-45%; width:52%; height:220%; transform: rotate(18deg); opacity:.16;
           background: linear-gradient(90deg, transparent, #FFFFFF, transparent); animation: sweepAcross 8.5s ease-in-out infinite; }
  @keyframes gridDrift { from { transform: translate(0,0); } to { transform: translate(92px,92px); } }
  @keyframes breathe { from { transform: scale(1); opacity:.34; } to { transform: scale(1.16); opacity:.5; } }
  @keyframes sweepAcross { 0% { left:-45%; } 55%,100% { left:135%; } }`,
        html: `<div class="bg-motion"><div class="grid"></div><div class="glow"></div><div class="glow-2"></div><div class="sweep"></div></div>`,
    },
};

/** Entrance keyframes shared by every layout, so a theme swap never loses an animation. */
export const ENTRANCE_KEYFRAMES = `
  @keyframes fadeInDown { from { opacity:0; transform: translateY(-26px); } to { opacity:1; transform: translateY(0); } }
  @keyframes fadeInUp { from { opacity:0; transform: translateY(26px); } to { opacity:1; transform: translateY(0); } }
  @keyframes slideInLeft { from { opacity:0; transform: translateX(-36px); } to { opacity:1; transform: translateX(0); } }
  @keyframes popIn { 0% { opacity:0; transform: scale(.72); } 62% { opacity:1; transform: scale(1.08); } 100% { opacity:1; transform: scale(1); } }
  @keyframes unmaskRight { from { opacity:0; clip-path: inset(0 100% 0 0); } to { opacity:1; clip-path: inset(0 0 0 0); } }
  @keyframes drawBar { from { width:0; } to { width:140px; } }
  @keyframes pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.35); } }
  @keyframes shine { 0% { background-position: 0% center; } 100% { background-position: 200% center; } }
  @keyframes cardLightUp {
    0% { opacity:.32; transform: translateX(24px) scale(.86); filter: grayscale(1); }
    60% { opacity:1; transform: translateX(-4px) scale(1.06); filter: grayscale(0); }
    100% { opacity:1; transform: translateX(0) scale(1); filter: grayscale(0); }
  }
  @keyframes floatIconSlow { from { transform: translate(0,0) rotate(0deg); } to { transform: translate(24px,-18px) rotate(6deg); } }
`;

export const THEMES = {
    // Video 1 (Bienvenida) — light, warm, welcoming. The approved pilot look.
    aurora: {
        key: "aurora",
        bg: BRAND.background,
        ink: BRAND.navy,
        inkStrong: BRAND.navyDeep,
        inkSoft: BRAND.muted,
        accent: BRAND.violet,
        accentAlt: BRAND.violetSecondary,
        onAccent: "#FFFFFF",
        cardBg: `linear-gradient(135deg, ${BRAND.violet}, ${BRAND.violetSecondary})`,
        railTrack: `${BRAND.violet}26`,
        wordmarkInk: BRAND.navy,
        ambient: AMBIENTS.blobs,
    },
    // Video 2 (Acceso y navegación) — deep navy "control room". Chosen for a
    // video built around real app footage: the dark slide beats make the light
    // app screens land harder when they cut in.
    spotlight: {
        key: "spotlight",
        bg: BRAND.navyDeep,
        ink: "#FFFFFF",
        inkStrong: "#FFFFFF",
        inkSoft: "#A9B6D4",
        accent: BRAND.violetSecondary,
        accentAlt: BRAND.violet,
        onAccent: "#FFFFFF",
        cardBg: `linear-gradient(135deg, ${BRAND.violet}, ${BRAND.violetSecondary})`,
        railTrack: "#FFFFFF1F",
        wordmarkInk: "#FFFFFF",
        ambient: AMBIENTS.grid,
    },
    // Onboarding / admin-operations videos (Facturación, Equipo, Campañas,
    // Canales) — light and cool, distinct from aurora's warm violet.
    signal: {
        key: "signal",
        bg: BRAND.background,
        ink: BRAND.navy,
        inkStrong: BRAND.navyDeep,
        inkSoft: BRAND.muted,
        accent: "#0E9C8A",
        accentAlt: "#2FD9C4",
        onAccent: "#FFFFFF",
        cardBg: "linear-gradient(135deg, #0E9C8A, #2FD9C4)",
        railTrack: "#0E9C8A26",
        wordmarkInk: BRAND.navy,
        ambient: AMBIENTS.signal,
    },
    // Asistente de Ventas / AI-flavored videos — deep magenta-violet, more
    // energetic than spotlight's cool navy.
    pulse: {
        key: "pulse",
        bg: "#1B0630",
        ink: "#FFFFFF",
        inkStrong: "#FFFFFF",
        inkSoft: "#D6B8F0",
        accent: "#C13AFB",
        accentAlt: BRAND.violetSecondary,
        onAccent: "#FFFFFF",
        cardBg: `linear-gradient(135deg, #C13AFB, ${BRAND.violetSecondary})`,
        railTrack: "#FFFFFF1F",
        wordmarkInk: "#FFFFFF",
        ambient: AMBIENTS.pulse,
    },
};

export const DEFAULT_THEME = "aurora";

export const getTheme = (key) => {
    const theme = THEMES[key ?? DEFAULT_THEME];
    if (!theme) throw new Error(`themes.mjs: tema desconocido "${key}". Disponibles: ${Object.keys(THEMES).join(", ")}`);
    return theme;
};
