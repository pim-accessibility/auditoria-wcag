#!/bin/sh
# Comando do atalho de Linux: iniciar.sh <node> <launcher>
# Se o Node.js mudou de sítio (por exemplo, com o nvm), o atalho deixaria de abrir sem dizer nada. Aqui explica-se o que fazer.
if [ -x "$1" ]; then exec "$@"; fi
pasta=$(dirname "$(dirname "$2")")
texto="O Node.js mudou de sítio e o atalho já não o encontra. Abra um terminal na pasta $pasta e escreva: npm run atalho"
echo "$texto" >&2
zenity --error --no-markup --title="Auditoria WCAG" --text="$texto" 2>/dev/null ||
  kdialog --title "Auditoria WCAG" --error "$texto" 2>/dev/null ||
  notify-send --urgency=critical "Auditoria WCAG" "$texto" 2>/dev/null
exit 1
