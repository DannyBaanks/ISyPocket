```bash
npm run dev -- --host 127.0.0.1 --port 5198 --strictPort
```

Ejecuta el comando desde `site/` con las dependencias instaladas. Abre [Empieza aquí](http://127.0.0.1:5198/#sandbox-vivo) o [Start here](http://127.0.0.1:5198/?lang=en#sandbox-vivo).

**Idioma.** Sin `?lang=`, la página usa el idioma del navegador: español si empieza por `es`, inglés en los demás casos.

**Modo simple y modo técnico.** Quien llega por primera vez ve el modo simple: cuatro plantillas («Una lista de tareas», «Una página para mi negocio», «Dividir la cuenta», «Una invitación a mi fiesta»), cada una con un ejemplo que se puede usar ahí mismo, y palabras de todos los días. La salida de la terminal, los recibos y el SHA-256 quedan detrás de «Ver detalles». El botón **Modo técnico** de la barra muestra todo como antes, con Luxor abierto bajo las opciones (o la grabación si Luxor no está disponible). La elección se guarda en el navegador. `?modo=tecnico` o `?modo=simple` la cambian desde el enlace, y un enlace a `#flujo`, `#catalogo`, `#proveedores`, `#hub` o `#api` abre el modo técnico. El modo simple solo esconde detalles: cada escritura o ejecución sigue esperando un permiso de una vez.

**Agente de apps de una página.** En modo simple el agente se presenta como lo que hace mejor: apps de una página para el celular, en un solo `index.html` con HTML, CSS y JavaScript, todas con el mismo estilo. Los colores viven en variables CSS (`--accent`, `--bg`, `--ink`, `--card`), y el mensaje de cada plantilla le pide al agente usar ese mismo estilo.

**Con el chat en vivo en pausa.** Cada plantilla ofrece «Ver al agente hacerla»: una repetición guardada con el mismo paso de permiso (Aprobar 1× o Rechazar). Todo pasa en el navegador y no se manda nada a ningún servidor; la página lo dice.

**Pedir cambios y llevarte tu app.** Debajo de la app hay tres cambios: «Hazla azul», «Modo oscuro» y «Letra más grande». En el ejemplo, cada uno muestra el CSS que agrega y espera tu permiso. Con el chat en vivo, en la app que hizo el agente, el cambio se vuelve una petición al agente, que también pide permiso antes de escribir. «Descargar mi app» guarda la página como un archivo `.html` con la misma política que bloquea la red.

**Ejemplos aislados.** Los ejemplos de las plantillas y las páginas que crea el agente se muestran en un iframe con `sandbox="allow-scripts"` (origen opaco, sin formularios ni ventanas nuevas) y una política CSP que bloquea toda la red.

**Vista embebida.** `vercel.json` manda `Access-Control-Allow-Origin: *` en `/assets/` para que la página cargue dentro de un iframe aislado. Si los scripts están bloqueados, se ve un aviso con un enlace para abrirla en una pestaña nueva.

**Regla de la demo.** Abrir una opción nunca autoriza una ejecución. Cada permiso vale para una acción. Reproducir una grabación no crea un recibo nuevo.

## Qué probar

Vite sirve la interfaz. Las funciones de `api/` necesitan un entorno compatible con Vercel. Si solo arrancas Vite, verás las opciones sin conexión y podrás recorrer la grabación.

| Enlace en la página | Qué comprobar |
| --- | --- |
| `#plantilla-tareas` (y `-negocio`, `-cuenta`, `-invitacion`) | Prueba el ejemplo guardado, mira la repetición con «Ver al agente hacerla», pide un cambio o descarga la app. Con el chat en vivo, pulsa «Pedirle al agente que la haga»: el agente pide permiso antes de escribir `index.html` y, al aprobar, la página se abre en la vista aislada. |
| `#sandbox-luxor` | Elige uno de los 4 ejemplos (primos, Fibonacci, contar palabras, firmar un recibo). Si hay cupo, revisa el script y aprueba una ejecución real. Cada ejecución consume una reserva del cupo compartido de Luxor. El servidor solo acepta los ejemplos de `src/data/luxor-examples.json` y compara la salida exacta antes de dar el recibo. |
| `#sandbox-chat` | Escribe una solicitud. Si el chat está en pausa, vuelve a las opciones y comprueba Luxor por separado. |
| `#sandbox-recording` | Avanza por el plan y los permisos hasta el resultado grabado. Descarga la evidencia y compara su SHA-256. |
| `#imessage` | Desde un remitente vinculado, envía START al número de prueba de Linq. Espera el saludo y escribe «Crea una nota "Demo"». Revisa la solicitud en la app vinculada y aprueba una vez. Comprueba el recibo en Mensajes. |

La app permite revisar y decidir sobre las solicitudes de tu dispositivo. No hace falta instalarla para la web. Un remitente sin vincular no recibe respuesta. La prueba de iMessage requiere el servidor actualizado y la [configuración de Linq](../pocket-server/SETUP_GUIDE.md).

Solo configura `VITE_PUBLIC_LINQ_NUMBER` si el número de prueba puede publicarse. Usa formato E.164. El valor quedará visible en el navegador. Si falta, aparece **Copiar START**. Nunca uses el número personal del propietario ni una credencial como valor público.

## Verificación local sin gastar cupo

Desde `site/`, con el servidor Vite abierto y Python Playwright instalado, ejecuta en otra terminal con Chrome instalado.

```bash
CHROME_CHANNEL=chrome python3 tests/demo.py
CHROME_CHANNEL=chrome python3 tests/simple.py
node --test tests/*.test.mjs
```

```text
Demo OK: offline chat, replay SHA-256, ES/EN, visitor language, iMessage, Luxor examples, consent and quota, chat recovery, script lines
Simple OK: template picker, 4 sandboxed examples, CSP, paused note, Luxor receipt behind details, template prompt + one-time approval, mode toggle, ?modo and #api links
```

`demo.py` recorre el modo técnico y `simple.py` el modo simple. Si Vite usa otro puerto, pásalo con `BASE_URL=http://127.0.0.1:PUERTO/`. Las pruebas de `node --test` revisan que los mensajes de las plantillas quepan en el límite del servidor (1200 caracteres) que los ejemplos no usen la red, que compartan el mismo estilo y que los cambios y el nombre del archivo descargado salgan bien. `simple.py` también prueba la repetición (aprobar y rechazar), los cambios, la descarga y el cambio que se le pide al agente en vivo.

La prueba simula las respuestas de las API. Comprueba también el cambio de idioma durante la grabación y la carga sin WebGL. No envía mensajes ni crea máquinas virtuales.

## Disponibilidad

En el sitio desplegado, abre `/api/health` sin iniciar sesión. El estado `degraded` indica que al menos una opción web en vivo no está disponible. Revisa `live.bubblewrap` y `live.luxor` por separado. El estado de Luxor informa del cupo y la configuración. Para verificar ejecución hace falta completar una prueba. El campo `imessage` expresa la restricción de acceso. La entrega real se comprueba en Mensajes.
