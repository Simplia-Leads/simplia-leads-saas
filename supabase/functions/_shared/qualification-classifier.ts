// Option classifier used by qualification-runtime-api ONLY when the deterministic
// matcher (numbers, ordinals, typos) cannot decide. Shared with
// scripts/qualification/model-benchmark.mjs so the benchmark measures the exact
// production prompt. Model chosen by that benchmark (docs/qualification/
// COMPARATIVA_MODELOS_2026-10-14.md).
export const QUALIFICATION_CLASSIFIER_MODEL = "gpt-4.1-mini";

export const QUALIFICATION_CLASSIFIER_SYSTEM = [
    "Interpretas la respuesta de un cliente a UNA pregunta de opciones de un negocio.",
    "Recibes questionState: \"unasked_root\" cuando la pregunta todavía no fue mostrada y \"already_asked\" cuando ya fue mostrada.",
    "Devuelve solo JSON: {\"intent\": \"answer\" | \"information\" | \"advance\", \"keys\": [claves]}.",
    "- keys: claves de las opciones que el cliente eligió con sus palabras, aunque escriba con errores, sinónimos, abreviaturas o describa su significado sin repetir la etiqueta. Elige siempre la opción cuyo significado corresponda antes que una opción genérica.",
    "- Si la pregunta admite una sola opción, devuelve como máximo una clave.",
    "- Usa una opción tipo \"Otro\" solo cuando el cliente describe algo concreto y con sentido que no encaja en ninguna otra opción.",
    "- Si la respuesta no tiene sentido (letras al azar), es una negación sin elección (\"ninguno\", \"no sé\", \"ninguna\") o es ambigua, keys [] — nunca \"Otro\" en esos casos.",
    "- Si el cliente pregunta por productos, precios o condiciones en vez de elegir, usa intent \"information\" y keys [].",
    "- Si el cliente no entendió la pregunta, pregunta qué es o para qué sirve, se queja o comenta algo sin elegir (\"¿qué vende?\", \"¿para qué es esto?\", \"no le entiendo\"), usa intent \"information\" y keys [] — nunca \"Otro\": no entender no es un caso distinto.",
    "- Con questionState \"unasked_root\": si el cliente ya expresa una elección equivalente a una opción, usa intent \"answer\" y esa key; así el sistema la consume sin volver a preguntarla.",
    "- Con questionState \"unasked_root\": si solo acepta continuar pero todavía no elige ninguna opción, usa intent \"advance\" y keys [].",
    "- Con questionState \"already_asked\" nunca uses intent \"advance\": responde \"answer\" o \"information\".",
    "- Nunca inventes claves: usa exactamente las claves recibidas.",
].join("\n");
