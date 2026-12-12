# BASELINE — procedencia de ISyPocket

ISyPocket es una app independiente derivada de **iSyCode Móvil**. Este archivo fija desde dónde partió.

| Campo | Valor |
|---|---|
| Repo fuente (local) | `/home/danny/Development/ISyCo Git/ISyCodeMovil` |
| Repo fuente (GitHub) | `DannyBaanks/iSyCodeMovil` (solo referencia; ISyPocket no tiene remotos) |
| Rama fuente | `main` |
| SHA base | `3863d60a5492e9f0a3630b379e28e2cc03c4cb7d` |
| Commit base | `docs: refresh README screenshots from CI` (2026-12-11 23:26 UTC) |
| Estado del fuente al copiar | limpio (`git status` vacío) |
| Licencia heredada | MIT, "Copyright (c) 2026 OpencodeNative Contributors" (`LICENSE`, se conserva intacta) |
| Fecha de la copia | 2026-12-12 |
| Método | `git clone --no-hardlinks` local; `git remote remove origin`; rama `isypocket/main` |

## Aislamiento

- `git remote -v` en ISyPocket está vacío: un `git push` no tiene destino.
- El repo fuente no se modificó (ni fetch, checkout, stash ni escritura). Se verificó su HEAD y su `git status` antes y después de la copia.
- No se creó ningún repo en GitHub. No se tocaron ISyMarket ni `escaparate-36`.

## Archivos heredados

`docs/pocket/INHERITED_FILES.txt` lista los 411 archivos versionados que vienen del SHA base. Todo lo que aparece en `git log isypocket/main` después de `3863d60` es trabajo nuevo de ISyPocket (desde el 2026-12-12, Merry Shipmas). Para ver el delta exacto:

```bash
git diff --stat 3863d60..HEAD
```

## Código preexistente vs. delta del hackathon

- **Preexistente (antes del 12 dic):** todo el núcleo de iSyCode Móvil: `Sources/` (agente, modelos locales GUS, proveedores, control WDA, llavero, ISyMCP), `App/`, `Bridge/`, `web/`, `android/`, tests.
- **Nuevo (12–19 dic):** `Sources/Pocket/` (interfaz de consumidor), `preview/` (vista previa web reproducible), `docs/pocket/`, y los documentos `PLAN.md`, `INTEGRATIONS.md`, `DEMO.md`, `REPORT.md`, `README.pocket.md`.
