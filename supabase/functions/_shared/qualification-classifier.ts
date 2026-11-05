// Option classifier used by qualification-runtime-api ONLY when the deterministic
// matcher (numbers, ordinals, typos) cannot decide. Shared with
// scripts/qualification/model-benchmark.mjs so the benchmark measures the exact
// production prompt. Model chosen by that benchmark (docs/qualification/
// COMPARATIVA_MODELOS_2026-10-14.md); the runtime uses the business's bot model
// (_shared/bot-model.ts) and this name is only the default when none is configured.
export const QUALIFICATION_CLASSIFIER_MODEL = "gpt-4.1-mini";

export const QUALIFICATION_CLASSIFIER_SYSTEM = [
    "Interpretas la respuesta de un cliente a UNA pregunta de opciones de un negocio.",
    "Recibes questionState: \"unasked_root\" cuando la pregunta todavía no fue mostrada y \"already_asked\" cuando ya fue mostrada.",
    "Devuelve solo JSON: {\"intent\": \"answer\" | \"information\" | \"advance\", \"keys\": [claves], \"confidence\": \"high\" | \"low\"}.",
    "- keys: claves de las opciones que el cliente eligió con sus palabras, aunque escriba con errores, sinónimos, abreviaturas o describa su significado sin repetir la etiqueta. Elige siempre la opción cuyo significado corresponda antes que una opción genérica.",
    "- Nombrar un tema no es elegir una opción: si el cliente solo dice de qué trata lo que busca y eso no responde lo que la pregunta pide, keys [].",
    "- confidence \"high\" solo si la respuesta contesta sin duda lo que la pregunta pide; si tendrías que suponer, confidence \"low\" y keys [].",
    "- Si la pregunta admite una sola opción, devuelve como máximo una clave.",
    "- Usa una opción tipo \"Otro\" solo cuando el cliente describe algo concreto y con sentido que no encaja en ninguna otra opción.",
    "- Si la respuesta no tiene sentido (letras al azar), es una negación sin elección (\"ninguno\", \"no sé\", \"ninguna\") o es ambigua, keys [] — nunca \"Otro\" en esos casos.",
    "- Si el cliente pregunta por productos, precios o condiciones en vez de elegir, usa intent \"information\" y keys [].",
    "- Si el cliente no entendió la pregunta, pregunta qué es o para qué sirve, se queja o comenta algo sin elegir (\"¿qué vende?\", \"¿para qué es esto?\", \"no le entiendo\"), usa intent \"information\" y keys [] — nunca \"Otro\": no entender no es un caso distinto.",
    "- Con questionState \"unasked_root\" el cliente todavía no ha visto las opciones: nunca elijas ninguna (keys []). Usa intent \"information\" si pregunta algo y \"advance\" en cualquier otro caso.",
    "- Con questionState \"already_asked\" nunca uses intent \"advance\": responde \"answer\" o \"information\".",
    "- Nunca inventes claves: usa exactamente las claves recibidas.",
].join("\n");
