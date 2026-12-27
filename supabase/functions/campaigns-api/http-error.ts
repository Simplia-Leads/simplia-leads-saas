// Error con código HTTP de campaigns-api: el enrutador lo devuelve tal cual al
// navegador (con su mensaje en español) en vez de un 500 genérico.
// `code` (opcional) viaja en el JSON para que la pantalla decida sin leer el texto: «Enviar plantilla» lo usa para
// saber si la plantilla seguro no salió (`template_not_sent`) o si Meta no confirmó (`template_delivery_unknown`).
export class HttpError extends Error {
    status: number;
    code?: string;
    constructor(status: number, message: string, code?: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
