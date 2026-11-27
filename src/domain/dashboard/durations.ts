/**
 * Cómo se dice una duración en el producto. Vive en `domain/` porque es vocabulario de negocio que
 * pintan DOS pantallas —Operación y Seguimiento— y tiene que decir exactamente lo mismo en las dos:
 * una segunda copia es como empiezan a discrepar sobre los mismos segundos.
 *
 * `null` no es cero. Un promedio sin muestras es ausencia de dato, y mostrarlo como «0 s» afirmaría
 * que alguien respondió al instante.
 */
export const formatDuration = (seconds: number | null | undefined): string => {
    if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) return "Sin datos";
    const value = Number(seconds);
    if (value <= 0) return "0 s";
    if (value < 60) return `${Math.round(value)} s`;

    const minutes = Math.floor(value / 60);
    const remainingSeconds = Math.round(value % 60);
    // A partir de una hora, «180 min» obliga a dividir mentalmente. Una espera de horas es
    // justamente el caso que hay que leer de un vistazo.
    if (minutes >= 60) {
        const hours = Math.floor(minutes / 60);
        const remainingMinutes = minutes % 60;
        return remainingMinutes === 0 ? `${hours} h` : `${hours} h ${remainingMinutes} min`;
    }
    if (remainingSeconds === 0) return `${minutes} min`;
    return `${minutes} min ${remainingSeconds} s`;
};
