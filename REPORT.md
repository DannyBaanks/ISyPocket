# ISyPocket · Merry Shipmas report (estado al 12 dic 2026)

Base: ISyCode Mobile `3863d60a` (ver `BASELINE.md`). Todo lo de abajo es local; nada se instaló en un teléfono ni se usó ninguna cuenta.

## DEMONSTRATED

- **Nueva interfaz (G1)**: capa SwiftUI propia en `Sources/Pocket/` (Inicio, Actividad con recibos, Permisos con cuenta atrás, Dispositivos, Ajustes), modo claro/oscuro, Dynamic Type, objetivos de 44 pt. Typecheck contra el SDK de iOS 16.4 (`scripts/pocket-typecheck.sh`) y `.ipa` arm64 generado con xtool en Linux (`pocket-app/`). Capturas en `docs/pocket/screenshots/` desde la vista previa web espejo (`preview/`).
- **Rebanada G2 con mocks** (`pocket-server/`, `npm test` → 19/19, `npm run demo`):
  - firma Standard Webhooks de Linq: válida, cuerpo alterado, secreto equivocado, fuera de tiempo, sin cabeceras;
  - evento duplicado se atiende una vez;
  - remitente no vinculado, iPhone ajeno;
  - acción fuera del catálogo se niega sin pedir permiso;
  - permiso de un solo uso, vencido, de otro usuario, rechazado por la persona;
  - iPhone sin conexión: queda en cola y se reintenta;
  - fallo del equipo o del proveedor: nunca se marca "completado" sin evidencia;
  - límite por remitente;
  - el registro y la vista de la app no guardan el texto del mensaje, el número ni el chat;
  - E2E por HTTP en 127.0.0.1: webhook firmado → API de la app → aprobación → recibo `DEMO-xxxx`;
  - pedido escrito en la app → misma regla de permiso → recibo.
- **La app habla con el servidor**: `PocketHTTPDataSource` (Swift) se compila para Linux y corre contra `pocket-server` real en 127.0.0.1 (`scripts/pocket-linux-check.sh`, 10/10): carga el estado, envía un pedido, aprueba una vez, recibe el recibo, el segundo OK se rechaza y un pedido fuera del catálogo vuelve con motivo. El mismo código pasa el typecheck de iOS y entra en el `.ipa` de xtool.

## NOT_DEMONSTRATED

- La app completa (target `IysCodeMovil` con la entrada nueva en `App/IysCodeMovilApp.swift`) no se compiló: necesita `llama.xcframework` e `idevice.xcframework`, que no están versionados.
- En el iPhone, la app usa datos de demo salvo que se le den `ISYPOCKET_SERVER` e `ISYPOCKET_TOKEN`; no se probó en un teléfono porque el servidor escucha solo en 127.0.0.1 y no se instaló nada.
- Sin persistencia: el servidor guarda todo en memoria.
- Sin adaptador real del iPhone (solo `SimulatedDevice`).
- Nada corrió en un iPhone ni en un simulador.

## BLOCKED (esperan a Daniel)

- **Linq real**: necesita cuenta/sandbox y número; no se creó nada.
- **Nebius real**: `NebiusPlanner` está listo pero apagado sin clave y sin `allowSpend: true`; no se gastó crédito.
- **Shelled AI**: no hay documentación pública de API; falta el playbook/acceso.
- Idioma de la demo (hoy en español) y si la app completa cambia su bundle ID a `dev.isypocket.*`.
