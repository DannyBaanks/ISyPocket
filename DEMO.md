# ISyPocket · guion de demo (simulado)

Este primer recorrido es simulado y dura unos dos minutos. Para la web, consulta la [guía de la demo v3](site/GUIA.md).

1. **Ver el diseño**: abre `docs/pocket/screenshots/gallery.png`, o sirve `preview/` y abre `index.html?screen=home` (también `approvals`, `activity`, `receipt`, `devices`, `settings`; `&theme=dark`; `&state=loading|offline|empty|error`).
2. **El flujo de punta a punta**:
   ```bash
   cd pocket-server && npm run demo
   ```
   Se ve: el iMessage "Crea una nota…", el reintento de Linq que se ignora, la tarjeta de permiso en la app, la aprobación, el recibo `DEMO-xxxx` y la respuesta por iMessage. Luego "Manda 500 pesos…" se niega porque no está en el catálogo.
3. **La garantía**: `npm test` muestra las 20 reglas en verde (nada corre sin tu OK, el OK sirve una sola vez y vence, nada se marca hecho sin evidencia).
4. **La app contra el servidor**: `scripts/pocket-linux-check.sh` corre el código Swift de la app contra el servidor local y muestra cada paso en verde.
5. **El paquete iOS**: `cd pocket-app && xtool dev build -c release --ipa` genera `xtool/ISyPocket.ipa` en Linux. No se instala sin tu sí.

Mensaje para el jurado: ISyPocket es ISyCode Mobile para personas no técnicas. Escribes por iMessage, el iPhone propone una acción de una lista cerrada, tú la apruebas una vez en la app y recibes un recibo.

## Video para Merry Shipmas · 60 segundos

| Tiempo | Toma |
| --- | --- |
| 00–15 s | Envía una solicitud inocua desde un iPhone de prueba autorizado y muestra la respuesta recibida por Linq. Para una grabación con el simulador, etiqueta la toma como simulada. |
| 15–40 s | Abre el chat web, pide generar `primos.py`, aprueba la escritura, abre el archivo en `/workspace` y aprueba la ejecución. Muestra la salida y el recibo. |
| 40–60 s | Abre el recibo `PKT-…` y su SHA-256. Cierra con el README y los enlaces al webhook, al proveedor y a Bubblewrap. |

El recibo web descarga los bytes de la evidencia como JSON. Calcula su SHA-256 y compáralo con el valor visible en el chat. El resultado de la acción aparece en el campo `result`.

## Demo web para el jurado

La ruta `/?lang=en#sandbox-vivo` abre el recorrido en inglés. En **Start here**, elige **Watch a recorded run** para recorrer la solicitud, el plan, las aprobaciones y el recibo con el host desconectado. La opción de Luxor comprueba su disponibilidad por separado.

La grabación se capturó con el servicio local de ISyPocket, un plan preparado y Bubblewrap real. La [captura](site/src/data/recorded-primes.json) conserva el script, la salida y el recibo. El botón de descarga entrega los bytes originales de la evidencia.
