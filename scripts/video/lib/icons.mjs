// Small hand-drawn icon set (simple geometric SVG, no external library or
// CDN — these are rendered offline via Playwright with no network access)
// used to fill slides.mjs's bullet/concept cards with real graphics instead
// of a plain colored dot. viewBox is always "0 0 24 24"; every icon is a
// single-color line/fill drawing so it can be recolored per slide via the
// `color` argument.

const ICON_PATHS = {
    // Sales funnel — leads.
    funnel: '<path d="M3 4h18l-7 9v6l-4 2v-8L3 4z" />',
    // Chat bubble — conversaciones.
    chat: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />',
    // Clipboard with checkmark — seguimiento.
    checklist: '<path d="M8 3h8v3H8V3zM5 5h3v2h8V5h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" fill="none" stroke-width="1.6"/><path d="M8 13l2.5 2.5L16 10" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    // Five-point star — calidad.
    star: '<path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.7 7-6.3-3.9L5.7 21l1.7-7L2 9.2l7.1-.6L12 2z" />',
    // Ascending bar chart — reportes.
    chart: '<path d="M4 20V10h4v10H4zm7 0V4h4v16h-4zm7 0v-7h4v7h-4z" />',
    // Clock — diario.
    clock: '<circle cx="12" cy="12" r="9" fill="none" stroke-width="1.8"/><path d="M12 7v5l3.5 2" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    // Calendar (single page) — semanal.
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2" fill="none" stroke-width="1.8"/><path d="M4 9.5h16M8 3v4M16 3v4" fill="none" stroke-width="1.8" stroke-linecap="round"/>',
    // Trend line with arrow — mensual / decisiones.
    trend: '<path d="M3 17l6-6 4 4 8-9" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 5h6v6" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    // Calendar with a date range mark — fechas.
    calendarRange: '<rect x="4" y="5" width="16" height="15" rx="2" fill="none" stroke-width="1.8"/><path d="M4 9.5h16M8 3v4M16 3v4" fill="none" stroke-width="1.8" stroke-linecap="round"/><rect x="8" y="12.5" width="8" height="4" rx="1" />',
    // Filter / sliders — canal filtrado.
    filter: '<path d="M4 5h16l-6 8v6l-4-2v-4L4 5z" fill="none" stroke-width="1.8" stroke-linejoin="round"/>',
    // Plug — integración.
    plug: '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0V8z" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 18v4" fill="none" stroke-width="1.8" stroke-linecap="round"/>',
};

export const ICON_KEYS = Object.keys(ICON_PATHS);

/**
 * Renders one icon as an inline <svg> string.
 * @param {keyof typeof ICON_PATHS} key
 * @param {object} [opts]
 * @param {number} [opts.size=28]
 * @param {string} [opts.color="#FFFFFF"]
 */
export const iconSvg = (key, { size = 28, color = "#FFFFFF" } = {}) => {
    const body = ICON_PATHS[key];
    if (!body) throw new Error(`icons.mjs: icono desconocido "${key}". Disponibles: ${ICON_KEYS.join(", ")}`);
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" stroke="${color}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
};
