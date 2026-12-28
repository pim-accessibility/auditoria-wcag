#!/usr/bin/env bash
# Atualiza o ramo «relatorios», que tem sempre um único commit: remover uma auditoria retira-a também do histórico do ramo.
# Uso: publicar.sh guardar <pasta> | publicar.sh apagar <ficheiro com um id por linha> <fichas removidas.json>
set -euo pipefail
acao="$1"; aqui="$(cd "$(dirname "$0")" && pwd)"
if [ "$acao" = guardar ]; then alvo="$(cd "$2" && pwd)"; ids=("$(node -p 'require(process.argv[1]).id' "$alvo/ficha.json")")
elif [ "$acao" = apagar ]; then ids=(); while IFS= read -r linha || [ -n "$linha" ]; do ids+=("$linha"); done < "$2"; fichas="$3"   # sem mapfile: o macOS traz o Bash 3.2
else echo "Ação desconhecida"; exit 1; fi
[ "${#ids[@]}" -gt 0 ] || { echo "Nenhum identificador"; exit 1; }
for id in "${ids[@]}"; do [[ "$id" =~ ^[0-9]{8}-[0-9]{4}-[0-9a-f]{6}$ ]] || { echo "Identificador inválido"; exit 1; }; done
remoto="${REMOTO:-https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git}"

for tentativa in 1 2 3 4 5 6; do
  dir="$(mktemp -d)"
  git -C "$dir" init -q -b relatorios
  git -C "$dir" config user.name "github-actions[bot]"
  git -C "$dir" config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  anterior=""
  if git -C "$dir" fetch -q --depth 1 "$remoto" refs/heads/relatorios 2>/dev/null; then
    anterior="$(git -C "$dir" rev-parse FETCH_HEAD)"
    git -C "$dir" checkout -q FETCH_HEAD -- . 2>/dev/null || true
  elif ! existe="$(git ls-remote "$remoto" refs/heads/relatorios)" || [ -n "$existe" ]; then
    sleep $((tentativa * 2)); continue   # o ramo existe mas não foi lido, ou não se sabe se existe: nunca o substituir por um vazio
  fi
  if [ "$acao" = guardar ]; then rm -rf "${dir:?}/${ids[0]}"; cp -R "$alvo" "$dir/${ids[0]}"
  else
    node -e 'const fs=require("fs");const [d,s,...i]=process.argv.slice(1);fs.writeFileSync(s,JSON.stringify(i.filter((x)=>fs.existsSync(`${d}/${x}/ficha.json`)).map((x)=>JSON.parse(fs.readFileSync(`${d}/${x}/ficha.json`,"utf8")))))' "$dir" "$fichas" "${ids[@]}"
    for id in "${ids[@]}"; do rm -rf "${dir:?}/$id"; done
  fi
  node "$aqui/indice.js" "$dir"
  git -C "$dir" add -A
  git -C "$dir" commit -q --allow-empty -m "Relatórios de auditoria"
  if git -C "$dir" push -q --force-with-lease="refs/heads/relatorios:$anterior" "$remoto" HEAD:refs/heads/relatorios; then echo "Ramo relatorios atualizado ($acao)"; exit 0; fi
  echo "Outra execução atualizou o ramo ao mesmo tempo; nova tentativa ($tentativa)"; sleep $((tentativa * 2))
done
echo "Não foi possível atualizar o ramo relatorios"; exit 1
