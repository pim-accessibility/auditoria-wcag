'use strict';
// Resultados do NVDA real (scripts/nvda/ler.js, em Windows). Aqui só se leem e se assinalam indícios: nunca mudam o estado de um critério.
const fs = require('fs');
const PAPEL = '(?:button|link|graphic|edit|combo box|check box|radio button|slider|spin button|list box|menu item|tab|toggle button|menu button|dialog)';
const ESTADO = '(?:clickable|not checked|checked|not pressed|pressed|expanded|collapsed|unavailable|required|invalid entry|multi line|has auto ?complete|read only|blank|focused|visited|same page|opens .*|sub ?menu|has details|selected|not selected|\\d+ of \\d+)';
const SEM_NOME = new RegExp(`^(?:${ESTADO}[\\s,]+)*${PAPEL}(?:[\\s,]+${ESTADO})*$`);
// O NVDA junta vários elementos na mesma linha e anuncia o papel antes (leitura) ou depois (Tab) do nome
const TEXTO = '(?:aqui|clique aqui|ver|ver mais|saber mais|saiba mais|ler mais|mais|aquí|haga clic aquí|ver más|leer más|saber más|más|más información|here|click here|more|read more|learn more)[.…]*';
const GENERICO = new RegExp(`(?:^|, )(?:link, (?:visited, )?${TEXTO}|${TEXTO}, (?:visited, )?link)(?:,|$)`, 'i');
function indicioNVDA(frase) { const f = String(frase).replace(/\s+/g, ' ').replace(/[\s,]+$/, '').trim(); return SEM_NOME.test(f) || /\bunlabell?ed graphic\b/i.test(f) ? 'sem-nome' : GENERICO.test(f) ? 'nome-generico' : null; }
// VoiceOver: o papel vem antes do nome («link Overview»), na língua do Mac. Uma imagem sem alternativa é lida pelo nome do ficheiro
const PAPEL_VO = '(?:visited link|link|image|unlabell?ed image|button|edit text|text field|unticked,? tick ?box|ticked,? tick ?box|(?:un)?checked,? checkbox|(?:un)?selected,? radio button|pop-?up button|menu pop-?up(?: button)?|slider|(?:hiperligação|ligação|enlace)(?: visitad[ao])?|imagem|imagen|botão|botón|campo de texto)';
const SEM_NOME_VO = new RegExp(`^${PAPEL_VO}(?:[\\s,]+${PAPEL_VO})*(?:[\\s,]+(?:dimmed|collapsed|expanded|required|blank|esbatido|recolhido|expandido|\\d+ (?:of|de) \\d+))*$`, 'i');
const FICHEIRO_VO = /(?:^|\s)\S+\.(?:gif|png|jpe?g|svg|webp|avif)(?:,?\s+(?:unlabell?ed\s+)?(?:image|imagem|imagen))$|^(?:image|imagem|imagen)\s+\S+\.(?:gif|png|jpe?g|svg|webp|avif)$/i;
const GENERICO_VO = new RegExp(`^(?:(?:visited )?link|hiperligação|ligação|enlace)[\\s,]+${TEXTO}(?:\\s+\\d+ (?:of|de) \\d+)?$`, 'i');
function indicioVO(frase) { const f = String(frase).replace(/\s+/g, ' ').replace(/[\s,.]+$/, '').trim(); return SEM_NOME_VO.test(f) || FICHEIRO_VO.test(f) ? 'sem-nome' : GENERICO_VO.test(f) ? 'nome-generico' : null; }
// Os leitores reais desta auditoria, pela ordem em que se apresentam
const reais = (datos) => [['NVDA', datos.nvda], ['VoiceOver', datos.voiceover]].filter(([, d]) => d).map(([nome, dados]) => ({ nome, dados, lidas: (dados.paginas || []).filter((p) => !p.erro) }));
function leer(ruta, indicio = indicioNVDA) {
  const d = typeof ruta === 'string' ? JSON.parse(fs.readFileSync(ruta, 'utf8')) : ruta;
  const marcar = (l) => (l || []).map((frase) => ({ frase, indicio: indicio(frase) }));
  return { version: d.version || null, erro: d.erro || null, paginas: (d.paginas || []).map((p) => ({ url: p.url, erro: p.erro || null, cortado: !!p.cortado, lectura: marcar(p.leitura), tabulacion: marcar(p.tab), titulos: p.titulos || [] })) };
}
module.exports = { leer, indicio: indicioNVDA, indicioVO, reais };
