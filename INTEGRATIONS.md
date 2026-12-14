# Integraciones de ISyPocket

Última revisión del código y del endpoint público el 12 de diciembre de 2026.

| Integración | Implementación | Evidencia de esta revisión |
| --- | --- | --- |
| Linq · One Text Away | [Adaptador](pocket-server/src/linq.mjs), [webhook](pocket-server/src/server.mjs) y [alta de suscripción](pocket-server/scripts/linq-subscribe.mjs) | La entrega por iMessage queda pendiente de una prueba real con un dispositivo autorizado. |
| Modelos compatibles con OpenAI | [Resolver de proveedores](pocket-server/src/llm_provider.mjs) | Proveedor principal configurable. Nebius queda como respaldo legado. |
| Luxor Agent Cloud | [Función de Vercel](site/api/sandbox-luxor.js) y [ejecutor](site/server/luxor-run.js) | Demo acotada de los 20 primos. La prueba con una cuenta real requiere configurar la clave y el contador. |
| Bubblewrap | [Sandbox público](pocket-server/src/public_sandbox.mjs) y [proxy de Vercel](site/api/sandbox-chat.js) | El endpoint público de estado respondió HTTP 200 y reportó Bubblewrap disponible. |
| Shelled AI | Integración pendiente | Las reglas piden evidencia de una función construida con Shelled y tres líneas privadas de feedback para el sponsor. |

## Linq

El servidor valida la firma Standard Webhooks antes de procesar `message.received`. El servicio de tareas deduplica por ID de evento y el adaptador devuelve el resultado por el mismo chat. Consulta la [guía del servidor](pocket-server/SETUP_GUIDE.md) y la [documentación de Linq](https://docs.linqapp.com).

## Modelos de lenguaje

Configura `POCKET_OPENAI_MODEL`, `POCKET_OPENAI_BASE_URL` y `POCKET_OPENAI_API_KEY` para usar tu proveedor preferido. Las claves y el permiso de gasto de Nebius por sí solos ya no lo activan. El respaldo legado requiere también `POCKET_LEGACY_PROVIDER=nebius`.

## Luxor Agent Cloud

Vercel inicia una VM por ejecución aprobada, escribe el ejemplo fijo de Python y devuelve la salida y el recibo. La VM se configura sin red entrante ni saliente, sin tailnet y sin almacenamiento compartido. Se cierra al terminar y tiene vencimiento de dos minutos como respaldo. La demo Luxor funciona de forma independiente del túnel y del chat de Bubblewrap.

Configura `LUXOR_API_KEY` y `POCKET_LUXOR_ENABLED=1` en Production del proyecto Vercel, junto con una base Upstash Redis conectada que exponga `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` (o sus equivalentes `KV_REST_API_URL` y `KV_REST_API_TOKEN`). El contador admite 25 reservas totales por defecto. Se puede elegir de 1 a 50 con `POCKET_LUXOR_MAX_RUNS`. No se reinicia con el despliegue. Cada reserva cuenta aunque falle la creación de la VM, y una solicitud repetida con la misma aprobación no abre otra VM.

Comprueba que el endpoint `GET /api/sandbox-luxor` indique disponibilidad antes de abrir el panel. El recibo **Resultado real de Luxor** se produce tras el cierre de la VM. Consulta [la documentación del SDK](https://luxor.ai/docs/sandbox/sdk) y [las reglas de Merry Shipmas](https://www.merryshipmas.com/rules).

## Shelled AI

El recibo de ISyPocket verifica una acción de la app. El feedback privado de Shelled se entrega al sponsor junto con evidencia de uso. Consulta las [reglas oficiales](https://www.merryshipmas.com/rules).

## Disponibilidad del sandbox público

Vercel consulta al host por la URL privada `POCKET_SANDBOX_UPSTREAM`. Un Quick Tunnel cambia de URL al recrearse y carece de SSE. El proxy usa respuestas JSON para esos hostnames, conservando la aprobación y los recibos. Con un origen compatible, el proxy transmite los pasos por SSE. Si se migra a un hostname fijo, actualizar el proxy de Vercel y la suscripción de Linq según corresponda. Consulta la [documentación de Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). Comprueba el sandbox en [su endpoint público de estado](https://isypocket.vercel.app/api/sandbox-status).

Para publicar este cambio, actualizar primero el servidor de ISyPocket y después Vercel. El estado nuevo devuelve `approvalVersion: 1` y el proxy usa `/api/public/workbench`. Comprobar el flujo público con una tarea de prueba, aprobar la escritura y la ejecución, y verificar el SHA-256 del archivo de evidencia. Validar el webhook de Linq por separado si cambia su URL.
