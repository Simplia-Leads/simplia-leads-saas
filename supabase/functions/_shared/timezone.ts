/* eslint-disable @typescript-eslint/no-explicit-any */
// Shared IANA timezone resolution: used by onboarding-bre-api (per-location
// appointment timezone, with country-inference fallback) and by
// archive-onboarding-live-data (business-level timezone, called with
// location = null so it falls straight through to the country inference).

const normalizeTimezoneLookupText = (value: unknown) => String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const isValidIanaTimezone = (value: unknown) => {
    const timezone = String(value || "").trim();
    if (!timezone) return false;
    try {
        Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
        return true;
    } catch {
        return false;
    }
};

const timezoneHints: Array<{ timezone: string; terms: string[] }> = [
    { timezone: "America/Guayaquil", terms: ["ecuador", "quito", "guayaquil", "cuenca", "santo domingo", "sangolqui", "tumbaco", "pichincha"] },
    { timezone: "Europe/Madrid", terms: ["espana", "españa", "madrid", "barcelona", "valencia", "sevilla", "zaragoza"] },
    { timezone: "Europe/London", terms: ["reino unido", "united kingdom", "london", "londres", "england"] },
    { timezone: "America/New_York", terms: ["new york", "nueva york", "miami", "florida", "washington", "boston"] },
    { timezone: "America/Chicago", terms: ["chicago", "texas", "houston", "dallas"] },
    { timezone: "America/Denver", terms: ["denver", "colorado", "phoenix", "arizona"] },
    { timezone: "America/Los_Angeles", terms: ["los angeles", "san francisco", "california", "seattle", "las vegas"] },
    { timezone: "America/Mexico_City", terms: ["mexico", "ciudad de mexico", "cdmx", "guadalajara", "monterrey"] },
    { timezone: "America/Bogota", terms: ["colombia", "bogota", "medellin", "cali"] },
    { timezone: "America/Lima", terms: ["peru", "lima", "arequipa"] },
    { timezone: "America/Santiago", terms: ["chile", "santiago"] },
    { timezone: "America/Argentina/Buenos_Aires", terms: ["argentina", "buenos aires", "cordoba"] },
    { timezone: "America/Panama", terms: ["panama"] },
    { timezone: "America/Costa_Rica", terms: ["costa rica", "san jose"] },
    { timezone: "America/Santo_Domingo", terms: ["republica dominicana", "santo domingo"] },
];

const resolveAppointmentTimezone = (location: any, contextFields: any[] = [], fallbackTimezone = "America/Guayaquil") => {
    const explicit = String(location?.appointment_timezone || location?.appointmentTimezone || "").trim();
    if (isValidIanaTimezone(explicit)) return explicit;
    const fallback = isValidIanaTimezone(fallbackTimezone) ? fallbackTimezone : "America/Guayaquil";
    const contextText = (contextFields || [])
        .map((field: any) => `${field?.key || ""} ${field?.value || ""}`)
        .join(" ");
    const haystack = normalizeTimezoneLookupText([
        location?.name,
        location?.address,
        location?.hours,
        location?.google_maps_url,
        location?.googleMapsUrl,
        contextText,
    ].filter(Boolean).join(" "));
    const match = timezoneHints.find((hint) => hint.terms.some((term) => haystack.includes(normalizeTimezoneLookupText(term))));
    return match?.timezone || fallback;
};

export { normalizeTimezoneLookupText, isValidIanaTimezone, timezoneHints, resolveAppointmentTimezone };
