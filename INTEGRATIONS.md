# Integraciones de ISyPocket

Última revisión del código y del endpoint público el 12 de diciembre de 2026.

| Integración | Implementación | Evidencia de esta revisión |
| --- | --- | --- |
| Linq · One Text Away | [Adaptador](pocket-server/src/linq.mjs), [webhook](pocket-server/src/server.mjs) y [alta de suscripción](pocket-server/scripts/linq-subscribe.mjs) | La entrega por iMessage queda pendiente de una prueba real con un dispositivo autorizado. |
| Nebius Token Factory | [Resolver de proveedores](pocket-server/src/llm_provider.mjs) y [planificador](pocket-server/src/planner.mjs) | El sitio público reportó Adaption / qwen3.8-27b. Queda pendiente documentar una inferencia real con Token Factory. |
| Bubblewrap | [Sandbox público](pocket-server/src/public_sandbox.mjs) y [proxy de Vercel](site/api/sandbox-chat.js) | El endpoint público de estado respondió HTTP 200 y reportó Bubblewrap disponible. |
| Shelled AI | Integración pendiente | Las reglas piden evidencia de una función construida con Shelled y tres líneas privadas de feedback para el sponsor. |

## Linq

El servidor valida la firma Standard Webhooks antes de procesar `message.received`. El servicio de tareas deduplica por ID de evento y el adaptador devuelve el resultado por el mismo chat. Consulta la [guía del servidor](pocket-server/SETUP_GUIDE.md) y la [documentación de Linq](https://docs.linqapp.com).

## Nebius Token Factory

El proveedor usa la API compatible con OpenAI. Se selecciona con `NEBIUS_API_KEY`, `NEBIUS_MODEL` y `NEBIUS_ALLOW_SPEND=1`. El Power-Up pide que la app use modelos abiertos mediante Token Factory. El brief del challenge tiene precedencia sobre las reglas generales. Consulta el [evento](https://merryshipmas.com/), las [reglas oficiales](https://www.merryshipmas.com/rules) y la [documentación de Nebius](https://docs.tokenfactory.nebius.com/quickstart.md).

## Shelled AI

El recibo de ISyPocket verifica una acción de la app. El feedback privado de Shelled se entrega al sponsor junto con evidencia de uso. Consulta las [reglas oficiales](https://www.merryshipmas.com/rules).

## Disponibilidad del sandbox público

Vercel consulta al host por la URL privada `POCKET_SANDBOX_UPSTREAM`. Un Quick Tunnel cambia de URL al recrearse y carece de SSE. El proxy usa respuestas JSON para esos hostnames, conservando la aprobación y los recibos. Con un origen compatible, el proxy transmite los pasos por SSE. Si se migra a un hostname fijo, actualizar el proxy de Vercel y la suscripción de Linq según corresponda. Consulta la [documentación de Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). Comprueba el sandbox en [su endpoint público de estado](https://isypocket.vercel.app/api/sandbox-status).

Para publicar este cambio, actualizar primero el servidor de ISyPocket y después Vercel. El estado nuevo devuelve `approvalVersion: 1` y el proxy usa `/api/public/workbench`. Comprobar el flujo público con una tarea de prueba, aprobar la escritura y la ejecución, y verificar el SHA-256 del archivo de evidencia. Validar el webhook de Linq por separado si cambia su URL.
