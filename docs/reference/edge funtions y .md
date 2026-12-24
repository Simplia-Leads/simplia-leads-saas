Para cada negocio y esas cosas se seta esto y tiene que poner

OPENAI\_API\_KEY

CHATWOOT\_WEBHOOK\_SECRET (este no se pide al usuario, este se conecta a través de la api token de chattow que ingreso el usuario y se crea en <https://ovibbweeoxpqflbtzazx.supabase.co/functions/v1/chatwoot-label-webhook> pero nose si esta url toca cambar o que cosas y así porque ahora es por cada negocio esto pues)

CHATWOOT\_API\_TOKEN

CHATWOOT\_ACCOUNT\_ID

VITE\_CHATWOOT\_API\_TOKEN

VITE\_CHATWOOT\_ACCOUNT\_ID



Nosotros nos hacemos cargo para todos los negocios

RESEND\_API\_KEY = <retirada: revocar en Resend>  (este valor siempre es)

RESEND\_FROM\_EMAIL="Quski Oro <reportes@simpliaconsulting.com>"  (siempre va reportes@simpliaconsulting.com  simpliaconsulting, lu único que cambia es el nombre del incio dependiendo el nombre que puso del negocio)

OPENAI\_REPORT\_REASONING\_EFFORT

OPENAI\_REPORT\_MODEL

CHATWOOT\_BASE\_URL (este valor siempre es https://app.chatwoot.com)

VITE\_CHATWOOT\_BASE\_URL  (este valor siempre es https://app.chatwoot.com)



E lo que tengo en mi .env de que creería yo que también debe de estr en otro lado porque cada negocio tiene diferente datos excepto la conexión de supabase porque claramente se tiene ahí mismo 

\# Supabase Configuration

VITE\_SUPABASE\_URL=https:// hnvnkzbybdsgjfgugfce.supabase.co  (para siempre porque se tiene en este cuando claramente es enviroment de production)

VITE\_SUPABASE\_ANON\_KEY= <retirada: llave anon de un proyecto viejo> (para siempre porque se tiene en este cuando claramente es enviroment de production)

\# Chatwoot Configuration

VITE\_CHATWOOT\_BASE\_URL=https://app.chatwoot.com (ste si que es para todos los negocios, para siempre para cada negocio y además no depende del envroment ya sea prod, stage etc)

VITE\_CHATWOOT\_API\_TOKEN=<retirado: regenerar el token de la cuenta 145283>   (este si que cambia por cada negocio)

VITE\_CHATWOOT\_ACCOUNT\_ID=145283   (este igual cambia por cada negocio)









Que se tiene para el negocio

OPENAI\_API\_KEY = <retirada: revocar en platform.openai.com> 


