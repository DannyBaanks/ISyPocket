#!/usr/bin/env bash
# Instalador idempotente de requisitos para ISyPocket pocket-server (Linux / macOS).
# No requiere sudo ni modifica cuentas existentes; instala solo lo que falte.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "==> 1/4 Verificando Node.js (>= 20)..."
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: No se encontró Node.js. Instálalo (>= 20) desde https://nodejs.org o con nvm:"
  echo "  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash"
  echo "  nvm install 24"
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "ERROR: Se requiere Node >= 20 (encontrado: $(node -v)). Actualiza con nvm install 24."
  exit 1
fi
echo "    OK: Node $(node -v) (0 dependencias npm en runtime)"

echo "==> 2/4 Verificando @linqapp/cli (comando linq)..."
if command -v linq >/dev/null 2>&1; then
  echo "    OK: $(command -v linq)"
else
  echo "    Instalando @linqapp/cli globalmente con npm..."
  npm install -g @linqapp/cli@latest
  echo "    OK: linq instalado"
fi

echo "==> 3/4 Verificando cloudflared..."
if command -v cloudflared >/dev/null 2>&1; then
  echo "    OK: $(command -v cloudflared) ($(cloudflared --version | head -n 1))"
else
  OS="$(uname -s)"
  ARCH="$(uname -m)"
  if [ "$OS" = "Darwin" ] && command -v brew >/dev/null 2>&1; then
    echo "    Instalando cloudflared vía Homebrew..."
    brew install cloudflared
  elif [ "$OS" = "Linux" ]; then
    case "$ARCH" in
      x86_64|amd64) CF_ARCH="amd64" ;;
      aarch64|arm64) CF_ARCH="arm64" ;;
      *) echo "ERROR: Arquitectura Linux no soportada automáticamente: $ARCH"; exit 1 ;;
    esac
    mkdir -p "$HOME/.local/bin"
    CF_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${CF_ARCH}"
    echo "    Descargando cloudflared en $HOME/.local/bin/cloudflared..."
    curl -fsSL "$CF_URL" -o "$HOME/.local/bin/cloudflared"
    chmod +x "$HOME/.local/bin/cloudflared"
    if [[ ":$PATH:" != *":$HOME/.local/bin:"* ]]; then
      echo "    NOTA: agrega ~/.local/bin a tu PATH: export PATH=\"\$HOME/.local/bin:\$PATH\""
    fi
    echo "    OK: $HOME/.local/bin/cloudflared instalado"
  else
    echo "ERROR: Instala cloudflared manualmente desde https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/"
    exit 1
  fi
fi

echo "==> 4/4 Ejecutando pruebas de pocket-server..."
cd "$SERVER_DIR"
npm test

echo ""
echo "================================================================"
echo "  Requisitos listos. Siguientes pasos (copia y pega):"
echo "================================================================"
echo "  1) Configura tus cuentas (Linq, Nebius, GitHub/MCP):"
echo "       cd \"$SERVER_DIR\" && npm run setup"
echo "  2) Verifica que todo conecte:"
echo "       npm run doctor"
echo "  3) Abre el túnel (Terminal 1):"
echo "       cloudflared tunnel --url http://127.0.0.1:8787"
echo "  4) Registra el webhook (Terminal 2, una vez por túnel):"
echo "       npm run subscribe -- https://<tu-tunel>.trycloudflare.com/webhooks/linq"
echo "  5) Arranca el servidor:"
echo "       npm start"
echo "================================================================"
