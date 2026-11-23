// Error con código HTTP de campaigns-api: el enrutador lo devuelve tal cual al
// navegador (con su mensaje en español) en vez de un 500 genérico.
export class HttpError extends Error {
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}
