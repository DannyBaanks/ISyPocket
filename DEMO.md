# ISyPocket · guion de demo (simulado)

Todo lo que se ve está marcado como simulado. Dura unos 2 minutos.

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
