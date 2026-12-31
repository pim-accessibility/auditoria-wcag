'use strict';
// Página pública: cria o pedido (issue pré-preenchida), espera pelo relatório e mostra-o. Não guarda nem pede palavras-passe ou tokens.
(async () => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CRITERIOS = { 'con-errores': 'Com problemas confirmados', 'por-validar': 'Com situações por confirmar', 'revision-pendiente': 'Sem situações detetadas: falta a revisão manual', 'sin-errores-auto': 'Testes automáticos sem erros', 'sin-contenido': 'A ferramenta não encontrou o que testar: confirmar', 'no-testado': 'Não testado' };
  const LINGUAS = { es: 'espanhol', pt: 'português' };
  const data = (iso) => new Date(iso).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });
  const memoria = { ler() { try { return JSON.parse(localStorage.getItem('auditoria-pedido')); } catch (e) { return null; } }, gravar(v) { try { if (v) localStorage.setItem('auditoria-pedido', JSON.stringify(v)); else localStorage.removeItem('auditoria-pedido'); } catch (e) { /* sem armazenamento: só perde a espera ao recarregar */ } } };

  let repo = '';
  try { repo = (await (await fetch('config.json')).json()).repositorio; } catch (e) { const [, r] = location.pathname.split('/'); repo = `${location.hostname.split('.')[0]}/${r}`; }
  const GH = `https://github.com/${repo}`;
  $('#ligacao-repo').href = GH;

  // ---------- histórico
  let auditorias = [];
  async function carregar() {
    const r = await fetch(`relatorios/indice.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`erro ${r.status}`);
    auditorias = (await r.json()).auditorias;
    return auditorias;
  }
  const seguro = (id) => /^[\w-]+$/.test(id);
  // Auditorias que se pediu para remover: { id: { t: quando, run: execução } }. Fica no navegador, para não voltarem a aparecer ao recarregar
  let aRemover = {}; try { const x = JSON.parse(localStorage.getItem('auditorias-a-remover')); if (x && typeof x === 'object' && !Array.isArray(x)) aRemover = Object.fromEntries(Object.entries(x).filter(([id, y]) => seguro(id) && y && y.t > 0)); } catch (e) { /* sem armazenamento */ }
  const gravarRemocao = () => { try { localStorage.setItem('auditorias-a-remover', JSON.stringify(aRemover)); } catch (e) { /* só se perde ao recarregar */ } };
  const naTabela = () => auditorias.filter((a) => seguro(a.id) && !aRemover[a.id]);
  // Linhas: primeiro o que está a decorrer, depois o que já foi publicado
  const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
  const quando = (iso) => (iso ? data(iso) : '—');
  function linhas() {
    const l = execucoes.filter((x) => !publicada(x.run) && !Object.values(aRemover).some((y) => y.run === x.run.id)).map((x) => ({ chave: `r${x.run.id}`, nome: x.run.display_title.replace(/^\[Auditoria\]\s*/, ''), urls: x.urls, ligacao: x.run.html_url, ...Acompanhar.daExecucao(x.run, x.jobs, x.urls ? x.urls.length : null) }));
    const p = memoria.ler();
    if (p && !$('#sec-espera').hidden && !auditorias.some((a) => a.pedido === p.pedido) && !execucoes.some((x) => daEspera(x.run, p))) l.unshift({ chave: `p${p.pedido}`, nome: p.projeto, urls: p.urls || null, estado: 'aguardar', detalhe: 'Falta confirmar o pedido no GitHub', inicio: null, fim: null, atualizada: new Date(p.criado).toISOString(), paginas: null, progresso: null });
    return [...l, ...naTabela().map((a) => ({ chave: a.id, a, nome: a.projeto, urls: a.urls, ...Acompanhar.daFicha(a) }))];
  }
  const decorre = (x) => !Acompanhar.FINAIS.includes(x.estado);
  const textoDuracao = (x) => (x.inicio ? Acompanhar.duracao((x.fim ? Date.parse(x.fim) : Date.now()) - Date.parse(x.inicio)) : '—');
  const progresso = (x) => {
    if (x.progresso) return `<progress max="${x.progresso.total}" value="${x.progresso.feitas}" aria-label="Progresso de ${esc(x.nome)}"></progress>${x.progresso.percentagem} % <span class="sec">(${x.progresso.feitas} de ${x.progresso.total} tarefas)</span>`;
    return x.estado === 'concluida' || x.estado === 'com-erros' ? '100 %' : '—';
  };
  // Os endereços, a duração e os números dos problemas estão no resultado de cada auditoria
  const cel = (i, html) => `<td role="cell" data-r="${CABECALHO[i]}">${html}</td>`;
  const linha = (x) => `<tr role="row"><th scope="row" role="rowheader">${x.a ? `<a href="?auditoria=${x.a.id}" data-foco="v${x.chave}">${esc(x.nome)}</a>` : esc(x.nome)}</th>
        ${cel(1, `<span class="estado estado-${x.estado}">${Acompanhar.ESTADOS[x.estado]}</span>${x.detalhe ? `<br><span class="sec">${esc(x.detalhe)}</span>` : ''}`)}
        ${cel(2, `${progresso(x)}${decorre(x) && x.inicio ? `<br><span class="sec">Há <span data-duracao="${x.chave}">${textoDuracao(x)}</span></span>` : ''}`)}
        ${cel(3, x.paginas ? `${x.paginas.feitas} de ${x.paginas.total}` : '—')}${cel(4, esc(quando(x.inicio)))}${cel(5, decorre(x) ? hora(x.atualizada) : esc(quando(x.atualizada)))}
        ${cel(6, x.a ? `<button type="button" class="botao secundario pequeno" data-foco="b${x.chave}" data-remover="${x.a.id}">Remover<span class="visualmente-oculto"> ${esc(x.nome)}, ${esc(data(x.a.criada))}</span></button>` : x.ligacao ? `<a href="${esc(x.ligacao)}" data-foco="g${x.chave}">Ver a execução<span class="visualmente-oculto"> de ${esc(x.nome)}, no GitHub</span></a>` : '—')}</tr>`;
  const CABECALHO = ['Projeto', 'Estado', 'Progresso', 'Páginas analisadas', 'Início', 'Última atualização', 'Ação'];
  let desenhado = '', vistos = null;
  function desenhar() {
    const l = linhas(), n = naTabela().length, corpo = l.map(linha).join(''), sem = l.length - n;
    const legenda = `${n} ${n === 1 ? 'auditoria guardada' : 'auditorias guardadas'}${sem ? ` e ${sem} sem relatório publicado` : ''}, da mais recente para a mais antiga`;
    const novo = JSON.stringify([legenda, corpo, n]);
    if (novo !== desenhado) {
      desenhado = novo; const h = $('#historico'), foco = h.contains(document.activeElement) ? document.activeElement.dataset.foco || document.activeElement.id : null;
      if (!l.length) h.innerHTML = '<p>Ainda não há auditorias.</p>';
      else {
        // A tabela mantém-se e só o corpo muda, para não perder o deslocamento nem o foco de quem a está a ler
        if (!h.querySelector('table')) h.innerHTML = `<div class="tabela" id="regiao-historico" role="region" aria-labelledby="cap-historico" tabindex="-1"><table class="acompanhamento" role="table"><caption id="cap-historico"></caption><thead role="rowgroup"><tr role="row">${CABECALHO.map((c) => `<th scope="col" role="columnheader">${c}</th>`).join('')}</tr></thead><tbody role="rowgroup"></tbody></table></div><button type="button" class="botao secundario" id="remover-todas" data-remover="todas">Remover todas</button>`;
        h.querySelector('caption').textContent = legenda; h.querySelector('tbody').innerHTML = corpo; $('#remover-todas').hidden = !n;
        if (foco && !h.contains(document.activeElement)) { const e = [...h.querySelectorAll('[data-foco]')].find((x) => x.dataset.foco === foco); (e || $('#regiao-historico')).focus({ preventScroll: true }); }
      }
    }
    // Só se anunciam as mudanças de estado, não cada contagem
    const agora = new Map(l.map((x) => [x.a && x.a.execucao ? `r${(/(\d+)$/.exec(x.a.execucao) || [])[1]}` : x.chave, x]));
    if (vistos) { const m = [...agora].filter(([k, x]) => vistos.has(k) ? vistos.get(k) !== x.estado : decorre(x)).map(([, x]) => `${x.nome}: ${Acompanhar.ESTADOS[x.estado]}`); if (m.length) $('#anuncio-estado').textContent = m.join('. '); }
    vistos = new Map([...agora].map(([k, x]) => [k, x.estado]));
  }
  // A duração do que está a decorrer avança sem consultar nada
  setInterval(() => { if (document.hidden) return; for (const x of linhas().filter((y) => decorre(y) && y.inicio)) { const c = document.querySelector(`[data-duracao="${x.chave}"]`); if (c) { const t = textoDuracao(x); if (c.textContent !== t) c.textContent = t; } } }, 5000);

  // ---------- execuções no GitHub: API pública, 60 consultas por hora sem sessão
  let execucoes = [], quota = { restantes: null, renova: 0 }, listadas = 0, proxima = 0, aConsultar = false;
  const publicada = (run) => auditorias.some((a) => new RegExp(`/actions/runs/${run.id}$`).test(a.execucao || ''));
  const daEspera = (run, p) => run.display_title === p.titulo && Date.parse(run.created_at) > p.criado - 120000;
  async function api(caminho) {
    const r = await fetch(`https://api.github.com/repos/${repo}/${caminho}`, { cache: 'no-store' }), c = (n) => r.headers.get(n);
    if (c('x-ratelimit-remaining') !== null) quota = { restantes: +c('x-ratelimit-remaining'), renova: +c('x-ratelimit-reset') * 1000 };
    if (!r.ok) throw new Error(`GitHub: erro ${r.status}`);
    return r.json();
  }
  const aDecorrer = () => execucoes.filter((x) => x.run.status !== 'completed');
  async function consultar() {
    if (aConsultar) return; aConsultar = true; let falha = null, consultas = 1;
    try {
      const p = memoria.ler(), espera = p && !$('#sec-espera').hidden && !execucoes.some((x) => daEspera(x.run, p));
      if (!listadas || espera || Date.now() - listadas > 290000) {
        const runs = (await api('actions/workflows/auditar.yml/runs?per_page=20')).workflow_runs, antes = execucoes; listadas = Date.now();
        // Interessa o que decorre, o que acabou há pouco sem estar publicado e o que falhou nos últimos sete dias. «skipped» é um pedido de outro tipo
        execucoes = runs.filter((r) => r.conclusion !== 'skipped' && !publicada(r) && (r.status !== 'completed' || Date.now() - Date.parse(r.updated_at) < (r.conclusion === 'success' ? 1800000 : 7 * 86400000))).map((run) => ({ jobs: null, urls: null, ...antes.find((x) => x.run.id === run.id), run }));
        const novas = execucoes.filter((x) => !x.urls && !x.procurada && x.run.event === 'issues');
        if (novas.length) { const issues = await api('issues?state=all&per_page=30'); for (const x of novas) { x.procurada = true; const i = Acompanhar.issueDe(x.run, issues), d = i && Acompanhar.lerPedido(i.body); if (d && d.urls.length) x.urls = d.urls; } }
      }
      const ativas = aDecorrer().slice(0, 3); consultas = Math.max(1, ativas.length);
      for (const x of ativas) {
        x.jobs = (await api(`actions/runs/${x.run.id}/jobs?per_page=50`)).jobs;
        // Tudo terminado: a execução tem de ser lida outra vez para se saber como acabou
        if (x.jobs.length > 1 && x.jobs.every((j) => j.status === 'completed')) x.run = await api(`actions/runs/${x.run.id}`);
        else if (x.jobs.some((j) => j.status === 'in_progress')) x.run = { ...x.run, status: 'in_progress' };
      }
    } catch (e) { falha = e; } finally { aConsultar = false; }
    const espera = memoria.ler() && !$('#sec-espera').hidden;
    const ms = Acompanhar.intervalo({ ativas: aDecorrer().length > 0 || espera, consultas, ...quota, agora: Date.now() }); proxima = Date.now() + ms;
    $('#verificado').textContent = falha ? `Não foi possível ver o estado no GitHub${quota.restantes === 0 ? ': foi atingido o limite de consultas por hora' : ''}. Nova tentativa às ${hora(new Date(proxima).toISOString())}.` : `Estado verificado às ${hora(new Date().toISOString())}. Próxima verificação às ${hora(new Date(proxima).toISOString())}.`;
    desenhar();
  }
  let relida = 0;
  async function ciclo() {
    if (!document.hidden) {
      if (Date.now() >= proxima) await consultar().catch(() => {});
      // Terminada mas por publicar: o índice é um ficheiro da própria página e não gasta consultas
      if (execucoes.some((x) => x.run.status === 'completed' && x.run.conclusion === 'success' && !publicada(x.run)) && Date.now() - relida > 15000) { relida = Date.now(); try { await carregar(); desenhar(); } catch (e) { /* falha de rede passageira */ } }
    }
    setTimeout(ciclo, 5000);
  }

  // Motores que faltaram ou avisos: as páginas seguem a ordem dos endereços do pedido
  function avisoIncompleta(a) {
    const i = a.resumen.incompleta; if (!i) return '';
    const l = (is) => is.map((k) => esc(a.urls[k] || `Página ${k + 1}`)).join(', ');
    const itens = [(i.paginas || []).length ? `<li>Páginas não analisadas: ${l(i.paginas)}</li>` : '', i.qualweb.length ? `<li>Sem resultados do QualWeb: ${l(i.qualweb)}</li>` : '', i.navegador.length ? `<li>Sem resultados do axe/Playwright: ${l(i.navegador)}</li>` : '', i.avisos ? `<li>${i.avisos} ${i.avisos === 1 ? 'aviso' : 'avisos'} de análise</li>` : ''].join('');
    return `<div class="mensagem erro"><p><strong>Auditoria incompleta.</strong> Não aparecerem erros não é um resultado limpo. O detalhe está no início do relatório.</p><ul>${itens}</ul></div>`;
  }

  // PDF ligados nas páginas: resultados à parte dos das páginas
  function blocoPdfs(a, base) {
    const p = a.pdfs; if (!p) return '';
    const texto = p.estado === 'erro' ? '<p class="mensagem erro">A validação dos PDF não terminou. Os resultados das páginas não são afetados.</p>'
      : p.estado === 'sem-pdf' ? '<p>Não foi encontrado nenhum PDF ligado nestas páginas.</p>'
      : `<dl class="resumo"><div><dt>PDF analisados</dt><dd>${p.total}</dd></div><div><dt>PDF com falhas</dt><dd>${p.comFalhas || 0}</dd></div></dl>${p.estado === 'incompleta' ? '<p class="mensagem erro">Uma parte não foi analisada. O motivo está no relatório dos PDF.</p>' : ''}`;
    return `<h3>PDF ligados nas páginas</h3>${texto}${a.ficheiros && a.ficheiros.pdfs && p.estado !== 'sem-pdf' ? `<p><a class="botao secundario" href="${base}${esc(a.ficheiros.pdfs)}">Abrir o relatório dos PDF</a></p>` : ''}`;
  }

  // ---------- resultado: números, transferências e relatório na própria página
  function mostrar(a, focar) {
    const base = `relatorios/${a.id}/`, s = a.resumen;
    const cab = `<p><strong>${esc(a.projeto)}</strong> · ${esc(data(a.criada))}</p>`;
    const fim = Acompanhar.daFicha(a), dados = `${fim.inicio ? `<p>Duração: ${textoDuracao(fim)}.</p>` : ''}${(a.urls || []).length ? `<details><summary>Endereços analisados (${a.urls.length})</summary><ul class="enderecos">${a.urls.map((u) => `<li>${esc(u)}</li>`).join('')}</ul></details>` : ''}`;
    if (a.estado !== 'concluida') {
      $('#resultado').innerHTML = `${cab}${dados}<p class="mensagem erro">A auditoria não foi concluída. ${esc(a.erro)}</p>${a.execucao ? `<p><a href="${esc(a.execucao)}">Ver o registo da execução</a></p>` : ''}${blocoPdfs(a, base)}`;
    } else {
      const f = a.ficheiros, nome = `auditoria-${a.id}`;
      $('#resultado').innerHTML = `${cab}${dados}
        ${a.falhadas && a.falhadas.length ? `<div class="mensagem erro"><p>Páginas não analisadas:</p><ul>${a.falhadas.map((p) => `<li>${esc(p.url)}: ${esc(p.motivo)}</li>`).join('')}</ul></div>` : ''}
        ${avisoIncompleta(a)}${a.emFalta ? `<p class="mensagem erro">Não foi possível gerar: ${a.emFalta.map((x) => ({ pdf: 'PDF', xlsx: 'Excel', auditor: 'o relatório do auditor' }[x] || esc(x))).join(' e ')}. Os outros ficheiros estão completos.</p>` : ''}
        <h3>Problemas distintos</h3>
        <dl class="resumo"><div><dt>Problemas confirmados pela ferramenta</dt><dd>${(s.entradas || s.patrones).confirmado}</dd></div><div><dt>Situações por confirmar</dt><dd>${(s.entradas || s.patrones).validar}</dd></div>${s.entradas && s.entradas.alarmes ? `<div><dt>Prováveis falsos alarmes</dt><dd>${s.entradas.alarmes}</dd></div>` : ''}
        <div><dt>Páginas analisadas</dt><dd>${s.paginas}</dd></div>${s.leitor ? `<div><dt>Indícios do leitor virtual</dt><dd>${s.leitor.indicios}</dd></div>` : ''}${s.nvda && s.nvda.paginas ? `<div><dt>Indícios do NVDA</dt><dd>${s.nvda.indicios}</dd></div>` : ''}</dl>
        ${s.nvda && !s.nvda.paginas ? '<p class="mensagem erro">O NVDA não conseguiu ler as páginas. O motivo está na secção NVDA do relatório.</p>' : ''}
        <details><summary>Estado dos 55 critérios</summary><ul>${Object.entries(s.criterios).map(([k, v]) => `<li>${esc(CRITERIOS[k] || k)}: ${v}</li>`).join('')}</ul></details>
        <p>Nenhum critério é marcado como conforme: a decisão final é do auditor.</p>
        ${blocoPdfs(a, base)}
        ${f.auditor ? `<h3>Rever e criar o relatório final</h3><p>Confirme cada problema e cada critério, acrescente o que encontrar e descarregue o relatório para entregar.</p><p><a class="botao" href="${base}${f.auditor}">Rever a auditoria</a></p>` : ''}
        <h3>Testes manuais</h3><p>Faça os testes manuais, aponte os erros e gere o relatório final com tudo junto.</p><p><a class="botao" href="validar.html?auditoria=${a.id}">Fazer os testes manuais</a></p>
        <h3>Transferir o relatório automático em ${LINGUAS[a.idioma]}</h3>
        <ul class="acoes">
          ${f.pdf ? `<li><a class="botao" href="${base}${f.pdf}" download="${nome}.pdf">Transferir PDF</a></li>` : ''}
          ${f.anexos ? `<li><a class="botao" href="${base}${f.anexos}" download="${nome}-anexos.pdf">Transferir anexos em PDF</a></li>` : ''}
          ${f.xlsx ? `<li><a class="botao" href="${base}${f.xlsx}" download="${nome}.xlsx">Transferir Excel</a></li>` : ''}
          <li><a class="botao" href="${base}${f.zip}" download="${nome}.zip">Transferir tudo (ZIP com HTML)</a></li>
          <li><a class="botao secundario" href="${base}${f.html}">Abrir o relatório automático</a></li>
        </ul>
        <h3>${f.auditor ? 'Relatório do auditor' : 'Relatório automático'}</h3>
        <iframe class="moldura" title="${f.auditor ? 'Relatório do auditor' : 'Relatório automático'}: ${esc(a.projeto)}" src="${base}${f.auditor || f.html}"></iframe>
        <p class="ajuda">Identificador: ${esc(a.id)}</p>`;
      // As ligações externas do relatório (W3C) não abrem dentro da moldura: passam a abrir na página inteira
      if ($('.moldura')) $('.moldura').addEventListener('load', (e) => { try { e.target.contentDocument.querySelectorAll('a[href^="http"]').forEach((l) => { l.target = '_top'; }); } catch (x) { /* moldura inacessível */ } });
    }
    $('#sec-resultado').hidden = false;
    document.title = `${a.projeto} · Auditoria WCAG 2.2 A/AA`;
    if (focar) $('#t-resultado').focus();
  }

  // ---------- remover: cria o pedido no GitHub e espera que as auditorias saiam da lista
  let relogioRemocao = null;
  $('#historico').addEventListener('click', (e) => {
    const b = e.target.closest('[data-remover]'); if (!b) return;
    const alvo = b.dataset.remover === 'todas' ? naTabela().slice(0, 200) : auditorias.filter((a) => a.id === b.dataset.remover);
    if (!alvo.length) return;
    $('#t-confirmar').textContent = alvo.length === 1 ? `Remover «${alvo[0].projeto}»?` : `Remover ${alvo.length} auditorias?`;
    $('#d-confirmar').innerHTML = `<p>Apaga o relatório, as capturas, o registo da execução e as suas anotações dos testes manuais neste navegador. Não é possível recuperar.</p><p>O GitHub abre num novo separador. Carregue lá em «Create» para confirmar. Sem isso, volta à tabela passados 30 minutos.</p>`;
    $('#confirmar-sim').onclick = () => { $('#confirmar').close(); pedirRemocao(alvo.map((a) => a.id)); };
    $('#confirmar').showModal(); $('#confirmar-nao').focus();
  });
  $('#confirmar-nao').addEventListener('click', () => $('#confirmar').close());
  function pedirRemocao(ids) {
    const corpo = `Pedido para remover auditorias. Carregue em «Create» para confirmar.\n\n\`\`\`json\n${JSON.stringify({ remover: ids })}\n\`\`\`\n`;
    window.open(`${GH}/issues/new?title=${encodeURIComponent('[Remover] Auditorias')}&body=${encodeURIComponent(corpo)}`, '_blank', 'noopener');
    // Saem logo da tabela. Só se dão por removidas quando deixarem de estar publicadas; se isso não acontecer, voltam a aparecer
    for (const a of auditorias) if (ids.includes(a.id)) aRemover[a.id] = { t: Date.now(), run: Number((/(\d+)$/.exec(a.execucao || '') || [])[1]) || 0 };
    gravarRemocao(); fecharResultado(ids); desenhar(); avisoRemocao(); $('#t-historico').focus(); verRemocao(15000);
  }
  function fecharResultado(ids) { if (ids.includes(new URLSearchParams(location.search).get('auditoria'))) { history.replaceState(null, '', location.pathname); $('#sec-resultado').hidden = true; $('#resultado').innerHTML = ''; document.title = 'Auditoria WCAG 2.2 A/AA'; } }
  function avisoRemocao(antes = '') {
    const n = Object.keys(aRemover).length, texto = n ? `${n === 1 ? 'Uma auditoria saiu' : `${n} auditorias saíram`} da tabela. Para apagar de vez, confirme no GitHub com «Create».` : '', novo = [antes, texto].filter(Boolean).join(' ');
    if ($('#remocao').textContent !== novo) $('#remocao').textContent = novo; $('#repor').hidden = !n;
  }
  $('#repor').addEventListener('click', () => { aRemover = {}; gravarRemocao(); desenhar(); avisoRemocao('As auditorias voltaram à tabela. Se já confirmou no GitHub, serão apagadas na mesma.'); $('#t-historico').focus(); });
  function verRemocao(ms) {
    clearTimeout(relogioRemocao); if (!Object.keys(aRemover).length) return;
    relogioRemocao = setTimeout(async () => {
      try { await carregar(); conferirRemocao(); } catch (x) { /* falha de rede passageira: volta a tentar */ }
      verRemocao(15000);
    }, ms);
  }
  // Compara o que se pediu para remover com o que está publicado
  function conferirRemocao() {
    const feitas = [], falhadas = [];
    for (const [id, x] of Object.entries(aRemover)) {
      if (!auditorias.some((a) => a.id === id)) { feitas.push(id); execucoes = execucoes.filter((y) => y.run.id !== x.run); window.Validacao.armazem.apagar(id).catch(() => {}); } else if (Date.now() - x.t > 1800000) falhadas.push(id); else continue;
      delete aRemover[id];
    }
    if (!feitas.length && !falhadas.length) return; gravarRemocao(); desenhar();
    avisoRemocao([feitas.length ? (feitas.length === 1 ? 'Auditoria removida.' : `${feitas.length} auditorias removidas.`) : '', falhadas.length ? `${falhadas.length === 1 ? 'Uma auditoria voltou' : `${falhadas.length} auditorias voltaram`} à tabela: a remoção não foi confirmada no GitHub.` : ''].filter(Boolean).join(' '));
  }

  // ---------- espera pelo relatório
  let relogio = null;
  const estado = (t) => { const e = $('#espera-estado'); if (e.textContent !== t) e.textContent = t; };
  function pararEspera() { clearTimeout(relogio); relogio = null; memoria.gravar(null); $('#sec-espera').hidden = true; desenhar(); }
  function esperar(p, focar) {
    clearTimeout(relogio); proxima = Math.min(proxima, Date.now() + 20000);
    $('#espera-projeto').textContent = p.projeto;
    $('#espera-pedido').href = p.ligacao; $('#espera-pedido').textContent = `${p.copiar ? 'Abrir' : 'Abrir de novo'} o pedido no GitHub (novo separador)`;
    $('#espera-copiar').hidden = !p.copiar; $('#copiar-manual').hidden = true; $('#copiado').textContent = ''; $('#texto-pedido').value = p.copiar || ''; $('#espera-execucoes').href = `${GH}/actions/workflows/auditar.yml`;
    $('#sec-espera').hidden = false;
    estado('À espera que confirme o pedido no GitHub.');
    if (focar) $('#t-espera').focus();
    desenhar();
    const ver = async () => {
      try {
        await carregar();
        const a = auditorias.find((x) => x.pedido === p.pedido);
        if (a) { pararEspera(); desenhar(); history.replaceState(null, '', `?auditoria=${a.id}`); mostrar(a, true); return; }
        const e = execucoes.find((x) => daEspera(x.run, p));
        if (e) {
          const x = Acompanhar.daExecucao(e.run, e.jobs, e.urls ? e.urls.length : null);
          estado(x.estado === 'falhou' ? `${x.detalhe}. Abra a execução para ver o motivo.` : `${Acompanhar.ESTADOS[x.estado]}.${x.detalhe ? ` ${x.detalhe}.` : ''} Pode fechar esta página e voltar.`);
        }
      } catch (e) { /* falha de rede passageira: volta a tentar */ }
      relogio = setTimeout(ver, 15000);
    };
    relogio = setTimeout(ver, 5000);
  }
  $('#espera-parar').addEventListener('click', () => { pararEspera(); $('input[name="origem"]:checked').focus(); });
  $('#copiar').addEventListener('click', async () => {
    const t = $('#texto-pedido');
    try { await navigator.clipboard.writeText(t.value); $('#copiado').textContent = 'Pedido copiado.'; }
    catch (e) { $('#copiar-manual').hidden = false; t.focus(); t.select(); $('#copiado').textContent = 'Não foi possível copiar. O pedido está selecionado: copie-o com o teclado.'; }
  });

  // ---------- formulário
  function validar(texto) {
    const linhas = texto.split(/\s+/).filter(Boolean);
    if (!linhas.length) return { erro: 'Escreva pelo menos um endereço.' };
    if (linhas.length > 10) return { erro: 'Escreva no máximo 10 endereços.' };
    const urls = [];
    for (const l of linhas) {
      let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(l) ? l : `https://${l}`); } catch (e) { return { erro: `O endereço «${l}» não é válido. Exemplo: https://www.exemplo.pt/` }; }
      if (!/^https?:$/.test(u.protocol) || !(u.hostname.includes('.'))) return { erro: `O endereço «${l}» não é válido. Exemplo: https://www.exemplo.pt/` };
      if (/^(127\.|10\.|192\.168\.)/.test(u.hostname)) return { erro: `«${l}» só existe na sua rede. Use a versão instalada no computador.` };
      if (u.username || u.password) return { erro: 'Retire o utilizador e a palavra-passe do endereço: o pedido é público.' };
      urls.push(u.href);
    }
    return { urls: [...new Set(urls)] };
  }
  function erroCampo(id, texto) {
    const c = $(`#${id}`), antigo = $(`#erro-${id}`); if (antigo) antigo.remove();
    if (!texto) { c.removeAttribute('aria-invalid'); c.setAttribute('aria-describedby', `ajuda-${id}`); return; }
    c.insertAdjacentHTML('beforebegin', `<p class="erro-campo" id="erro-${id}">Erro: ${esc(texto)}</p>`);
    c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', `erro-${id} ajuda-${id}`);
  }

  // Ficheiro HTML: não há servidor que o receba, por isso segue comprimido dentro do pedido
  const MAX_HTML = 5 * 1024 * 1024, MAX_CORPO = 65000, MAX_LIGACAO = 6000; // limites: ficheiro, texto de um pedido no GitHub e ligação
  const origem = () => $('input[name="origem"]:checked').value;
  for (const x of document.querySelectorAll('input[name="origem"]')) x.addEventListener('change', () => { for (const c of ['urls', 'ficheiro']) { $(`#campo-${c}`).hidden = origem() !== c; erroCampo(c); } });
  async function comprimir(texto) {
    const b = new Uint8Array(await new Response(new Blob([texto]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function lerFicheiro() {
    const f = $('#ficheiro').files[0]; if (!f) return { erro: 'Escolha um ficheiro HTML.' };
    const grande = { erro: `O ficheiro é demasiado grande para a página pública. Use a versão instalada no computador, que aceita até ${window.FicheiroHtml.tamanho(window.FicheiroHtml.MAXIMO)}.` };
    if (window.FicheiroHtml.EXTENSAO.test(f.name) && f.size > MAX_HTML) return grande;
    let r; try { r = window.FicheiroHtml.validar(new Uint8Array(await f.arrayBuffer()), f.name); } catch (e) { return { erro: 'Não foi possível ler o ficheiro. Volte a escolhê-lo.' }; }
    if (r.erro) return r;
    if (typeof CompressionStream === 'undefined') return { erro: 'Este navegador é antigo e não consegue enviar o ficheiro. Atualize-o ou use a versão instalada no computador.' };
    const gz = await comprimir(r.texto);
    return gz.length > MAX_CORPO - 1000 ? grande : { ...r, gz };
  }
  // Lido logo que é escolhido, para mostrar os erros cedo; volta a ler-se ao enviar, porque o ficheiro pode ter mudado
  let leitura = 0;
  $('#ficheiro').addEventListener('change', async () => {
    const n = ++leitura; erroCampo('ficheiro'); $('#info-ficheiro').textContent = ''; if (!$('#ficheiro').files[0]) return;
    const r = await lerFicheiro(); if (n !== leitura) return;
    if (r.erro) { erroCampo('ficheiro', r.erro); $('#info-ficheiro').textContent = 'O ficheiro não pode ser analisado.'; } else $('#info-ficheiro').textContent = window.FicheiroHtml.resumo(r);
  });

  function pedir(entrada, nome) {
    const pedido = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const projeto = $('#projeto').value.replace(/\s+/g, ' ').trim() || nome;
    const dados = { ...entrada, projeto, idioma: $('input[name="idioma"]:checked').value, leitor: $('#leitor').checked, nvda: $('#nvda').checked, pdfs: $('#pdfs').checked, pedido };
    const titulo = `[Auditoria] ${projeto}`;
    const corpo = `Pedido de auditoria WCAG 2.2 A/AA. Carregue em «Create» para começar.\n\n\`\`\`json\n${JSON.stringify(dados, null, 1)}\n\`\`\`\n`;
    const abrir = (texto) => `${GH}/issues/new?title=${encodeURIComponent(titulo)}&body=${encodeURIComponent(texto)}`;
    let ligacao = abrir(corpo), copiar = null;
    // O identificador segue também no texto provisório: se for enviado sem colar o pedido, a página recebe o motivo em vez de esperar
    if (entrada.html && ligacao.length > MAX_LIGACAO) { copiar = corpo; ligacao = abrir(`Substitua este texto pelo pedido que copiou na página de auditoria.\n\n<!-- "pedido": "${pedido}" -->\n`); }
    const p = { pedido, projeto, titulo, ligacao, criado: Date.now(), urls: entrada.html ? [entrada.html.nome] : entrada.urls, ...(copiar ? { copiar } : {}) };
    memoria.gravar(p); esperar(p, true);
    if (copiar) estado('À espera que copie o pedido e o confirme no GitHub.'); else window.open(ligacao, '_blank', 'noopener');
  }
  let aEnviar = false;
  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (origem() === 'urls') {
      const v = validar($('#urls').value); erroCampo('urls', v.erro); if (v.erro) { $('#urls').focus(); return; }
      pedir({ urls: v.urls }, new URL(v.urls[0]).hostname); return;
    }
    if (aEnviar) return; aEnviar = true;
    try {
      const r = await lerFicheiro(); leitura++; erroCampo('ficheiro', r.erro);
      if (r.erro) { $('#info-ficheiro').textContent = ''; $('#ficheiro').focus(); return; }
      $('#info-ficheiro').textContent = window.FicheiroHtml.resumo(r);
      pedir({ html: { nome: r.nome, gz: r.gz } }, r.nome);
    } finally { aEnviar = false; }
  });

  // ---------- arranque
  try { await carregar(); conferirRemocao(); desenhar(); if (Object.keys(aRemover).length) { avisoRemocao(); verRemocao(15000); } } catch (e) { $('#historico').innerHTML = '<p class="mensagem erro">Não foi possível ler as auditorias. Recarregue a página.</p>'; }
  const id = new URLSearchParams(location.search).get('auditoria');
  const a = id && auditorias.find((x) => x.id === id);
  if (a && seguro(a.id)) mostrar(a, false);
  else if (id) { $('#resultado').innerHTML = '<p class="mensagem">Esta auditoria não existe ou ainda está a ser publicada. Recarregue a página daqui a um minuto.</p>'; $('#sec-resultado').hidden = false; }
  const p = memoria.ler();
  if (p && Date.now() - p.criado < 6 * 3600000) esperar(p, false); else memoria.gravar(null);
  ciclo();
})();
