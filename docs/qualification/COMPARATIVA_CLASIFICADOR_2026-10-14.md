# Comparativa de modelos — Prodeseg Test (2026-10-14)

> **Documento histórico de evaluación.** No es un inventario del runtime. El modelo vigente del bot y del clasificador es `gpt-4.1-mini`; consulte `docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md`.

Generado por `scripts/qualification/model-benchmark.mjs` con el prompt real renderizado y la misma disposición de mensajes de `BOT_BUILD_REQUEST`. Puntuación determinista (sin modelo juez): identidad, trato de usted, plantillas indebidas, precios fuera del catálogo, cierre con pregunta cuando se prohíbe, ofrecer agenda tras derivar, confirmar reservas no autorizadas y longitud.

| Modelo | Fallos asistente | Clasificador | Llamadas | Tokens entrada (cacheados) | Tokens salida (razonamiento) | Costo real |
|---|---|---|---|---|---|---|
| `gpt-4.1-mini` | 0 | 25/25 | 25 | 8788 (0) | 260 (0) | $0.0039 |
| `gpt-4.1-nano` | 0 | 6/25 | 25 | 8788 (0) | 349 (0) | $0.0010 |
| `gpt-5.4-nano` | 0 | 20/25 | 25 | 8763 (0) | 759 (295) | $0.0027 |
| `gpt-5.4-mini` | 0 | 25/25 | 25 | 8763 (0) | 1013 (453) | $0.0111 |

Costo total de la comparación: **$0.0188**.

## Respuestas del asistente lado a lado

## Clasificador de opciones (fallos)

- **gpt-4.1-mini**: sin fallos
- **gpt-4.1-nano**: «carro» esperado ["o0"] obtuvo ["Vehicular"] (answer); «mi auto» esperado ["o0"] obtuvo ["Vehicular"] (answer); «la moto» esperado ["o0"] obtuvo ["Vehicular"] (answer); «algo para enfermedades» esperado ["o1"] obtuvo ["Médico"] (answer); «seguro de gastos médicos» esperado ["o1"] obtuvo ["Médico"] (answer); «para mi casa» esperado ["o3"] obtuvo ["Hogar"] (answer); «departamento» esperado ["o3"] obtuvo ["Hogar"] (answer); «por si me muero» esperado ["o2"] obtuvo ["De Vida"] (answer); «si me caigo trabajando» esperado ["o4"] obtuvo ["Accidentes Personales"] (answer); «apuestas» esperado ["o5"] obtuvo [] (answer); «seguro de viaje» esperado ["o5"] obtuvo ["o2"] (answer); «mascota» esperado ["o5"] obtuvo ["Otro"] (answer); «qué cubre el de hogar» esperado [] obtuvo ["Hogar"] (answer); «solo yo» esperado ["w0"] obtuvo ["Para mí"] (answer); «yo y mi esposa» esperado ["w1"] obtuvo ["Para mí y mi cónyuge"] (answer); «con mis hijos» esperado ["w2"] obtuvo ["Para mí y mi familia"] (answer); «toda la familia» esperado ["w2"] obtuvo ["Para mí y mi familia"] (answer); «para mi mamá» esperado ["w3"] obtuvo ["Para mí"] (answer); «para mi empresa» esperado ["w3"] obtuvo ["Para mí"] (answer)
- **gpt-5.4-nano**: «apuestas» esperado ["o5"] obtuvo [] (answer); «seguro de viaje» esperado ["o5"] obtuvo ["o1"] (answer); «no sé» esperado [] obtuvo [] (information); «qué cubre el de hogar» esperado [] obtuvo ["o3"] (answer); «para mi mamá» esperado ["w3"] obtuvo ["w2"] (answer)
- **gpt-5.4-mini**: sin fallos
