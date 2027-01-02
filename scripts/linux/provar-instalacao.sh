#!/bin/bash
# Prova de instalação em Linux, como uma pessoa a faria: sistema limpo, sem as bibliotecas do Chromium, com um utilizador normal.
# Num computador com Docker, na pasta da ferramenta:
#   docker run --rm --init -v "$PWD:/origem:ro" ubuntu:24.04 bash /origem/scripts/linux/provar-instalacao.sh
# Só corre num contentor: cria um utilizador e instala programas.
set -euo pipefail
passo() { printf '\n=== %s\n' "$*"; }
falhar() { echo "FALHOU: $*" >&2; exit 1; }

if [ "${1:-}" != pessoa ]; then
  [ "$(id -u)" = 0 ] && [ -d /origem ] && [ -f /.dockerenv ] || falhar 'este guião só corre como root num contentor Docker, com a ferramenta em /origem'
  passo "Preparar o sistema: $(. /etc/os-release && echo "$PRETTY_NAME")"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq && apt-get install -y -qq --no-install-recommends ca-certificates curl sudo > /dev/null
  # Node.js da página oficial, confirmado com a soma que ela publica
  base=https://nodejs.org/dist/latest-v22.x; cd /tmp
  case "$(uname -m)" in aarch64) arq=arm64 ;; *) arq=x64 ;; esac
  curl -fsSL --retry 3 "$base/SHASUMS256.txt" | grep -- "-linux-$arq.tar.gz\$" > soma; arquivo=$(awk '{print $2}' soma)
  curl -fsSL --retry 3 -O "$base/$arquivo"; sha256sum -c soma; tar -xzf "$arquivo" -C /usr/local --strip-components=1 --no-same-owner
  # Sem palavra-passe, no lugar de quem a escreveria
  useradd -m -s /bin/bash pessoa; echo 'pessoa ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/pessoa
  # Uma pasta com espaço, acentos e «%»: o atalho tem de a saber escrever
  destino='/home/pessoa/Ferramentas 100% úteis/auditoria-wcag'; mkdir -p "$destino"
  tar -C /origem --exclude=./node_modules --exclude=./.git -cf - . | tar -C "$destino" --no-same-owner -xf -
  chown -R pessoa: /home/pessoa
  exec sudo -H -u pessoa env LANG=C.UTF-8 bash "$destino/scripts/linux/provar-instalacao.sh" pessoa
fi

cd "$(dirname "$0")/../.."; raiz=$PWD
menu="$HOME/.local/share/applications/auditoria-wcag.desktop"; registo="$HOME/instalar.log"; comando='npx playwright install-deps chromium'

passo 'Instalar sem as bibliotecas do Chromium: tem de falhar e dizer o comando'
if npm run instalar > "$registo" 2>&1; then cat "$registo"; falhar 'a instalação terminou com sucesso sem as bibliotecas'; fi
tail -n 20 "$registo"
grep -qF 'faltam bibliotecas do sistema' "$registo" || falhar 'não explica que faltam bibliotecas'
grep -qE "^ +$comando\$" "$registo" || falhar 'não indica o comando das bibliotecas'
grep -qF 'instale o Google Chrome' "$registo" || falhar 'não indica a alternativa'
[ ! -e "$menu" ] || falhar 'criou o atalho apesar de não haver browser'
if npm run verificar > "$registo" 2>&1; then falhar '«npm run verificar» não deu pela falta do browser'; fi
grep -q '^FALTA  O browser não abre' "$registo" || { cat "$registo"; falhar '«npm run verificar» não explica a falta'; }

passo "Instalar as bibliotecas com o comando indicado: $comando"
$comando > "$registo" 2>&1 || { tail -n 30 "$registo"; falhar 'o comando indicado não funcionou'; }

passo 'Instalar outra vez: tem de correr bem'
sudo apt-get install -y -qq --no-install-recommends xvfb desktop-file-utils libglib2.0-bin xdg-user-dirs procps > /dev/null
ambiente="$HOME/Ambiente de trabalho"; mkdir -p "$ambiente" "$HOME/.config"; echo 'XDG_DESKTOP_DIR="$HOME/Ambiente de trabalho"' > "$HOME/.config/user-dirs.dirs"
npm run instalar > "$registo" 2>&1 || { tail -n 40 "$registo"; falhar 'a instalação não terminou'; }
tail -n 8 "$registo"
grep -q '"playwright":true' node_modules/.auditoria-browser.json || falhar 'não ficou guardado o browser que abriu'

passo 'Atalhos'
for f in "$menu" "$ambiente/auditoria-wcag.desktop"; do [ -f "$f" ] || falhar "falta o atalho $f"; desktop-file-validate "$f" || falhar "atalho inválido: $f"; done
cat "$menu"

passo 'Abrir pelo atalho'
sudo mkdir -p -m 1777 /tmp/.X11-unix
export DISPLAY=:99; Xvfb :99 -screen 0 1366x900x24 > /dev/null 2>&1 & ecra=$!
trap 'kill "$ecra" 2>/dev/null || true' EXIT
# Regista o endereço em vez de abrir um browser, que este sistema não tem
abertos="$HOME/abertos"; : > "$abertos"; printf '#!/bin/sh\necho "$1" >> "%s"\n' "$abertos" | sudo tee /usr/local/bin/xdg-open > /dev/null; sudo chmod +x /usr/local/bin/xdg-open
kill -0 "$ecra" || falhar 'o ecrã simulado não arrancou'
# O gio lê a linha Exec com o mesmo código do GNOME
abrir() { gio launch "$1" || falhar "o atalho não abriu: $1"; for _ in $(seq 60); do [ "$(wc -l < "$abertos")" -ge "$2" ] && return; sleep 0.5; done; cat "$HOME/Auditorias-WCAG/interface.log" || true; falhar 'o atalho não abriu o browser'; }
abrir "$menu" 1
grep -qx 'http://127.0.0.1:4787/' "$abertos" || falhar 'endereço errado'
abrir "$ambiente/auditoria-wcag.desktop" 2
[ "$(pgrep -fc 'bin/interface\.js')" = 1 ] || falhar 'há mais do que uma instância'
npm run verificar || falhar '«npm run verificar» encontrou uma falta'

passo 'Auditoria completa e fecho'
node scripts/linux/provar-auditoria.js

passo 'O Node.js mudou de sítio: o atalho explica'
if aviso=$(sh scripts/linux/iniciar.sh /nao/existe/node "$raiz/bin/iniciar.js" 2>&1); then falhar 'o atalho não deu erro'; fi
case "$aviso" in *'npm run atalho'*) ;; *) falhar "aviso inesperado: $aviso" ;; esac
passo 'Tudo certo'
