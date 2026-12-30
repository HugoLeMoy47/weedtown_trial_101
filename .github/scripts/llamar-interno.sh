#!/usr/bin/env bash
# Llama (POST) a una ruta interna del backend, con hasta 3 intentos.
# POSTs to an internal backend route, with up to 3 attempts.
#
# Uso / Usage: llamar-interno.sh /api/interno/<ruta>
# Entorno / Env: CRON_SECRET, BACKEND_URL, ESPERA_BASE (segundos/seconds, 60).
#
# Reintenta 429, 502, 503, 504 y fallos de red: en los fallos vistos (18 y 27-dic-2026)
# respondió el borde de Render/Cloudflare, no la aplicación. Repetir es seguro porque el
# backend reclama «un correo al día por persona» antes de enviar (src/lib/correos.js).
# Espera: Retry-After si viene; si no, ESPERA_BASE y el doble (60 s, 120 s).
#
# Retries 429/502/503/504 and network errors; safe because the backend enforces one email
# per person per day. Waits for Retry-After when present, else exponential backoff.
set -uo pipefail

ruta="${1:?falta la ruta}"
if [ -z "${CRON_SECRET:-}" ] || [ -z "${BACKEND_URL:-}" ]; then
  echo "::notice::Faltan los secretos CRON_SECRET y/o BACKEND_URL: no se llamó al backend. Ver el encabezado del workflow."
  exit 0
fi

readonly INTENTOS=3
readonly ESPERA_MAXIMA=600
base="${ESPERA_BASE:-60}"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

for ((intento = 1; intento <= INTENTOS; intento++)); do
  : > "$tmp/cabeceras"
  : > "$tmp/cuerpo"
  # --max-time alto: el backend gratuito de Render tarda en despertar.
  codigo=$(curl -sS --max-time 120 -D "$tmp/cabeceras" -o "$tmp/cuerpo" -w "%{http_code}" -X POST \
    -H "x-cron-secret: $CRON_SECRET" "${BACKEND_URL%/}$ruta") || codigo=000
  echo "Intento $intento/$INTENTOS: HTTP $codigo"
  # Recortado: la página de reto de Cloudflare ocupa miles de líneas de registro.
  head -c 500 "$tmp/cuerpo"; echo

  case "$codigo" in
    200) exit 0 ;;
    000 | 429 | 502 | 503 | 504) ;;
    *) break ;; # 401, 404, 500…: repetir no lo arregla.
  esac
  [ "$intento" -eq "$INTENTOS" ] && break

  espera=$((base * 2 ** (intento - 1)))
  # Retry-After puede venir en segundos o como fecha HTTP.
  pedido=$(sed -n 's/^[Rr]etry-[Aa]fter:[[:space:]]*//p' "$tmp/cabeceras" | tr -d '\r' | tail -n 1)
  if [[ "$pedido" =~ ^[0-9]+$ ]]; then
    espera=$((10#$pedido))
  elif [ -n "$pedido" ] && fecha=$(date -d "$pedido" +%s 2>/dev/null); then
    espera=$((fecha - $(date +%s)))
    [ "$espera" -lt 0 ] && espera=0
  fi
  if [ "$espera" -gt "$ESPERA_MAXIMA" ]; then
    echo "::warning::Retry-After pide ${espera}s (máximo ${ESPERA_MAXIMA}s): no se reintenta."
    break
  fi
  echo "Reintento en ${espera}s."
  sleep "$espera"
done

echo "::error::El backend respondió $codigo"
exit 1
