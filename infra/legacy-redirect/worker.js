/**
 * Redirección permanente del dominio anterior de SimpliaLeads.
 *
 * POR QUÉ EXISTE: hasta el 2026-10-20 la app se servía en
 * `leads.simpliaconsulting.com`, y hay correos YA ENVIADOS a clientes cuyos
 * enlaces apuntan ahí. Apagar ese host rompería accesos reales, así que no se
 * borra — pero dejarlo sirviendo una segunda copia viva del producto confunde
 * (dos dominios, misma app). Este Worker resuelve las dos cosas: el enlace
 * viejo sigue funcionando y aterriza en el dominio actual.
 *
 * POR QUÉ UN WORKER APARTE Y NO UNA REGLA DE CLOUDFLARE: ninguno de los tokens
 * disponibles puede gestionar Redirect Rules ni Page Rules en esa zona. Y por
 * qué no meter este código dentro del Worker de la app: ese es de SOLO ASSETS
 * (sin `main`), así que hoy no ejecuta código en ninguna petición. Añadírselo
 * haría que TODAS las peticiones de TODOS los negocios pasaran por código
 * nuevo — riesgo desproporcionado para redirigir un host heredado.
 *
 * Conserva ruta y query. El fragmento (#...) no llega al servidor, pero el
 * navegador lo reaplica solo tras la redirección.
 */
const DESTINO = "https://simplialeads.com";

export default {
    fetch(request) {
        const url = new URL(request.url);
        // 301: la mudanza es definitiva. Ojo, los navegadores la cachean de
        // forma persistente — si algún día hubiera que volver a servir la app
        // en este host, no bastaría con revertir el Worker.
        return Response.redirect(`${DESTINO}${url.pathname}${url.search}`, 301);
    },
};
