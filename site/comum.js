'use strict';
// O resultado e a tabela das auditorias, iguais na página do GitHub e na versão instalada. O que muda entre as duas entra por parâmetros.
window.Comum = (() => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CRITERIOS = { 'con-errores': 'Com problemas confirmados', 'por-validar': 'Com situações por confirmar', 'revision-pendiente': 'Sem situações detetadas: falta a revisão manual', 'sin-errores-auto': 'Testes automáticos sem erros', 'sin-contenido': 'A ferramenta não encontrou o que testar: confirmar', 'no-testado': 'Não testado' };
  const LEITORES = [['nvda', 'NVDA'], ['voiceover', 'VoiceOver']];
  const LINGUAS = { es: 'espanhol', pt: 'português' };
  const data = (iso) => new Date(iso).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });
  const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
  const quando = (iso) => (iso ? data(iso) : '—');
  const decorre = (x) => !Acompanhar.FINAIS.includes(x.estado);
  const textoDuracao = (x) => (x.inicio ? Acompanhar.duracao((x.fim ? Date.parse(x.fim) : Date.now()) - Date.parse(x.inicio)) : '—');

  // ---------- tabela
  const CABECALHO = ['Projeto', 'Estado', 'Progresso', 'Páginas analisadas', 'Início', 'Última atualização', 'Ação'];
  const progresso = (x) => {
    if (x.progresso) return `<progress max="${x.progresso.total}" value="${x.progresso.feitas}" aria-label="Progresso de ${esc(x.nome)}"></progress>${x.progresso.percentagem} % <span class="sec">(${x.progresso.feitas} de ${x.progresso.total} tarefas)</span>`;
    return x.estado === 'concluida' || x.estado === 'com-erros' ? '100 %' : '—';
  };
  // Os endereços, a duração e os números dos problemas estão no resultado de cada auditoria
  const cel = (i, html) => `<td role="cell" data-r="${CABECALHO[i]}">${html}</td>`;
  const linha = (x) => `<tr role="row"><th scope="row" role="rowheader">${x.a ? `<a href="?auditoria=${esc(x.a.id)}" data-foco="v${esc(x.chave)}">${esc(x.nome)}</a>` : esc(x.nome)}</th>
        ${cel(1, `<span class="estado estado-${x.estado}">${Acompanhar.ESTADOS[x.estado]}</span>${x.detalhe ? `<br><span class="sec">${esc(x.detalhe)}</span>` : ''}`)}
        ${cel(2, `${progresso(x)}${decorre(x) && x.inicio ? `<br><span class="sec">Há <span data-duracao="${esc(x.chave)}">${textoDuracao(x)}</span></span>` : ''}`)}
        ${cel(3, x.paginas ? `${x.paginas.feitas} de ${x.paginas.total}` : '—')}${cel(4, esc(quando(x.inicio)))}${cel(5, decorre(x) ? hora(x.atualizada) : esc(quando(x.atualizada)))}
        ${cel(6, x.a ? `<button type="button" class="botao secundario pequeno" data-foco="b${esc(x.chave)}" data-remover="${esc(x.a.id)}">Remover<span class="visualmente-oculto"> ${esc(x.nome)}, ${esc(data(x.a.criada))}</span></button>` : x.ligacao ? `<a href="${esc(x.ligacao)}" data-foco="g${esc(x.chave)}">Ver a execução<span class="visualmente-oculto"> de ${esc(x.nome)}, no GitHub</span></a>` : '—')}</tr>`;
  let desenhado = '';
  // h: onde fica; l: linhas; n: quantas se podem remover
  function tabela(h, l, n, legenda) {
    const corpo = l.map(linha).join(''), novo = JSON.stringify([legenda, corpo, n]);
    if (novo === desenhado) return;
    desenhado = novo; const foco = h.contains(document.activeElement) ? document.activeElement.dataset.foco || document.activeElement.id : null;
    if (!l.length) { h.innerHTML = '<p>Ainda não há auditorias.</p>'; return; }
    // A tabela mantém-se e só o corpo muda, para não perder o deslocamento nem o foco de quem a está a ler
    if (!h.querySelector('table')) h.innerHTML = `<div class="tabela" id="regiao-historico" role="region" aria-labelledby="cap-historico" tabindex="-1"><table class="acompanhamento" role="table"><caption id="cap-historico"></caption><thead role="rowgroup"><tr role="row">${CABECALHO.map((c) => `<th scope="col" role="columnheader">${c}</th>`).join('')}</tr></thead><tbody role="rowgroup"></tbody></table></div><button type="button" class="botao secundario" id="remover-todas" data-remover="todas">Remover todas</button>`;
    h.querySelector('caption').textContent = legenda; h.querySelector('tbody').innerHTML = corpo; h.querySelector('#remover-todas').hidden = !n;
    if (foco && !h.contains(document.activeElement)) { const e = [...h.querySelectorAll('[data-foco]')].find((x) => x.dataset.foco === foco); (e || h.querySelector('#regiao-historico')).focus({ preventScroll: true }); }
  }
  function duracoes(l) { for (const x of l.filter((y) => decorre(y) && y.inicio)) { const c = document.querySelector(`[data-duracao="${x.chave}"]`); if (c) { const t = textoDuracao(x); if (c.textContent !== t) c.textContent = t; } } }

  // ---------- resultado
  // Motores que faltaram ou avisos: as páginas seguem a ordem dos endereços do pedido
  function avisoIncompleta(a) {
    const i = a.resumen.incompleta; if (!i) return '';
    const l = (is) => is.map((k) => esc(a.urls[k] || `Página ${k + 1}`)).join(', ');
    const itens = [(i.paginas || []).length ? `<li>Páginas não analisadas: ${l(i.paginas)}</li>` : '', i.qualweb.length ? `<li>Sem resultados do QualWeb: ${l(i.qualweb)}</li>` : '', i.navegador.length ? `<li>Sem resultados do axe/Playwright: ${l(i.navegador)}</li>` : '', i.avisos ? `<li>${i.avisos} ${i.avisos === 1 ? 'aviso' : 'avisos'} de análise</li>` : ''].join('');
    return `<div class="mensagem erro" id="aviso-incompleta"><p><strong>Auditoria incompleta.</strong> Não aparecerem erros não é um resultado limpo. O detalhe está no início do relatório.</p><ul>${itens}</ul></div>`;
  }
  // PDF ligados nas páginas: resultados à parte dos das páginas
  function blocoPdfs(a, base) {
    const p = a.pdfs; if (!p) return '';
    const texto = p.estado === 'erro' ? '<p class="mensagem erro">A validação dos PDF não terminou. Os resultados das páginas não são afetados.</p>'
      : p.estado === 'sem-pdf' ? '<p>Não foi encontrado nenhum PDF ligado nestas páginas.</p>'
      : `<dl class="resumo"><div><dt>PDF analisados</dt><dd>${p.total}</dd></div><div><dt>PDF com falhas</dt><dd>${p.comFalhas || 0}</dd></div></dl>${p.estado === 'incompleta' ? '<p class="mensagem erro">Uma parte não foi analisada. O motivo está no relatório dos PDF.</p>' : ''}`;
    return `<h3>PDF ligados nas páginas</h3>${texto}${a.ficheiros && a.ficheiros.pdfs && p.estado !== 'sem-pdf' ? `<p><a class="botao secundario" href="${base}${esc(a.ficheiros.pdfs)}">Abrir o relatório dos PDF</a></p>` : ''}`;
  }
  // a: ficha da auditoria; base: pasta dos ficheiros; nota: origem dos ficheiros ou login; mais: opções que só existem na versão instalada
  function resultado(a, { base, nota = '', mais = '' }) {
    const s = a.resumen, cab = `<p><strong>${esc(a.projeto)}</strong> · ${esc(data(a.criada))}</p>${nota ? `<p class="sec">${esc(nota)}</p>` : ''}`;
    const fim = Acompanhar.daFicha(a), dados = `${fim.inicio ? `<p>Duração: ${textoDuracao(fim)}.</p>` : ''}${(a.urls || []).length ? `<details><summary>Endereços analisados (${a.urls.length})</summary><ul class="enderecos">${a.urls.map((u) => `<li>${esc(u)}</li>`).join('')}</ul></details>` : ''}`;
    if (a.estado !== 'concluida') return `${cab}${dados}<p class="mensagem erro">${a.ilegivel ? '' : 'A auditoria não foi concluída. '}${esc(a.erro)}</p>${a.execucao ? `<p><a href="${esc(a.execucao)}">Ver o registo da execução</a></p>` : ''}${blocoPdfs(a, base)}${mais}`;
    const f = a.ficheiros, nome = `auditoria-${esc(a.id)}`;
    return `${cab}${dados}
        ${a.falhadas && a.falhadas.length ? `<div class="mensagem erro"><p>Páginas não analisadas:</p><ul>${a.falhadas.map((p) => `<li>${esc(p.url)}: ${esc(p.motivo)}</li>`).join('')}</ul></div>` : ''}
        ${avisoIncompleta(a)}${a.emFalta && a.emFalta.length ? `<p class="mensagem erro">Não foi possível gerar: ${a.emFalta.map((x) => ({ pdf: 'PDF', xlsx: 'Excel', auditor: 'o relatório do auditor' }[x] || esc(x))).join(' e ')}. Os outros ficheiros estão completos.</p>` : ''}
        <h3>Problemas distintos</h3>
        <dl class="resumo"><div><dt>Problemas confirmados pela ferramenta</dt><dd>${(s.entradas || s.patrones).confirmado}</dd></div><div><dt>Situações por confirmar</dt><dd>${(s.entradas || s.patrones).validar}</dd></div>${s.entradas && s.entradas.alarmes ? `<div><dt>Prováveis falsos alarmes</dt><dd>${s.entradas.alarmes}</dd></div>` : ''}
        <div><dt>Páginas analisadas</dt><dd>${s.paginas}</dd></div>${s.leitor ? `<div><dt>Indícios do leitor virtual</dt><dd>${s.leitor.indicios}</dd></div>` : ''}${LEITORES.map(([k, n]) => (s[k] && s[k].paginas ? `<div><dt>Indícios do ${n}</dt><dd>${s[k].indicios}</dd></div>` : '')).join('')}</dl>
        ${LEITORES.map(([k, n]) => (s[k] && !s[k].paginas ? `<p class="mensagem erro">O ${n} não conseguiu ler as páginas. O motivo está no relatório.</p>` : '')).join('')}
        <details><summary>Estado dos 55 critérios</summary><ul>${Object.entries(s.criterios).map(([k, v]) => `<li>${esc(CRITERIOS[k] || k)}: ${v}</li>`).join('')}</ul></details>
        <p>Nenhum critério é marcado como conforme: a decisão final é do auditor.</p>
        ${blocoPdfs(a, base)}
        ${f.auditor ? `<h3>Rever e criar o relatório final</h3><p>Confirme cada problema e cada critério, acrescente o que encontrar e descarregue o relatório para entregar.</p><p><a class="botao" href="${base}${f.auditor}">Rever a auditoria</a></p>` : ''}
        ${a.manuais === false ? '' : `<h3>Testes manuais</h3><p>Faça os testes manuais, aponte os erros e gere o relatório final com tudo junto.</p><p><a class="botao" href="validar.html?auditoria=${esc(a.id)}">Fazer os testes manuais</a></p>`}
        ${f.html ? `<h3>Transferir o relatório automático em ${LINGUAS[a.idioma]}</h3>
        <ul class="acoes">
          ${f.pdf ? `<li><a class="botao" href="${base}${f.pdf}" download="${nome}.pdf">Transferir PDF</a></li>` : ''}
          ${f.anexos ? `<li><a class="botao" href="${base}${f.anexos}" download="${nome}-anexos.pdf">Transferir anexos em PDF</a></li>` : ''}
          ${f.xlsx ? `<li><a class="botao" href="${base}${f.xlsx}" download="${nome}.xlsx">Transferir Excel</a></li>` : ''}
          <li><a class="botao" href="${base}${f.zip}" download="${nome}.zip">Transferir tudo (ZIP com HTML)</a></li>
          <li><a class="botao secundario" href="${base}${f.html}">Abrir o relatório automático</a></li>
        </ul>` : ''}${mais}
        ${f.auditor || f.html ? `<h3>${f.auditor ? 'Relatório do auditor' : 'Relatório automático'}</h3>
        <iframe class="moldura" title="${f.auditor ? 'Relatório do auditor' : 'Relatório automático'}: ${esc(a.projeto)}" src="${base}${f.auditor || f.html}"></iframe>` : ''}
        <p class="ajuda">Identificador: ${esc(a.id)}</p>`;
  }
  // As ligações externas do relatório (W3C) não abrem dentro da moldura: passam a abrir na página inteira
  function moldura(r) { const m = r.querySelector('.moldura'); if (m) m.addEventListener('load', () => { try { m.contentDocument.querySelectorAll('a[href^="http"]').forEach((l) => { l.target = '_top'; }); } catch (x) { /* moldura inacessível */ } }); }
  return { esc, data, hora, decorre, textoDuracao, LINGUAS, tabela, duracoes, resultado, moldura };
})();
