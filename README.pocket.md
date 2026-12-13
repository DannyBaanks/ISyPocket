# ISyPocket

**ES:** Tu agente personal, a un mensaje de distancia. Le escribes por iMessage lo que necesitas; ISyPocket propone una acción de un catálogo cerrado, tú la apruebas en tu iPhone y recibes un recibo verificable. Derivada de iSyCode Móvil (ver `BASELINE.md`).

**EN:** Your personal agent, one text away. Text it over iMessage; ISyPocket proposes one action from a closed catalogue, you approve it on your iPhone, and you get a verifiable receipt. Derived from iSyCode Mobile (see `BASELINE.md`).

> La galería y la vista previa de esta guía usan datos de demostración. Consulta [la portada de ISyPocket](README.md) para el sitio público y las integraciones.

[Guía de instalación, notas locales y conexión al servidor](pocket-app/GUIA.md)

![Galería](docs/pocket/screenshots/gallery.png)

## Dónde está / Where things are

| Ruta | Qué es |
|---|---|
| `Sources/Pocket/` | Interfaz SwiftUI de ISyPocket: almacenamiento local, conexión HTTPS, 5 pantallas y recibos |
| `pocket-app/` | App ISyPocket independiente, compilable desde Linux con xtool (`Sources/ISyPocketUI` es un enlace a `Sources/Pocket`) |
| `App/IysCodeMovilApp.swift` | App completa: abre ISyPocket; Ajustes → *Modo avanzado* abre las herramientas de iSyCode |
| `preview/` | Espejo web de las pantallas con los mismos tokens y fixtures, para capturas en Linux |
| `docs/pocket/screenshots/` | Capturas generadas |

## Comandos / Commands (Linux)

```bash
# Verificar la interfaz SwiftUI contra el SDK de iOS (xtool Darwin SDK)
scripts/pocket-typecheck.sh

# Compilar la app ISyPocket independiente (IPA arm64 sin firmar)
cd pocket-app && xtool dev build -c release --ipa     # -> pocket-app/xtool/ISyPocket.ipa

# Regenerar capturas de la vista previa
python3 preview/shoot.py
```

No se instala en ningún teléfono sin autorización. / Nothing is installed on a phone without explicit approval.

## Licencia / License

MIT, heredada de iSyCode Móvil (`LICENSE`).
