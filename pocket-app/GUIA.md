# ISyPocket en iPhone

Desde la carpeta `pocket-app`, compila la aplicación con este comando.

```bash
APPIMAGE_EXTRACT_AND_RUN=1 xtool dev build -c release --ipa
```

**Aprueba solo la acción que reconoces.** Revisa el detalle y el dispositivo que aparece en Permisos. El modo local guarda los datos en ISyPocket. Al vincular el servidor, las solicitudes nuevas llegan a ese servidor.

El final de la compilación en Linux fue

```text
Planning...
Packaging...
Wrote to /home/danny/Development/ISyCo Git/ISyPocket/pocket-app/xtool/ISyPocket.ipa
```

El paquete arm64 requiere iOS 16.4 o posterior y firma para instalarse. El identificador de la app es `dev.isypocket.app`.

## Primera nota

1. En Inicio escribe **Nota: Comprar café** y pulsa la flecha. En Permisos comprueba el texto y toca **Aprobar 1×**. El permiso local caduca en cinco minutos.
2. Lee el comprobante en Actividad. En **Verificar recibo** puedes compartir el JSON y comparar su SHA-256. La huella identifica los bytes exportados y el JSON incluye el resultado. Usa **Compartir código** para enviar solo el identificador.
3. Prueba **Ver mis notas**, **Busca en mis notas café**, **Recuérdame llamar**, **¿Qué tengo pendiente?** y **Resume mi actividad**. Los recordatorios son una lista interna sin alarmas. Las notas locales se guardan en la app y se conservan al cerrarla.
4. En Ajustes elige Oscuro para el tema carbón de la captura.

## Conectar iMessage y el servidor

En Ajustes o Dispositivos toca **Vincular servidor**. Introduce la dirección HTTPS de tu instancia de `pocket-server` y la clave de aplicación `POCKET_APP_TOKEN`. La vinculación valida la conexión y guarda los datos en el llavero de este iPhone. Consulta la [configuración del servidor](../pocket-server/SETUP_GUIDE.md).

Con Linq activo, configura `POCKET_LINQ_NUMBER` con el número de destino en formato internacional, incluido el signo +. Toca el número en Inicio para abrir Mensajes. El envío lo confirmas en Mensajes. Vuelve a la app para consultar la propuesta. Con la app activa, ISyPocket actualiza el servidor cada ocho segundos. También puedes deslizar hacia abajo para actualizar.

| Estado | Qué hacer |
| --- | --- |
| Espera tu OK | Abre Permisos y aprueba o deniega. |
| Sin conexión | Revisa la URL y la conexión en Ajustes. |
| En espera de conexión | Cuando el ejecutor vuelva, usa Dispositivos → Reintentar tareas en espera. |
| Resultado simulado | El adaptador devolvió una demostración. Consulta los conectores configurados. |
| Sin confirmar | Consulta Actividad antes de repetir el pedido. |

## Detalles de uso

La dirección del sitio público de Vercel sirve el chat web. La app necesita la URL del servidor privado que ofrece `/api/snapshot`. Si cambia el túnel, vuelve a vincular la nueva dirección. Para volver a tus notas locales, toca **Gestionar servidor → Desvincular y usar este iPhone**. El catálogo de acciones depende de los conectores del servidor. El historial de tareas remoto reside en memoria y se pierde al reiniciar ese proceso.
