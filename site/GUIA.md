```bash
npm run dev -- --host 127.0.0.1 --port 5198 --strictPort
```

Ejecuta el comando desde `site/` con las dependencias instaladas. Abre [Empieza aquí](http://127.0.0.1:5198/#sandbox-vivo) o [Start here](http://127.0.0.1:5198/?lang=en#sandbox-vivo).

**Idioma.** Sin `?lang=`, la página usa el idioma del navegador: español si empieza por `es`, inglés en los demás casos. Sin elegir opción, se abre Luxor bajo las opciones, o la grabación si Luxor no está disponible. Si el chat está en pausa cuando llega el visitante o lo elige, Luxor aparece como opción activa en su lugar.

**Vista embebida.** `vercel.json` manda `Access-Control-Allow-Origin: *` en `/assets/` para que la página cargue dentro de un iframe aislado. Si los scripts están bloqueados, se ve un aviso con un enlace para abrirla en una pestaña nueva.

**Regla de la demo.** Abrir una opción nunca autoriza una ejecución. Cada permiso vale para una acción. Reproducir una grabación no crea un recibo nuevo.

## Qué probar

Vite sirve la interfaz. Las funciones de `api/` necesitan un entorno compatible con Vercel. Si solo arrancas Vite, verás las opciones sin conexión y podrás recorrer la grabación.

| Enlace en la página | Qué comprobar |
| --- | --- |
| `#sandbox-luxor` | Elige uno de los 4 ejemplos (primos, Fibonacci, contar palabras, firmar un recibo). Si hay cupo, revisa el script y aprueba una ejecución real. Cada ejecución consume una reserva del cupo compartido de Luxor. El servidor solo acepta los ejemplos de `src/data/luxor-examples.json` y compara la salida exacta antes de dar el recibo. |
| `#sandbox-chat` | Escribe una solicitud. Si el chat está en pausa al entrar, la página muestra Luxor automáticamente en su lugar. |
| `#sandbox-recording` | Avanza por el plan y los permisos hasta el resultado grabado. Descarga la evidencia y compara su SHA-256. |
| `#imessage` | Desde un remitente vinculado, envía START al número de prueba de Linq. Espera el saludo y escribe «Crea una nota "Demo"». Revisa la solicitud en la app vinculada y aprueba una vez. Comprueba el recibo en Mensajes. |

La app permite revisar y decidir sobre las solicitudes de tu dispositivo. No hace falta instalarla para la web. Un remitente sin vincular no recibe respuesta. La prueba de iMessage requiere el servidor actualizado y la [configuración de Linq](../pocket-server/SETUP_GUIDE.md).

Solo configura `VITE_PUBLIC_LINQ_NUMBER` si el número de prueba puede publicarse. Usa formato E.164. El valor quedará visible en el navegador. Si falta, aparece **Copiar START**. Nunca uses el número personal del propietario ni una credencial como valor público.

## Verificación local sin gastar cupo

Desde `site/`, con el servidor Vite abierto y Python Playwright instalado, ejecuta en otra terminal con Chrome instalado.

```bash
CHROME_CHANNEL=chrome python3 tests/demo.py
```

```text
Demo OK: offline chat, replay SHA-256, ES/EN, iMessage, Luxor consent and quota, chat recovery
```

La prueba simula las respuestas de las API. Comprueba también el cambio de idioma durante la grabación y la carga sin WebGL. No envía mensajes ni crea máquinas virtuales.

## Disponibilidad

En el sitio desplegado, abre `/api/health` sin iniciar sesión. El estado `degraded` indica que al menos una opción web en vivo no está disponible. Revisa `live.bubblewrap` y `live.luxor` por separado. El estado de Luxor informa del cupo y la configuración. Para verificar ejecución hace falta completar una prueba. El campo `imessage` expresa la restricción de acceso. La entrega real se comprueba en Mensajes.
