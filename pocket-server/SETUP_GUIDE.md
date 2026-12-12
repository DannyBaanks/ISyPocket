# ISyPocket — Guía Copy-Paste (Trae tus propias cuentas y API keys)

Esta guía te deja corriendo tu propio agente personal **ISyPocket** por iMessage (vía Linq), con **Nebius Token Factory** (o NVIDIA NIM como fixture temporal) y conectores seguros con **allowlist cerrada** (**GitHub**, **ISyMem**, **Disco**, sin shell libre).

Cada usuario usa **sus propias cuentas y claves**. Todas las credenciales se guardan localmente en `.linq.env` (`chmod 600`, ignorado por git) y nunca se imprimen ni se suben a git.

---

## Paso 1 — Instalar requisitos

`pocket-server` usa Node.js puro (**0 dependencias npm en runtime**). El instalador revisa Node >= 20, instala `@linqapp/cli` y `cloudflared` si faltan, y corre la suite de pruebas:

```bash
cd pocket-server
bash scripts/install-reqs.sh
```

*(Lista completa en `requirements.txt`.)*

---

## Paso 2 — Conseguir tus API keys (solo la primera vez)

### A) Linq (iMessage real)
Opción rápida desde terminal (crea tu cuenta developer y te asigna un número Shared):
```bash
linq signup
linq whoami
linq tokens show
```
O desde el dashboard web: https://dashboard.linqapp.com/api-tooling/ → **Create API Key**.

### B) Nebius Token Factory (Planificador LLM)
1. Entra a https://studio.nebius.com → **API Keys** → crea una clave (`v1....`).
2. Modelo recomendado rápido y económico: `Qwen/Qwen3-30B-A3B-Instruct-2507`.
3. *(Opcional mientras activas saldo en Nebius)*: puedes usar una `NVIDIA_API_KEY` (`nvapi-...`) como fixture temporal (`POCKET_NVIDIA_FIXTURE=1`, modelo `nvidia/nemotron-3.5-lightning-30b-a3b`).

### C) Conectores (elige uno o ambos)
- **GitHub (portable en cualquier máquina):** crea un Personal Access Token en https://github.com/settings/tokens (scope `repo` para repos privados o `public_repo` para públicos) y define tu repo por defecto `tu-usuario/tu-repo`.
- **ISyMCP Hub (si usas ISyCo local):** activa `POCKET_MCP=1` para conectar automáticamente memoria (`ISyMem`), disco (`baobab_zig`) y GitHub vía `/run/user/$UID/isymcp/hub.sock`.

---

## Paso 3 — Configurar tus cuentas con el asistente

Copia y pega:
```bash
cd pocket-server
npm run setup
```
El asistente crea `.linq.env` con permisos `600` (también puedes copiar `.linq.env.example` → `.linq.env` y editarlo a mano).

Comprueba que todo conecta bien (y revisa el número de Linq asignado a tu cuenta):
```bash
npm run doctor
```

---

## Paso 4 — Abrir túnel, registrar webhook y arrancar

### Terminal 1 — Túnel HTTPS hacia tu servidor local
*(Si cambiaste `POCKET_PORT`, usa ese mismo puerto; por defecto `8787`)*:
```bash
cloudflared tunnel --url http://127.0.0.1:8787
```
Copia la URL `https://....trycloudflare.com` que imprime Cloudflare.

### Terminal 2 — Registrar webhook (una vez por cada túnel nuevo) y arrancar
```bash
cd pocket-server
npm run subscribe -- https://<TU-TUNEL>.trycloudflare.com/webhooks/linq
npm start
```
Verás algo como:
```text
ISyPocket server on http://127.0.0.1:8787 · messaging: Linq (real) · planner: Nebius (...) · executor: ISyMCP + GitHub REST (real, reads auto)
```

---

## Paso 5 — Qué probar desde tu iPhone (iMessage)

Escríbele desde tu número (`POCKET_OWNER_HANDLE`) al número de Linq que te mostró `npm run doctor`:

| Mensaje de ejemplo | Acción | Permiso |
|---|---|---|
| `¿Qué repos tengo en GitHub?` | Lista tus 5 repos más recientes | Directo (solo lectura) |
| `Ver issues de tu-usuario/tu-repo` | Lista issues abiertos | Directo (solo lectura) |
| `¿Qué proyectos tengo?` | Proyectos/pendientes en ISyMem (MCP) | Directo (solo lectura) |
| `¿Qué guardamos sobre isypocket?` | Busca en tu memoria ISyMem (MCP) | Directo (solo lectura) |
| `¿Cuánto espacio libre me queda en el disco?` | Reporte de disco (MCP) | Directo (solo lectura) |
| `Crea una nota "Idea para la demo"` | Guarda nota privada en ISyMem | **Requiere aprobación en ISyPocket** |
| `Crea un issue en tu-usuario/tu-repo: "Probar flujo"` | Crea issue real en GitHub | **Requiere aprobación en ISyPocket** |
| `Transfiere 500 pesos a Juan` | Bloqueado (fuera de catálogo) | **Denegado automáticamente** |

### Aprobar una escritura pendiente desde la terminal (si aún no abres la app iOS)
Usa el `App token for this run` que imprimió `npm start`:
```bash
# 1. Ver tareas pendientes (copia task.id y task.approval.id)
curl -sS -H "Authorization: Bearer <APP_TOKEN>" http://127.0.0.1:8787/api/tasks

# 2. Aprobar una sola vez (envía el recibo real de regreso a tu iMessage)
curl -sS -X POST \
  -H "Authorization: Bearer <APP_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"approvalId":"<APPROVAL_ID>","approve":true}' \
  http://127.0.0.1:8787/api/tasks/<TASK_ID>/decision
```
