# INTEGRATIONS — uso real vs. mock

Estado al 2026-12-12. Solo se leyó documentación pública. **No se creó ninguna cuenta, no se usó ninguna credencial ni se gastó ningún crédito.**

| Sponsor | Rol en ISyPocket | Estado |
|---|---|---|
| Linq (Main: One Text Away) | Canal iMessage de entrada y salida | LISTO PARA REAL — `LinqSender` y `linq-subscribe.mjs`; falta que Danny lo arranque con su clave |
| Nebius Token Factory (Power-Up) | Interpreta el mensaje y elige una acción del catálogo | MOCK — falta API key |
| Shelled AI (Power-Up) | Propuesta: componente Activity/Task Receipt | BLOCKED — no hay docs públicas de API |

## Linq

Fuente: https://linqapp.com/hackathon y https://docs.linqapp.com (guías de webhooks y eventos).

- **Acceso:** cuenta sandbox en el dashboard de Linq; entrega API key y un número Linq. *Requiere que Danny la cree.*
- **Reglas del sandbox:** el usuario escribe primero (inbound-first); el primer mensaje de salida en un chat nuevo no puede llevar links, `reply_to` ni efectos; hasta 100 contactos; el número vive 7 días. Conviene crear la cuenta cerca de la fecha de demo.
- **Evento de entrada:** `message.received`. En `webhook_version` 2026-02-03: `event_id` y `created_at` arriba; `data.chat.id`, `data.sender_handle`, `data.parts[]` (`type: "text"`, `value`).
- **Firma:** Standard Webhooks. Headers `webhook-id`, `webhook-timestamp`, `webhook-signature` (`v1,<base64>`). HMAC-SHA256 sobre `{webhook-id}.{webhook-timestamp}.{cuerpo crudo}` con el secreto sin el prefijo `whsec_`, decodificado de base64. Rechazar timestamps de más de 5 minutos; comparar en tiempo constante.
- **Entrega:** al menos una vez; timeout 10 s; reintentos con backoff hasta 1 h. Deduplicar por `event_id` (los reintentos traen firma nueva, no deduplicar por bytes).
- **Envío:** `POST https://api.linqapp.com/api/partner/v3/chats/{chatId}/messages`, `Authorization: Bearer <key>`, cuerpo `{"message":{"parts":[{"type":"text","value":"..."}]}}` (referencia de API, método send).
- **Webhook:** `POST .../v3/webhook-subscriptions` con `target_url` HTTPS y `subscribed_events: ["message.received"]`; devuelve `signing_secret` una sola vez.
- **Cómo se usa la clave:** la pone Danny en `pocket-server/.linq.env` (ignorado por git, modo 600). Ni el código ni los logs la imprimen.

## Nebius Token Factory

Fuente: https://docs.tokenfactory.nebius.com/quickstart.md

- API compatible con OpenAI en `https://api.tokenfactory.nebius.com/v1/`, con `Authorization: Bearer $NEBIUS_API_KEY`.
- Uso previsto: un solo llamado por mensaje, con presupuesto de tokens fijo, que devuelve una acción tipada de un catálogo cerrado. El modelo nunca recibe shell ni acceso libre al dispositivo.
- **Pendiente:** confirmar qué modelos soportan tool calling o salida JSON estructurada; elegir modelo; key de Danny.

## Shelled AI

- Lo único público que encontré es una ficha de startup (Shelled AI, de WebASI) que lo describe como plataforma de orquestación de agentes, sin documentación de API.
- **Necesito de Danny:** el playbook del sponsor en Merry Shipmas (qué cuenta como uso válido) y el acceso. Sin eso no se integra ni se afirma uso.

## Evento

- Merry Shipmas (NERDCONF), 12–20 dic 2026 según su ficha en Get on Board; premios en créditos Nebius y OpenAI. La ficha no publica reglas de entrega ni política sobre código previo: hay que leerlas en la página del evento antes de entregar. Por eso `BASELINE.md` separa lo preexistente del delta.
