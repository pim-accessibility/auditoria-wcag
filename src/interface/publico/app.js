'use strict';
// Interface local da ferramenta de auditoria. Sem bibliotecas externas.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LINGUAS = { es: 'espanhol', pt: 'português' };
  const ESTADOS = { 'em-curso': 'Em curso', concluida: 'Concluída', erro: 'Erro', cancelada: 'Cancelada', interrompida: 'Interrompida' };
  const CRITERIOS = { 'con-errores': 'Com problemas confirmados', 'por-validar': 'Com situações por confirmar', 'revision-pendiente': 'Sem situações detetadas: falta a revisão manual', 'sin-errores-auto': 'Testes automáticos sem erros', 'sin-contenido': 'A ferramenta não encontrou o que testar: confirmar', 'no-testado': 'Não testado' };
  const data = (iso) => (iso ? new Date(iso).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '');

  async function api(metodo, url, corpo, bruto) {
    const r = await fetch(url, { method: metodo, headers: { 'X-Auditoria': '1', ...(bruto ? { 'Content-Type': 'application/octet-stream' } : corpo ? { 'Content-Type': 'application/json' } : {}) }, body: bruto || (corpo ? JSON.stringify(corpo) : undefined) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.erro || `Erro ${r.status}`); e.codigo = r.status; e.campo = j.campo; throw e; }
    return j;
  }

  // ---------- anúncios para leitores de ecrã (só mudanças relevantes)
  let ultimoAnuncio = '';
  function anunciar(texto) { if (texto === ultimoAnuncio) return; ultimoAnuncio = texto; const a = $('#anuncio'); a.textContent = ''; setTimeout(() => { a.textContent = texto; }, 50); }

  // ---------- histórico e resultado
  let auditorias = [];
  async function carregarHistorico() {
    try {
      const r = await api('GET', '/api/auditorias');
      auditorias = r.auditorias;
      $('#pasta-dados').textContent = `As auditorias ficam guardadas em ${r.dados}.`;
      // Redesenhar a tabela não pode tirar o foco a quem está nela
      const f = document.activeElement, b = $('#historico').contains(f) ? f : null;
      desenharHistorico();
      if (b) ([...$('#historico').querySelectorAll('button')].find((x) => x.dataset.ver === b.dataset.ver && x.dataset.remover === b.dataset.remover) || $('#t-historico')).focus();
    } catch (e) { $('#historico').innerHTML = `<p class="mensagem erro">Não foi possível ler o histórico: ${esc(e.message)}</p>`; }
  }
  function entradaTexto(a) {
    const p = [];
    if (a.entrada && a.entrada.ficheiros) p.push(`${a.entrada.ficheiros.tipo === 'zip' ? 'ZIP' : a.entrada.ficheiros.tipo === 'html' ? 'HTML' : 'Pasta'} ${a.entrada.ficheiros.nome} (${a.entrada.ficheiros.n} ${a.entrada.ficheiros.n === 1 ? 'ficheiro' : 'ficheiros'})`);
    if (a.entrada && a.entrada.urls) p.push(...a.entrada.urls);
    if (a.entrada && a.entrada.login) p.push('com login');
    return p.join(' · ');
  }
  const resumoCurto = (a) => (a.resumen ? `confirmados: ${(a.resumen.entradas || a.resumen.patrones).confirmado} · por confirmar: ${(a.resumen.entradas || a.resumen.patrones).validar} · descartados: ${a.resumen.patrones.descartado}` : '—');
  // Partes da análise que falharam (resumen.incompleta): os critérios afetados não podem ser lidos como «sem erros»
  const incompleta = (a) => (a && a.resumen && a.resumen.incompleta) || null;
  function avisoIncompleta(a) {
    const i = incompleta(a); if (!i) return '';
    const nomes = (l) => l.map((k) => (a.nomesPaginas || [])[k] || `página ${k + 1}`).map(esc).join('; ');
    const linhas = [];
    if ((i.paginas || []).length) linhas.push(`Páginas não analisadas: ${nomes(i.paginas)}.`);
    if ((i.qualweb || []).length) linhas.push(`Sem resultados do QualWeb: ${nomes(i.qualweb)}.`);
    if ((i.navegador || []).length) linhas.push(`Sem resultados do navegador (axe-core e Playwright): ${nomes(i.navegador)}.`);
    if (i.avisos) linhas.push(`Verificações com aviso: ${esc(i.avisos)}.`);
    return `<div class="mensagem erro" id="aviso-incompleta"><p><strong>Auditoria incompleta.</strong> Parte dos testes automáticos não correu ou não terminou, por isso podem faltar problemas. O detalhe está no relatório. Repita a auditoria ou teste essas páginas à mão.</p>${linhas.length ? `<ul>${linhas.map((l) => `<li>${l}</li>`).join('')}</ul>` : ''}</div>`;
  }
  function desenharHistorico() {
    if (!auditorias.length) { $('#historico').innerHTML = '<p>Ainda não há auditorias.</p>'; return; }
    $('#historico').innerHTML = `<div class="tabela" role="region" aria-labelledby="cap-historico" tabindex="0"><table>
      <caption id="cap-historico">Auditorias guardadas (${auditorias.length}), da mais recente para a mais antiga</caption>
      <thead><tr><th scope="col">Data</th><th scope="col">Projeto</th><th scope="col">O que foi analisado</th><th scope="col">Estado</th><th scope="col">Problemas distintos</th><th scope="col">Ação</th></tr></thead>
      <tbody>${auditorias.map((a) => `<tr>
        <td>${esc(data(a.criada))}</td><th scope="row">${esc(a.projeto)}</th><td>${esc(entradaTexto(a))}</td>
        <td class="estado estado-${esc(a.estado)}">${esc(ESTADOS[a.estado] || a.estado)}${incompleta(a) ? ' (incompleta)' : ''}</td><td>${esc(resumoCurto(a))}</td>
        <td><button type="button" class="botao secundario pequeno" data-ver="${esc(a.id)}">Ver resultado<span class="visualmente-oculto"> de ${esc(a.projeto)}, ${esc(data(a.criada))}</span></button>
          <button type="button" class="botao secundario pequeno" data-remover="${esc(a.id)}">Remover<span class="visualmente-oculto"> ${esc(a.projeto)}, ${esc(data(a.criada))}</span></button></td></tr>`).join('')}</tbody></table></div>
      <button type="button" class="botao secundario" data-remover="todas">Remover todas</button>`;
  }
  $('#historico').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ver]'); if (!b) return;
    try { mostrarResultado(await api('GET', `/api/auditorias/${encodeURIComponent(b.dataset.ver)}`), true); } catch (x) { mostrarMensagem(`Não foi possível abrir a auditoria: ${x.message}`, true); }
  });

  // ---------- remover auditorias guardadas
  $('#historico').addEventListener('click', (e) => {
    const b = e.target.closest('[data-remover]'); if (!b) return;
    const alvo = (b.dataset.remover === 'todas' ? auditorias : auditorias.filter((a) => a.id === b.dataset.remover)).filter((a) => a.estado !== 'em-curso');
    if (!alvo.length) { mostrarMensagem('Não é possível remover uma auditoria em curso. Espere que termine ou cancele-a.', true); return; }
    $('#t-confirmar').textContent = alvo.length === 1 ? `Remover «${alvo[0].projeto}»?` : `Remover ${alvo.length} auditorias?`;
    $('#d-confirmar').innerHTML = '<p>Apaga do computador os relatórios, as capturas, a cópia dos ficheiros analisados e as suas anotações dos testes manuais. Não é possível recuperar.</p>';
    $('#confirmar-sim').onclick = async () => {
      $('#confirmar').close(); let feitas = 0, erro = null;
      for (const a of alvo) { try { await api('DELETE', `/api/auditorias/${encodeURIComponent(a.id)}`); feitas++; window.Validacao.armazem.apagar(a.id).catch(() => {}); if (atual && atual.id === a.id) { atual = null; $('#sec-resultado').hidden = true; $('#resultado').innerHTML = ''; } } catch (x) { erro = x.message; } }
      await carregarHistorico();
      mostrarMensagem(`${feitas === 1 ? 'Auditoria removida.' : `${feitas} auditorias removidas.`}${erro ? ` ${erro}` : ''}`, !!erro);
      $('#t-historico').focus();
    };
    $('#confirmar').showModal(); $('#confirmar-nao').focus();
  });
  $('#confirmar-nao').addEventListener('click', () => $('#confirmar').close());

  let atual = null;
  function mostrarResultado(a, focar) {
    atual = a;
    const s = a.resumen;
    const base = `/historico/${encodeURIComponent(a.id)}/`;
    const linguas = ['es', 'pt'].map((l) => {
      const r = (a.relatorios || {})[l];
      if (!r) return a.estado === 'concluida' ? `<div class="relatorio-lingua"><h3>Relatório em ${LINGUAS[l]}</h3><p>Ainda não foi gerado.</p><button type="button" class="botao secundario pequeno" data-regenerar="${l}">Gerar o relatório em ${LINGUAS[l]}</button></div>` : '';
      return `<div class="relatorio-lingua"><h3>Relatório em ${LINGUAS[l]}</h3><ul class="acoes">
        ${r.auditor ? `<li><a class="ligacao-botao" href="${base}${r.auditor}" target="_blank" rel="noopener">Rever e criar o relatório final<span class="visualmente-oculto"> em ${LINGUAS[l]}</span>&nbsp;(abre num novo separador)</a></li>` : ''}
        ${r.html ? `<li><a class="ligacao-botao" href="${base}${r.html}" target="_blank" rel="noopener">Abrir o relatório ${r.auditor ? 'automático' : 'HTML'}<span class="visualmente-oculto"> em ${LINGUAS[l]}</span>&nbsp;(abre num novo separador)</a></li>` : ''}
        ${r.pdf ? `<li><a class="ligacao-botao" href="${base}${r.pdf}?descarregar" download>Descarregar PDF<span class="visualmente-oculto"> em ${LINGUAS[l]}</span></a></li>` : ''}
        ${r.anexos ? `<li><a class="ligacao-botao" href="${base}${r.anexos}?descarregar" download>Descarregar anexos em PDF<span class="visualmente-oculto"> em ${LINGUAS[l]}</span></a></li>` : ''}
        ${r.xlsx ? `<li><a class="ligacao-botao" href="${base}${r.xlsx}?descarregar" download>Descarregar Excel<span class="visualmente-oculto"> em ${LINGUAS[l]}</span></a></li>` : ''}
        <li><button type="button" class="botao secundario pequeno" data-regenerar="${l}">Voltar a gerar<span class="visualmente-oculto"> o relatório em ${LINGUAS[l]}</span></button></li></ul></div>`;
    }).join('');
    $('#resultado').innerHTML = `
      <p><strong>${esc(a.projeto)}</strong> · ${esc(data(a.criada))} · <span class="estado estado-${esc(a.estado)}">${esc(ESTADOS[a.estado] || a.estado)}</span></p>
      <p class="sec">${esc(entradaTexto(a))}</p>
      ${a.estado === 'erro' ? `<p class="mensagem erro">A auditoria terminou com um erro: ${esc(a.erro || 'ver o registo')}. O registo completo está em auditoria.log, na pasta da auditoria.</p>` : ''}
      ${a.estado === 'cancelada' || a.estado === 'interrompida' ? '<p class="mensagem erro">A auditoria não chegou ao fim. Inicie-a de novo para obter resultados.</p>' : ''}
      ${avisoIncompleta(a)}
      ${s ? `<h3>Problemas distintos</h3><dl class="resumo">
        <div><dt>Problemas confirmados pela ferramenta</dt><dd>${(s.entradas || s.patrones).confirmado}</dd></div>
        <div><dt>Situações por confirmar</dt><dd>${(s.entradas || s.patrones).validar}</dd></div>${s.entradas && s.entradas.alarmes ? `<div><dt>Prováveis falsos alarmes</dt><dd>${s.entradas.alarmes}</dd></div>` : ''}
        <div><dt>Descartados</dt><dd>${s.patrones.descartado}</dd></div>
        <div><dt>Páginas analisadas</dt><dd>${s.paginas}</dd></div></dl>
        <p>Por página: ${s.problemas.confirmado} confirmados, ${s.problemas.validar} por confirmar e ${s.problemas.descartado} descartados, a partir de ${s.resultadosBrutos} resultados das ferramentas.</p>
        <h3>Critérios WCAG 2.2 A/AA (55)</h3><ul>${Object.entries(s.criterios).map(([k, v]) => `<li>${esc(CRITERIOS[k] || k)}: ${v}</li>`).join('')}</ul>
        <p class="sec">Nenhum critério é marcado como conforme: a decisão final é do auditor.</p>` : ''}
      ${a.evidencias && a.evidencias.total ? `<p>Evidências: ${a.evidencias.guardadas} capturas de ecrã guardadas (${a.evidencias.total - a.evidencias.guardadas} elementos não estavam visíveis).</p>` : ''}
      ${s && s.paginasFalhadas ? `<p class="mensagem erro">Páginas não analisadas: ${s.paginasFalhadas}. O motivo está no início do relatório.</p>` : ''}
      ${a.validacao ? `<h3>Testes manuais</h3><p>Faça os testes manuais, aponte os erros e gere o relatório final com tudo junto.</p><p><a class="botao" href="validar.html?auditoria=${encodeURIComponent(a.id)}">Fazer os testes manuais</a></p>` : ''}
      ${linguas}
      ${(() => { // O relatório do auditor; as auditorias antigas só têm o automático
        const l = [a.idioma, 'es', 'pt'].find((x) => ((a.relatorios || {})[x] || {}).html); if (!l) return ''; const r = a.relatorios[l], nome = r.auditor ? 'Rever e criar o relatório final' : 'Relatório automático';
        return `<h3>${nome}</h3><iframe class="moldura" title="${nome}: ${esc(a.projeto)}, em ${LINGUAS[l]}" src="${base}${r.auditor || r.html}"></iframe>`; })()}
      ${a.ultimaRegeneracao && a.ultimaRegeneracao.estado === 'erro' ? `<p class="mensagem erro">A última regeneração falhou: ${esc(a.ultimaRegeneracao.erro || '')}</p>` : ''}
      <p class="ajuda">Voltar a gerar usa os resultados guardados e a configuração atual de regras sensíveis e descartes; não repete a análise.</p>
      <p class="sec">Pasta da auditoria: ${esc(a.pasta)}</p>`;
    const moldura = $('#resultado .moldura');
    // As ligações externas (W3C) não abrem dentro da moldura
    if (moldura) moldura.addEventListener('load', () => { try { moldura.contentDocument.querySelectorAll('a[href^="http"]').forEach((x) => { x.target = '_blank'; x.rel = 'noopener'; }); } catch (e) { /* inacessível */ } });
    $('#sec-resultado').hidden = false;
    if (focar) $('#t-resultado').focus();
  }
  $('#resultado').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-regenerar]'); if (!b || !atual) return;
    if (emCurso) { anunciar('Já há um trabalho em curso. Espere que termine.'); return; }
    try { await api('POST', `/api/auditorias/${encodeURIComponent(atual.id)}/regenerar`, { idioma: b.dataset.regenerar }); } catch (x) { mostrarMensagem(x.message, true); }
  });

  // ---------- progresso em direto
  let emCurso = null;
  function atualizarProgresso(p, t) {
    $('#fase').textContent = window.Progresso.texto(p, t);
    const espera = !!p && p.fase === 'login', noBotao = document.activeElement === $('#login-continuar');
    $('#login-espera').hidden = !espera; if (!espera && noBotao) $('#t-progresso').focus();
    const b = $('#barra'), v = window.Progresso.valor(p, b.hasAttribute('value') ? b.value : 0);
    if (v == null) { b.removeAttribute('value'); } else { b.max = 100; b.value = v; }
    const a = window.Progresso.anuncio(p, t); if (a) anunciar(a);
  }
  function mostrarProgresso(t, focar) {
    emCurso = t;
    $('#sec-progresso').hidden = false;
    $('#t-progresso').textContent = t.tipo === 'regenerar' ? `A regenerar os relatórios em ${LINGUAS[t.idioma]}` : `Auditoria em curso: ${t.projeto || ''}`;
    $('#iniciar').setAttribute('aria-disabled', 'true');
    $('#cancelar').hidden = t.tipo === 'regenerar';
    $('#barra').removeAttribute('value'); // cada trabalho começa do zero
    atualizarProgresso(t.progresso, t);
    if (focar) $('#t-progresso').focus();
  }
  function esconderProgresso() {
    emCurso = null;
    $('#sec-progresso').hidden = true;
    $('#iniciar').removeAttribute('aria-disabled');
    $('#registo').textContent = '';
  }
  function juntarRegisto(l) { const r = $('#registo'); const fim = r.scrollTop + r.clientHeight >= r.scrollHeight - 10; r.textContent += l + '\n'; if (fim) r.scrollTop = r.scrollHeight; }

  // Mostra o fim de um trabalho. O foco só muda se estava no progresso, no resultado substituído ou em lado nenhum
  function terminar(f) {
    const foco = document.activeElement;
    const noResultado = $('#resultado').contains(foco);
    const livre = !foco || foco === document.body || foco === $('#principal') || $('#sec-progresso').contains(foco);
    if (!emCurso || !emCurso.local) esconderProgresso();
    const nome = f.tipo === 'regenerar' ? `Geração dos relatórios em ${LINGUAS[f.idioma]}` : 'Auditoria';
    const res = f.auditoria && f.auditoria.resumen ? ` ${resumoCurto(f.auditoria)}.` : '';
    anunciar(f.estado === 'concluida' ? `${nome} concluída${incompleta(f.auditoria) ? ', mas incompleta: parte dos testes não correu' : ''}.${res}` : f.estado === 'cancelada' ? `${nome} cancelada.` : f.estado === 'interrompida' ? `${nome} interrompida.` : `${nome} terminou com um erro.`);
    // Quem está a consultar outra auditoria fica onde está; a nova aparece na lista
    if (f.auditoria && !(noResultado && atual && atual.id !== f.auditoria.id)) mostrarResultado(f.auditoria, livre || noResultado);
    else if (livre) $('#t-historico').focus();
    carregarHistorico();
  }
  // A ligação caiu e o trabalho acabou entretanto: vai buscar o fim que se perdeu
  async function fimPerdido(t) {
    try {
      const a = await api('GET', `/api/auditorias/${encodeURIComponent(t.id)}`);
      if (emCurso !== t) return;
      const estado = t.tipo === 'regenerar' ? (a.ultimaRegeneracao || {}).estado || 'erro' : a.estado;
      terminar({ tipo: t.tipo, idioma: t.idioma, estado, auditoria: a });
    } catch (x) { if (emCurso === t) { esconderProgresso(); anunciar('O trabalho em curso já terminou.'); carregarHistorico(); } }
  }

  function ligarEventos() {
    const es = new EventSource('/api/eventos');
    let ligacoes = 0;
    es.addEventListener('open', () => { if (++ligacoes > 1) reporRegisto(); });
    es.addEventListener('estado', (e) => {
      const t = JSON.parse(e.data);
      // «local»: ainda a enviar ficheiros, o servidor não conhece este trabalho
      if (!t) { if (emCurso && !emCurso.local) fimPerdido(emCurso); return; }
      if (!emCurso || emCurso.id !== t.id || emCurso.tipo !== t.tipo) mostrarProgresso(t, false);
      else { emCurso.progresso = t.progresso; atualizarProgresso(t.progresso, emCurso); }
    });
    es.addEventListener('progresso', (e) => { if (emCurso) { emCurso.progresso = JSON.parse(e.data); atualizarProgresso(emCurso.progresso, emCurso); } });
    es.addEventListener('linha', (e) => juntarRegisto(JSON.parse(e.data)));
    es.addEventListener('fim', (e) => terminar(JSON.parse(e.data)));
    es.addEventListener('encerrar', () => { es.close(); fechada(); });
    return es;
  }
  async function reporRegisto() {
    try { const r = await api('GET', '/api/estado'); if (r.trabalho) { $('#registo').textContent = ''; r.linhas.forEach(juntarRegisto); } } catch (e) { /* volta a tentar na próxima ligação */ }
  }
  async function recuperarEstado() {
    try {
      const r = await api('GET', '/api/estado');
      $('#versao').textContent = `· versão ${r.versao}`;
      if (r.trabalho) { mostrarProgresso(r.trabalho, false); $('#registo').textContent = ''; r.linhas.forEach(juntarRegisto); }
    } catch (e) { /* servidor ainda a arrancar */ }
  }

  // ---------- formulário
  function limparErros() {
    $('#erros').hidden = true; $('#lista-erros').innerHTML = '';
    document.querySelectorAll('[aria-invalid]').forEach((el) => { el.removeAttribute('aria-invalid'); const d = el.getAttribute('aria-describedby') || ''; el.setAttribute('aria-describedby', d.split(' ').filter((x) => !x.startsWith('erro-')).join(' ')); });
    document.querySelectorAll('.erro-campo').forEach((el) => el.remove());
  }
  function mostrarErros(lista) {
    const ul = $('#lista-erros');
    for (const { campo, texto } of lista) {
      const el = campo && document.getElementById(campo); // sem campo: erro do servidor, não de um campo
      const id = `erro-${campo}`;
      if (el && !document.getElementById(id)) {
        el.setAttribute('aria-invalid', 'true');
        el.setAttribute('aria-describedby', `${id} ${el.getAttribute('aria-describedby') || ''}`.trim());
        const p = document.createElement('p'); p.className = 'erro-campo'; p.id = id; p.textContent = `Erro: ${texto}`;
        el.parentNode.insertBefore(p, el);
      }
      ul.insertAdjacentHTML('beforeend', el ? `<li><a href="#${esc(campo)}">${esc(texto)}</a></li>` : `<li>${esc(texto)}</li>`);
    }
    $('#t-erros').textContent = lista.some((x) => x.campo) ? 'Corrija o seguinte antes de iniciar' : 'Não foi possível iniciar a auditoria';
    $('#erros').hidden = false; $('#erros').focus();
  }
  $('#lista-erros').addEventListener('click', (e) => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); const el = document.getElementById(a.getAttribute('href').slice(1)); if (el) el.focus(); });

  async function enviarFicheiros(lista) {
    const { id } = await api('POST', '/api/subidas');
    let feitos = 0;
    const fila = lista.slice();
    const trabalhador = async () => {
      while (fila.length) {
        const { ficheiro, caminho } = fila.shift();
        await api('PUT', `/api/subidas/${id}/ficheiro?caminho=${encodeURIComponent(caminho)}`, null, ficheiro);
        feitos++; atualizarProgresso({ fase: 'envio', i: feitos, n: lista.length });
      }
    };
    try { await Promise.all([1, 2, 3, 4].map(trabalhador)); }
    catch (x) { fila.length = 0; api('DELETE', `/api/subidas/${id}`).catch(() => {}); throw x; }
    return id;
  }

  // Um HTML é validado logo que é escolhido e outra vez ao enviar; o servidor repete a validação
  async function validarHtml(f) {
    if (f.size > window.FicheiroHtml.MAXIMO) return { erro: `O ficheiro tem ${window.FicheiroHtml.tamanho(f.size)}. O máximo é ${window.FicheiroHtml.tamanho(window.FicheiroHtml.MAXIMO)}.` };
    try { return window.FicheiroHtml.validar(new Uint8Array(await f.arrayBuffer()), f.name); } catch (x) { return { erro: 'Não foi possível ler o ficheiro. Volte a escolhê-lo.' }; }
  }
  let leitura = 0;
  $('#ficheiro').addEventListener('change', async () => {
    const n = ++leitura, f = $('#ficheiro').files[0], info = $('#info-ficheiro'); info.textContent = ''; info.className = '';
    if (!f || /\.zip$/i.test(f.name)) return;
    const r = await validarHtml(f); if (n !== leitura) return;
    info.className = r.erro ? 'texto-erro' : ''; info.textContent = r.erro ? `Erro: ${r.erro}` : window.FicheiroHtml.resumo(r);
  });

  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    limparErros(); if ($('#info-ficheiro').className) { $('#info-ficheiro').textContent = ''; $('#info-ficheiro').className = ''; }
    if (emCurso) { mostrarErros([{ campo: null, texto: 'Já há um trabalho em curso. Espere que termine ou cancele-o.' }]); return; }
    const urls = $('#urls').value.split(/\s*\n\s*/).map((s) => s.trim()).filter(Boolean);
    const ficheiro = $('#ficheiro').files[0] || null;
    const pasta = [...$('#pasta').files];
    const jsonPaginas = $('#paginas').files[0] || null;
    const erros = [];
    const maus = urls.filter((u) => { try { return !/^https?:$/.test(new URL(u).protocol); } catch (x) { return true; } });
    if (maus.length) erros.push({ campo: 'urls', texto: `URL inválido: ${maus[0]}. Use endereços que comecem por https:// ou http://.` });
    if (!urls.length && !ficheiro && !pasta.length) erros.push({ campo: 'urls', texto: 'Indique pelo menos um URL, ou carregue um ficheiro ZIP ou HTML, ou uma pasta.' });
    if (ficheiro && pasta.length) erros.push({ campo: 'pasta', texto: 'Escolha um ficheiro ou uma pasta, não os dois.' });
    if (ficheiro && !/\.(zip|html?)$/i.test(ficheiro.name)) erros.push({ campo: 'ficheiro', texto: 'O ficheiro tem de ser ZIP ou HTML.' });
    else if (ficheiro && !/\.zip$/i.test(ficheiro.name)) { const r = await validarHtml(ficheiro); if (r.erro) erros.push({ campo: 'ficheiro', texto: r.erro }); if (emCurso) return; }
    const comLogin = $('#login').checked, loginUrl = $('#login-url').value.trim();
    if (comLogin && !urls.length && (ficheiro || pasta.length)) erros.push({ campo: 'urls', texto: 'O login só se usa com endereços. Indique pelo menos um URL da área privada.' });
    if (comLogin && loginUrl) { let ok = false; try { ok = /^https?:$/.test(new URL(loginUrl).protocol); } catch (x) { /* inválido */ } if (!ok) erros.push({ campo: 'login-url', texto: 'O endereço da página de login é inválido. Tem de começar por https:// ou http://.' }); }
    let paginas = null;
    if (jsonPaginas) {
      try { paginas = JSON.parse(await jsonPaginas.text()); if (!Array.isArray(paginas.paginas)) throw new Error(); } catch (x) { erros.push({ campo: 'paginas', texto: 'A lista de vistas não é um JSON válido com a propriedade «paginas».' }); }
      if (!ficheiro && !pasta.length) erros.push({ campo: 'paginas', texto: 'A lista de vistas só se usa com um ficheiro ou uma pasta carregados.' });
    }
    if (erros.length) { mostrarErros(erros); return; }

    const projeto = $('#projeto').value.trim();
    const idioma = document.querySelector('input[name="idioma"]:checked').value;
    mostrarProgresso({ local: true, tipo: 'auditoria', idioma, projeto: projeto || 'a preparar', progresso: null }, true);
    try {
      let subida = null, nomeEntrada = null;
      if (ficheiro) { subida = await enviarFicheiros([{ ficheiro, caminho: ficheiro.name }]); nomeEntrada = ficheiro.name.replace(/\.(zip|html?)$/i, ''); }
      else if (pasta.length) {
        const lista = pasta.map((f) => ({ ficheiro: f, caminho: f.webkitRelativePath || f.name }));
        subida = await enviarFicheiros(lista);
        nomeEntrada = (pasta[0].webkitRelativePath || '').split('/')[0] || null;
      }
      atualizarProgresso({ fase: 'inicio' });
      const { id } = await api('POST', '/api/auditorias', { urls, subida, nomeEntrada, paginas, idioma, projeto, login: comLogin ? { url: loginUrl } : null, evidencias: $('#evidencias').checked, leitor: $('#leitor').checked });
      if (emCurso && emCurso.local) { emCurso.id = id; emCurso.local = false; } // o evento «estado» pode ter-se perdido
    } catch (x) {
      if (emCurso && emCurso.local) esconderProgresso();
      const campo = x.campo === 'ficheiro' && !ficheiro ? 'pasta' : x.campo || null;
      mostrarErros([{ campo, texto: x instanceof TypeError ? 'Não foi possível falar com a ferramenta. Confirme que ainda está aberta e tente outra vez.' : x.message }]);
      if (x.codigo === 409) recuperarEstado();
    }
  });

  $('#login').addEventListener('change', () => { $('#login-opcoes').hidden = !$('#login').checked; });
  $('#login-opcoes').hidden = !$('#login').checked; // o browser pode repor a caixa ao recarregar
  $('#login-continuar').addEventListener('click', async () => {
    try { await api('POST', '/api/trabalho/continuar'); } catch (x) { if (x.codigo !== 409) mostrarMensagem(x.message, true); }
  });
  $('#cancelar').addEventListener('click', async () => {
    try { await api('POST', '/api/trabalho/cancelar'); anunciar('A cancelar…'); $('#fase').textContent = 'A cancelar…'; } catch (x) { /* já terminou */ }
  });

  // ---------- fechar a ferramenta
  function mostrarMensagem(texto, erro, html) {
    const m = $('#mensagem-fecho'); m.className = `mensagem${erro ? ' erro' : ''}`; m.innerHTML = html || esc(texto); m.hidden = false;
  }
  function fechada() {
    document.body.innerHTML = '<main class="contentor" id="principal" tabindex="-1"><h1>A ferramenta foi fechada</h1><p>Pode fechar este separador. Para voltar a usá-la, abra o atalho «Auditoria WCAG» no ambiente de trabalho.</p></main>';
    document.title = 'Ferramenta fechada · Auditoria WCAG';
    $('#principal').focus();
  }
  async function fechar(cancelar) {
    try { await api('POST', '/api/encerrar', { cancelar }); fechada(); }
    catch (x) {
      if (x.codigo === 409) {
        mostrarMensagem('', true, `<p>${esc(x.message)}</p><p class="acoes"><button type="button" class="botao" id="fechar-mesmo">Cancelar a auditoria e fechar</button> <button type="button" class="botao secundario" id="fechar-nao">Continuar a auditoria</button></p>`);
        $('#fechar-mesmo').addEventListener('click', () => fechar(true));
        $('#fechar-nao').addEventListener('click', () => { $('#mensagem-fecho').hidden = true; $('#fechar').focus(); });
        $('#fechar-mesmo').focus();
      } else fechada();
    }
  }
  $('#fechar').addEventListener('click', () => fechar(false));

  recuperarEstado().then(async () => {
    ligarEventos(); carregarHistorico();
    // Regresso da página dos testes manuais
    const id = new URLSearchParams(location.search).get('auditoria');
    if (id) { try { mostrarResultado(await api('GET', `/api/auditorias/${encodeURIComponent(id)}`), false); } catch (x) { /* já não existe */ } }
  });
})();
