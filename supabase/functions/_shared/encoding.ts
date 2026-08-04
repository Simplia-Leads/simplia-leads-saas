// `TextEncoder.encode` devuelve `Uint8Array<ArrayBufferLike>`, mientras que las
// APIs de `crypto.subtle` piden `BufferSource` (= `ArrayBufferView<ArrayBuffer>`).
// En runtime es exactamente el mismo dato; la incompatibilidad apareció al
// volverse genérico `Uint8Array` en TypeScript 5.7. Se centraliza aquí para no
// repetir el mismo ajuste en cada sitio que firma o hashea.
export const encodeUtf8 = (value: string) => new TextEncoder().encode(value) as Uint8Array<ArrayBuffer>;
