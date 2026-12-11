# Auditoría de UI/UX y plan de reparación — iSyCode Móvil

Fecha: 2026-11-17. Versión probada: 0.5.2 (7), IPA compilado con xtool desde `main`.
Método: recorrí la app **en un iPhone real**, a través de WebDriverAgent (capturas + árbol de accesibilidad),
sin escribir datos, sin cambiar ajustes y sin enviar mensajes. Las capturas NO están en el repo porque muestran la cuenta y una
conversación privada; quedan en `~/Documents/isycode-ux-audit-2026-11-17/` (los nombres que se citan abajo son los de esos archivos).

**Alcance real:** Inicio, Conversaciones, Proyectos, Google (pestaña principal), Ajustes (casi completo) y la
pantalla de chat. NO vi: la pestaña Memoria, "Capacidades nativas del iPhone", el selector de modelo, la
hoja de proveedores, el onboarding, ni un flujo completo de primera vez. Lo que se cita de la hoja
"Conectar este equipo" viene de capturas que Danny compartió.

## 1. Errores (verificados en el teléfono)

| # | Gravedad | Qué pasa | Evidencia |
|---|---|---|---|
| B1 | Alta | Las pestañas **Conversaciones** y **Proyectos** muestran la misma pantalla (las sesiones de `sbx · sandbox`). Causa (`AppShellView.swift`, `ProjectsTabView`): la pestaña recuerda el proyecto abierto y enseña sus sesiones; la lista de proyectos solo se alcanza con el "<" de arriba, que no es evidente. | 03-tab-Conversaciones / 03-tab-Proyectos |
| B2 | Alta | La primera fila dice "Sin mensajes · 1 hr 23 min", pero al tocarla se abre una conversación con mensajes de hace un minuto. O la lista está desactualizada, o la fila abre otra sesión (la activa): no pude distinguir cuál de las dos; hay que reproducirlo con una prueba. | 03-tab-Conversaciones vs 05-chat-empty |
| B3 | Alta | La vista previa de una sesión muestra salida cruda de una herramienta: `Tapped StaticText "Abre la ap…"`. Causa verificada: `Persistence.swift:244` toma el contenido del último mensaje (`lastMsg?.content.prefix(100)`) sin mirar su rol, así que un resultado de herramienta puede ser la vista previa. | 03-tab-Conversaciones |
| B4 | Media | El texto del asistente pierde saltos de línea y listas: los párrafos se pegan (`…sandboxQue la calculadora…`, `…Bloqueado: No…`). El Markdown no se renderiza como bloques. | 05-chat-empty |
| B5 | Media | Las herramientas `iphone_*` salen como "Consultando archivos · true/false" y con el nombre crudo ("Iphone Status"). | capturas del chat de Danny |
| B6 | Media | Las sesiones nunca se titulan: todas dicen "Nueva conversación", con el mismo punto rojo. | 03-tab-Conversaciones |
| B7 | Media | Accesibilidad: etiquetas en inglés o con nombres de símbolo: "Up" (enviar), "Attachements" (mal escrito), "Grid View", `rectangle.portrait.and.arrow.right`. Un lector de pantalla no se entiende. | árbol de accesibilidad del chat |
| B8 | Baja | Idiomas mezclados: "Verificado 1 hour ago", "1 hr, 23 min", el chip `build`, mensajes de error en inglés ("Invalid pairing link: Missing required fields…"). | 02-home-top, 03-tab-Conversaciones |
| B9 | Baja | La salida larga de una herramienta se corta sin decir cuánto falta (la lista de apps). | chat de Danny |
| B10 | Baja | El texto de conexión no coincide con lo que funciona: Ajustes habla de "PIN de seis dígitos" y "Código de emparejamiento", pero el flujo que se usa es un enlace `isysandbox://`, que no se menciona. | 03-tab-Ajustes / 04-ajustes-2 |

## 2. Complejidad para quien no es técnico

| # | Problema | Dónde |
|---|---|---|
| C1 | **Jerga a la vista:** sandbox, `sbx`, GUS, OAuth, API key, Keychain, "build", ids de modelo (`nvidia/nemotron-3-ultra-550b-a55b`), "tools", "endpoints". | Inicio, Ajustes, chat |
| C2 | **Repetición:** "Nueva conversación" aparece 3 veces en Inicio; "Cambiar motor" 3 veces (tarjeta, mosaico, Ajustes); "Continuar" y "Continuar con NVIDIA NIM" juntos; el título "Inicio" sale dos veces. | 02-home-top |
| C3 | **El motor se nombra mal:** "NVIDIA NIM · NVIDIA NIM / nvidia/nemotron…" repite el proveedor y enseña el id crudo. | Inicio, Ajustes |
| C4 | **Ajustes es un cajón:** motor, Google, dos formas de conectar la computadora, permisos, apariencia (escondida dentro de "Carpeta autorizada, tema y apariencia") y notificaciones (dentro de "Monitor de PC"). | 03-tab-Ajustes, 04-ajustes-2 |
| C5 | **El rojo lo significa todo:** acción principal, enlace, navegación y también destructivo ("Desconectar" junto a "Cambiar permisos"). Nada avisa del peligro. Las filas de navegación son rojas sin flecha o blancas con flecha, sin criterio. | 03-tab-Google, 03-tab-Ajustes |
| C6 | **Chrome del chat opaco:** dos iconos sin texto, la franja "Listo para seguir · Construir · NVIDIA NIM / …" cortada, y "En este iPhone" en rojo sin explicar qué es. | 05-chat-empty |
| C7 | **El control del iPhone no tiene interfaz:** no hay selector Computadora / Este iPhone, ni estado del puente, ni una pantalla para ver y revocar los "Aprobar siempre". | (no existe) |
| C8 | El saludo usa el identificador de Google (`danielbaanksyy`), no un nombre. | 02-home-top |

**Lo que está bien y hay que conservar:** la frase "Nada se envía o modifica fuera de tu dispositivo sin tu
confirmación" (es la promesa correcta), las tarjetas de estado (Listo / Google: 8 listos / Equipo: conectado),
el aviso de qué hace cada servicio de Google, y la barra de pestañas de cinco elementos.

## 3. Plan por fases

### Fase 0 — Errores (1–2 días, bajo riesgo)
Arreglar B1–B10. Cada uno con una prueba (XCTest o prueba de la vista) y verificación en el teléfono.
- B1: la pestaña Proyectos debe abrir SIEMPRE la lista de proyectos (y desde ahí entrar al proyecto), o dejar de repetir
  la lista de sesiones; si solo hay un proyecto, decirlo y abrirlo.
- B2/B3/B6: vista previa y título salen del último mensaje DEL USUARIO o del asistente (nunca de una herramienta);
  título automático a partir del primer mensaje; refrescar la lista al volver a ella.
- B4: renderizar Markdown con bloques (párrafos, listas, énfasis) en lugar de una sola cadena.
- B5/B9: etiqueta y símbolo propios para `iphone_*` ("Tocó…", "Leyó la pantalla…"); aviso de salida recortada con el tamaño.
- B7/B8/B10: una pasada de textos y accesibilidad: todo en español, etiquetas reales, tiempos relativos localizados.

### Fase 1 — Pantalla principal tipo chat, con barra lateral (4–6 días)
Decisión de Danny: la acción principal de Inicio es **una pantalla de chat como la de ChatGPT o Claude**.
- **Barra lateral (cajón)** que se abre con un botón y con el gesto desde el borde: las conversaciones una por una
  (con título automático y fecha), "Nueva conversación" arriba, y debajo las opciones que llevan a otras pantallas:
  Google (Gmail, Calendar, Tareas, Drive…), Proyectos, Conexiones (computadora e iPhone), Ajustes.
- Sustituye a la barra de pestañas actual y a la pantalla de Inicio con mosaicos: desaparecen las repeticiones (C2),
  el título doble y el doble "Nueva conversación".
- El campo de texto es el centro de la pantalla; el modelo y el modo viven en un selector discreto, no en la cabecera.
- **Vocabulario llano**, con ayuda al tocar: "Asistente" por motor de IA, "Clave" por API key, "Modelo en este iPhone" por
  GUS. Los ids técnicos solo en Modo desarrollador.
- **"Sandbox" se explica, no se esconde** (decisión de Danny): una tarjeta ilustrada de una pantalla ("Un espacio aparte
  en tu computadora donde el asistente puede probar cosas sin tocar tus archivos") enlazada desde donde aparece la palabra.

### Fase 2 — Guías y primera vez (3–4 días)
Decisión de Danny: usuario normal con conocimientos básicos de IA; la app debe llevarlo de la mano.
- **Botones guía** con el patrón que ya existe en la clave de NVIDIA ("Obtener clave de NVIDIA", que abre la página
  donde se saca), ampliado con **pasos ilustrados**: cada conexión (clave del asistente, Google, computadora, control del
  iPhone) tiene su "Guía paso a paso".
- **Pantallas ilustrativas con desplazamiento lateral** (carrusel), con capturas reales y **marcas que señalan dónde
  tocar** ("toca aquí", flecha, círculo sobre el botón). Se usan en la primera vez y se pueden reabrir desde la ayuda.
- Cada pantalla de conexión muestra su estado en lenguaje llano: qué falta, qué sigue y un botón que lo resuelve.
- El recorrido de primera vez es parte del guion de verificación de la Fase 4.

### Fase 3 — Sistema de diseño (3–4 días)
- Tokens de color con significado: primario, navegación, **destructivo** (distinto), éxito, aviso.
- Un solo tipo de fila para navegación y otro para acción; estados vacíos con texto útil; tipografía dinámica.
- Revisión de contraste del rojo sobre fondo oscuro y de los objetivos táctiles.

### Fase T — Herramientas del agente (empieza ya: es pequeño y de alto valor)
Decisión de Danny: que el agente del sandbox pueda, junto con WDA nativo, leer el correo y todo lo que Google permita sin
salir de la app, y usar lo que acepten WDA y los Atajos.

**Lo que ya existe (verificado en el código):** `gmail.read.inbox`, `gmail.write.send` (con aprobación), Calendar, Tasks,
Drive, Docs, Contactos, Sheets y Classroom, todo por la API de Google con la cuenta ya conectada
(`AssistantToolExecutor.swift`). Funcionan en segundo plano y no sacan al usuario de iSyCode.

**Por qué el agente del sandbox no puede usarlas:** `NativeSwiftBackend.swift:324` elige
`sandboxExecutor ?? exec`: cuando hay un sandbox enlazado, el agente usa SOLO las herramientas del sandbox y pierde las
nativas (Gmail, Calendar, Atajos, notificaciones). Por eso en el chat solo tiene herramientas del sandbox y del iPhone.

**Arreglo:** un ejecutor compuesto (`CompositeToolExecutor`) que une el del sandbox, el nativo y el control del iPhone; los
nombres no se repiten, cada llamada se enruta a quien la ofrece y las aprobaciones se conservan (leer no pregunta; enviar,
sí). El prompt del agente le indica la capa preferida.

**Cuatro capas, de la menos a la más intrusiva (el agente prefiere la primera que sirva):**
1. **APIs (Google y nativas):** invisibles, en segundo plano, sin salir de la app. Leer correo, agenda, tareas, Drive.
2. **Capacidades nativas del iPhone** (notificaciones, calendario local, etc.), también invisibles.
3. **Atajos:** el sistema abre brevemente la app Atajos y devuelve el control.
4. **WDA:** puede manejar CUALQUIER app, pero esa app tiene que estar en primer plano: iSyCode pasa a segundo plano
   mientras actúa y se vuelve a abrir al terminar. No existe forma de que WDA lea la pantalla de Gmail "por detrás".

**Importante, límite real de iOS:** leer el correo "sin salir de la app" se logra con la API de Gmail (capa 1), no con WDA.
WDA se reserva para apps que no tienen API.

### Fase 4 — Verificación automática (en paralelo desde la Fase 0)
Lo que hice a mano hoy se vuelve un recorrido repetible: un guion que abre cada pantalla por WDA, captura y
guarda las imágenes y el árbol de accesibilidad, y falla si aparece texto en inglés, una etiqueta con nombre de
símbolo o una pantalla vacía. Se corre antes de cada IPA.

## 4. Cómo se ejecuta
- Cada fase en su rama y su PR; un agente por área disjunta (Luna ya demostró que escribe bien Swift), y yo reviso y
  compilo para iOS (con `scripts/xtool-build-ipa.sh` y el espejo de xtool) antes de unir.
- Orden recomendado: Fase 0 → Fase 1 → Fase 2 en cuanto haya modo local → Fase 3. La Fase 4 empieza con la 0.
- Criterio de "terminado" por fase: capturas antes/después en el teléfono real y el guion de la Fase 4 en verde.

## 5. Decisiones de Danny (2026-11-17)
1. **Usuario objetivo:** una persona normal con conocimientos básicos de IA. La app lo guía con botones y guías ilustradas.
2. **Sandbox:** se explica (tarjeta ilustrada), no se oculta.
3. **Acción principal de Inicio:** una pantalla de chat tipo ChatGPT/Claude con barra lateral; las conversaciones en la
   barra, una por una, y opciones que llevan a otras pantallas (Google y demás).
4. **Herramientas:** el agente del sandbox, con WDA nativo, ejecuta herramientas en segundo plano (leer correo y lo que acepte
   Google) y usa lo que aceptan WDA y los Atajos.

## 6. Orden de trabajo propuesto
1. **Fase T** (0,5–1 día): ejecutor compuesto. Es lo que desbloquea "léeme el correo" desde el chat del sandbox.
2. **Fase 0** (1–2 días): errores B1–B10.
3. **Fase 1** (4–6 días): chat con barra lateral.
4. **Fase 2** (3–4 días): guías y primera vez.
5. **Fase 3** y **Fase 4** en paralelo, la 4 desde la Fase 0.
