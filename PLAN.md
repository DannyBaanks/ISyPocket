# PLAN — ISyPocket (Merry Shipmas, 12–19 dic 2026)

> **ISyPocket — tu agente personal, a un mensaje de distancia.**
> Le escribes por iMessage (vía Linq) una tarea concreta; ISyPocket la propone, tú la apruebas en tu iPhone y recibes un recibo verificable. No es otro chat de IA ni un agente con acceso libre.

Fuente del alcance: el compose `isypocket-merry-shipmas-duet-compose-20261212` (propuesta) y el encargo de Danny del 2026-12-12. Lo que no esté aquí no está comprometido.

## Inventario de la app fuente (G0)

- **Stack:** iOS nativo SwiftUI (iOS 16.4+), definido en `project.yml` (XcodeGen). Núcleo estático `IysCodeMovilCore` = todo `Sources/`; app = `App/`. Dependencias binarias `llama.xcframework` e `idevice.xcframework` (no versionadas, se generan con `scripts/`).
- **Tamaño:** `Sources/` ≈ 45 k líneas Swift; `Sources/UI` ≈ 19 k líneas en 36 vistas. 39 archivos de tests en `Tests/`, 1 UITest.
- **Capacidades que se conservan:** chat con agentes; modelos locales GUS (`llama.cpp`); proveedores en la nube (NVIDIA, xAI, OpenAI, Gemini, OpenRouter, ChatGPT OAuth); constructor de agentes `.isyagent.json`; Python embebido (`pocketpy`); herramientas L0/L1; aprender acción por demostración; llavero con Face ID; adjuntos y dictado; control local del iPhone por WDA; ISyMCP por Tailscale; Google Workspace.
- **Autorización existente que reutilizamos:** aprobación por herramienta, aprobación acotada por secuencia WDA, y la regla de que nada que toque `{{secret:...}}` se aprueba solo (`SessionApprovalTests`, `SequenceApprovalTests`).
- **Build en Linux:** el SDK Darwin de Swift (`~/.swiftpm/swift-sdks/darwin.artifactbundle`, slim) y `xtool` están instalados. El IPA completo depende de insumos de CI fijados (`scripts/xtool/prepare.py`) que se descargan de GitHub; no se usó en G0.
- **Otros:** `web/` es un panel React+Vite que corre en `127.0.0.1`; `android/` es la app Kotlin; `Bridge/` es el puente Node con la compu.

## Decisiones de diseño

1. **Mismo stack, capa nueva.** La interfaz de consumidor vive en `Sources/Pocket/`, en SwiftUI puro, sin depender de las vistas viejas. El núcleo no se reescribe.
2. **Las capacidades siguen ahí.** Ajustes → *Modo avanzado* abre el shell original de iSyCode, con todo lo de arriba. Para que no se vea como otra app, se añade el tema `pocket` (carbón/marfil + jade) al sistema de temas existente.
3. **Datos simulados, marcados.** Mientras no haya Linq/Nebius/dispositivo real, la interfaz lee de `MockPocketDataSource` y muestra la etiqueta **"Datos de demostración"** en cada pantalla. Nunca dice "Conectado" sin una conexión real.
4. **Vista previa reproducible en Linux.** SwiftUI no se puede renderizar en Linux, así que `preview/` es un espejo HTML de las mismas pantallas, con los mismos tokens y los mismos fixtures (`preview/fixtures.json`), y un script que saca capturas con Chromium. Las vistas SwiftUI se verifican con `swiftc -typecheck` contra el SDK de iOS.

## Gates

| Gate | Contenido | Estado |
|---|---|---|
| G0 | Inventario, copia aislada, baseline, lectura de playbooks de sponsors | Hecho 2026-12-12 |
| G1 | UX de consumidor: Inicio, Actividad, Dispositivos, Permisos, Ajustes + estados vacío/cargando/sin conexión/error/denegado/requiere aprobación; accesibilidad | Hecho 2026-12-12 (con datos de demo) |
| G2 | Rebanada vertical con fixtures: adaptador Linq (firma Standard Webhooks, idempotencia por `event_id`), servicio de tareas, planificador Nebius con catálogo cerrado de acciones (mock por defecto), adaptador de acciones aprobadas | Hecho con mocks: `pocket-server/` (Node sin dependencias), 19 pruebas en verde, `npm run demo`. Falta: Linq/Nebius reales, adaptador real del iPhone, persistencia, conectar la app a `/api/*` |
| G3 | Casos de prueba del compose, guion de demo, `REPORT.md` con DEMONSTRATED / NOT_DEMONSTRATED / BLOCKED | Hecho para la parte simulada: `REPORT.md` y `DEMO.md`; los casos del compose son pruebas en `pocket-server/test/` |

## Fuera de alcance sin permiso explícito de Danny

Crear cuentas (Linq sandbox, Nebius, Shelled), usar credenciales o gastar créditos; instalar en cualquier teléfono; publicar el repo o hacer push; tocar ISyMarket o el repo original; exponer WDA fuera de `127.0.0.1`; automatizar compras, mensajes a terceros, inicios de sesión o cambios de seguridad.

## Rollback

ISyPocket es una carpeta aparte sin remotos. Borrarla o volver a `3863d60` deja todo como estaba; el repo original no se tocó.

## Notas de G1 (2026-12-12)

- `Sources/Pocket/` pasa `swiftc -typecheck` contra iPhoneOS 27.3 SDK (`scripts/pocket-typecheck.sh`).
- `pocket-app/` compila con xtool a un IPA arm64 sin firmar (`dev.isypocket.app`, iOS 16.4+). No se instaló en ningún dispositivo.
- La app completa (`App/IysCodeMovilApp.swift`) ahora abre ISyPocket y deja *Modo avanzado* para iSyCode. **No verificado por compilación**: el núcleo necesita los insumos fijados de llama/idevice que no se copiaron.
- Pendiente de decidir con Danny: idioma de la interfaz para la demo (hoy en español), y si la app completa cambia su bundle ID a `dev.isypocket.*` (afecta CI, esquemas de URL y sesiones en segundo plano).
- Las capturas del README de CI (`--readme-screenshot`) ahora caen en ISyPocket salvo la de conexión; no hay CI en este repo.
