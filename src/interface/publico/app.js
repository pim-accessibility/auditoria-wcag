'use strict';
// Interface local da ferramenta de auditoria. Sem bibliotecas externas.
(() => {
  const $ = (s) => document.querySelector(s);
  const { esc, LINGUAS } = window.Comum;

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
      desenharHistorico();
    } catch (e) { $('#historico').innerHTML = `<p class="mensagem erro">Não foi possível ler o histórico: ${esc(e.message)}</p>`; }
  }
  // O que a ficha não diz: de que ficheiro veio e se houve login
  function nota(a) {
    const e = a.entrada || {}, f = e.ficheiros;
    return [f && `${f.tipo === 'zip' ? 'ZIP' : f.tipo === 'html' ? 'HTML' : 'Pasta'} ${f.nome} (${f.n} ${f.n === 1 ? 'ficheiro' : 'ficheiros'})`, e.login && 'Páginas com login'].filter(Boolean).join(' · ');
  }
  const resumoCurto = (a) => `confirmados: ${(a.resumen.entradas || a.resumen.patrones).confirmado} · por confirmar: ${(a.resumen.entradas || a.resumen.patrones).validar}`;
  const deQuantas = (r) => `${r.feitas} de ${r.total} ${r.total === 1 ? 'página' : 'páginas'}`;
  const incompleta = (a) => (a && a.resumen && a.resumen.incompleta) || null;
  // Primeiro a auditoria em curso, depois as guardadas
  function linhas() {
    const t = emCurso && !emCurso.local && emCurso.tipo === 'auditoria' ? emCurso : null;
    const l = t ? [{ chave: 'em-curso', nome: t.projeto, inicio: t.inicio, fim: null, atualizada: t.atualizada || t.inicio, paginas: t.paginas ? { feitas: t.paginas.feitas, total: t.paginas.total } : null, ...window.Progresso.estado(t.progresso, t.paginas) }] : [];
    return [...l, ...auditorias.filter((a) => a.estado !== 'em-curso').map((a) => ({ chave: a.id, a, nome: a.projeto, ...window.Acompanhar.daFicha(a.fichas[0]) }))];
  }
  function desenharHistorico() {
    const l = linhas(), n = auditorias.filter((a) => a.estado !== 'em-curso').length;
    window.Comum.tabela($('#historico'), l, auditorias.filter((a) => a.estado !== 'em-curso' && !a.ilegivel).length, `${n} ${n === 1 ? 'auditoria guardada' : 'auditorias guardadas'}${l.length > n ? ' e 1 em curso' : ''}, da mais recente para a mais antiga`);
  }
  setInterval(() => { if (!document.hidden) window.Comum.duracoes(linhas()); }, 5000);
  $('#historico').addEventListener('click', async (e) => {
    const x = e.target.closest('a[href^="?auditoria="]'); if (!x || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); const id = new URLSearchParams(x.getAttribute('href')).get('auditoria');
    try { const a = await api('GET', `/api/auditorias/${encodeURIComponent(id)}`); history.replaceState(null, '', `?auditoria=${encodeURIComponent(id)}`); mostrarResultado(a, true); } catch (y) { mostrarMensagem(`Não foi possível abrir a auditoria: ${y.message}`, true); }
  });

  // ---------- remover auditorias guardadas
  $('#historico').addEventListener('click', (e) => {
    const b = e.target.closest('[data-remover]'); if (!b) return;
    // As que não se conseguem ler podem ter trabalho por salvar: só se removem uma a uma
    const todas = b.dataset.remover === 'todas', ficam = todas ? auditorias.filter((a) => a.ilegivel).length : 0;
    const alvo = (todas ? auditorias.filter((a) => !a.ilegivel) : auditorias.filter((a) => a.id === b.dataset.remover)).filter((a) => a.estado !== 'em-curso');
    if (!alvo.length) { mostrarMensagem('Não é possível remover uma auditoria em curso. Espere que termine ou cancele-a.', true); return; }
    $('#t-confirmar').textContent = alvo.length === 1 ? `Remover «${alvo[0].projeto}»?` : `Remover ${alvo.length} auditorias?`;
    $('#d-confirmar').innerHTML = `${ficam ? `<p>${ficam === 1 ? 'Fica uma auditoria que não foi possível ler. Se já não precisar dela, remova-a na linha dela.' : `Ficam ${ficam} auditorias que não foi possível ler. Se já não precisar delas, remova-as uma a uma.`}</p>` : ''}<p>Apaga do computador os relatórios, as capturas, a cópia dos ficheiros analisados e as suas anotações dos testes manuais. Não é possível recuperar.</p>`;
    $('#confirmar-sim').onclick = async () => {
      $('#confirmar').close(); let feitas = 0, erro = null;
      for (const a of alvo) { try { await api('DELETE', `/api/auditorias/${encodeURIComponent(a.id)}`); feitas++; window.Validacao.armazem.apagar(a.id).catch(() => {}); if (atual && atual.id === a.id) { atual = null; history.replaceState(null, '', '/'); $('#sec-resultado').hidden = true; $('#resultado').innerHTML = ''; } } catch (x) { erro = x.message; } }
      await carregarHistorico();
      mostrarMensagem(`${feitas === 1 ? 'Auditoria removida.' : `${feitas} auditorias removidas.`}${erro ? ` ${erro}` : ''}`, !!erro);
      $('#t-historico').focus();
    };
    $('#confirmar').showModal(); $('#confirmar-nao').focus();
  });
  $('#confirmar-nao').addEventListener('click', () => $('#confirmar').close());

  let atual = null;
  // O resultado é o da página do GitHub (site/comum.js). Só «Mais opções» é da versão instalada
  function mostrarResultado(a, focar, lingua) {
    atual = a;
    const base = `/historico/${encodeURIComponent(a.id)}/`, f = a.fichas.find((x) => x.idioma === lingua) || a.fichas[0], s = a.resumen, ev = a.evidencias || {};
    const linguas = ['es', 'pt'].map((l) => (l !== f.idioma && a.fichas.some((x) => x.idioma === l) ? `<button type="button" class="botao secundario pequeno" data-lingua="${l}">Ver em ${LINGUAS[l]}</button>`
      : `<button type="button" class="botao secundario pequeno" data-regenerar="${l}">${l === f.idioma && f.ficheiros.html ? 'Voltar a gerar' : 'Gerar'} em ${LINGUAS[l]}</button>`)).map((x) => `<li>${x}</li>`).join('');
    const rec = a.recuperavel;
    const mais = `${rec ? `<p><button type="button" class="botao" data-recuperar>Gerar relatório com o que foi analisado (${deQuantas(rec)})</button></p>${rec.feitas < rec.total ? '<p class="ajuda">As outras páginas aparecem no relatório como não analisadas. Não repete a análise.</p>' : ''}` : ''}<details id="mais-opcoes"><summary>Mais opções</summary>
      ${s ? `<ul class="acoes">${linguas}</ul><p class="ajuda">Gerar usa os resultados guardados e a configuração atual. Não repete a análise.</p>
      <p>Por página: ${s.problemas.confirmado} confirmados, ${s.problemas.validar} por confirmar e ${s.problemas.descartado} descartados, a partir de ${s.resultadosBrutos} resultados das ferramentas. Problemas distintos descartados: ${s.patrones.descartado}.</p>` : ''}
      ${ev.total ? `<p>Capturas guardadas: ${ev.guardadas} de ${ev.total}.${ev.guardadas < ev.total ? ' O relatório diz porque faltam as outras.' : ''}</p>` : ''}
      <p>Pasta da auditoria: ${esc(a.pasta)}</p></details>`;
    $('#resultado').innerHTML = `${a.ultimaRegeneracao && a.ultimaRegeneracao.estado === 'erro' ? `<p class="mensagem erro">A última geração do relatório falhou: ${esc(a.ultimaRegeneracao.erro || '')}</p>` : ''}${window.Comum.resultado(f, { base, nota: nota(a), mais })}`;
    window.Comum.moldura($('#resultado'));
    $('#sec-resultado').hidden = false; document.title = `${a.projeto} · Auditoria WCAG 2.2 A/AA`;
    if (focar) $('#t-resultado').focus();
  }
  $('#resultado').addEventListener('click', (e) => { const b = e.target.closest('[data-lingua]'); if (b && atual) mostrarResultado(atual, true, b.dataset.lingua); });
  $('#resultado').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-regenerar]'); if (!b || !atual) return;
    if (emCurso) { anunciar('Já há um trabalho em curso. Espere que termine.'); return; }
    try { await api('POST', `/api/auditorias/${encodeURIComponent(atual.id)}/regenerar`, { idioma: b.dataset.regenerar }); } catch (x) { mostrarMensagem(x.message, true); }
  });

  $('#resultado').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-recuperar]'); if (!b || !atual) return;
    if (emCurso) { anunciar('Já há um trabalho em curso. Espere que termine.'); return; }
    try { await api('POST', `/api/auditorias/${encodeURIComponent(atual.id)}/recuperar`); } catch (x) { mostrarMensagem(x.message, true); }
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
    if (t && !t.local) { t.paginas = window.Progresso.paginasDe(p) || t.paginas; t.atualizada = new Date().toISOString(); desenharHistorico(); }
  }
  function mostrarProgresso(t, focar) {
    emCurso = t;
    $('#sec-progresso').hidden = false;
    $('#t-progresso').textContent = t.tipo === 'regenerar' ? `A regenerar os relatórios em ${LINGUAS[t.idioma]}` : t.tipo === 'recuperar' ? `A gerar o relatório com o que foi analisado: ${t.projeto || ''}` : `Auditoria em curso: ${t.projeto || ''}`;
    $('#iniciar').setAttribute('aria-disabled', 'true');
    $('#cancelar').hidden = t.tipo === 'regenerar';
    $('#barra').removeAttribute('value'); // cada trabalho começa do zero
    atualizarProgresso(t.progresso, t);
    if (focar) $('#t-progresso').focus();
  }
  function esconderProgresso() {
    emCurso = null; desenharHistorico();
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
    const nome = f.tipo === 'regenerar' ? `Geração dos relatórios em ${LINGUAS[f.idioma]}` : f.tipo === 'recuperar' ? 'Geração do relatório' : 'Auditoria';
    const rec = f.tipo === 'auditoria' && f.auditoria && f.auditoria.recuperavel, guardadas = rec ? ` Pode gerar o relatório com o que foi analisado: ${deQuantas(rec)}.` : '';
    const res = f.estado === 'concluida' && f.auditoria && f.auditoria.resumen ? ` ${resumoCurto(f.auditoria)}.` : '';
    anunciar(f.estado === 'concluida' ? `${nome} concluída${incompleta(f.auditoria) ? ', mas incompleta: parte dos testes não correu' : ''}.${res}` : `${f.estado === 'cancelada' ? `${nome} cancelada.` : f.estado === 'interrompida' ? `${nome} interrompida.` : `${nome} terminou com um erro.`}${guardadas}`);
    // Quem está a consultar outra auditoria fica onde está; a nova aparece na lista
    if (f.auditoria && !(noResultado && atual && atual.id !== f.auditoria.id)) mostrarResultado(f.auditoria, livre || noResultado, f.tipo === 'regenerar' ? f.idioma : undefined);
    else if (livre) $('#t-historico').focus();
    carregarHistorico();
  }
  // A ligação caiu e o trabalho acabou entretanto: vai buscar o fim que se perdeu
  async function fimPerdido(t) {
    try {
      const a = await api('GET', `/api/auditorias/${encodeURIComponent(t.id)}`);
      if (emCurso !== t) return;
      const estado = t.tipo === 'regenerar' ? (a.ultimaRegeneracao || {}).estado || 'erro' : t.tipo === 'recuperar' && a.estado !== 'concluida' ? (a.ultimaRegeneracao ? 'erro' : 'cancelada') : a.estado;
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
      const vo = r.voiceover; if (vo) { $('#voiceover').disabled = !vo.disponivel; if (!vo.disponivel) { $('#voiceover').checked = false; $('#ajuda-voiceover').textContent = vo.motivo; } else if (vo.aviso) $('#ajuda-voiceover').textContent += ` ${vo.aviso}`; }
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
    if (lista.some((x) => ['pasta', 'paginas'].includes(x.campo))) $('#mais-ficheiros').open = true;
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
    const deUrls = origem() === 'urls'; // só conta a origem escolhida
    const urls = deUrls ? $('#urls').value.split(/\s+/).filter(Boolean).map((u) => (/^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}`)) : [];
    const ficheiro = deUrls ? null : $('#ficheiro').files[0] || null;
    const pasta = deUrls ? [] : [...$('#pasta').files];
    const jsonPaginas = deUrls ? null : $('#paginas').files[0] || null;
    const erros = [];
    const maus = urls.filter((u) => { try { return !/^https?:$/.test(new URL(u).protocol); } catch (x) { return true; } });
    if (maus.length) erros.push({ campo: 'urls', texto: `O endereço «${maus[0]}» não é válido. Exemplo: https://www.exemplo.pt/` });
    if (deUrls && !urls.length) erros.push({ campo: 'urls', texto: 'Escreva pelo menos um endereço.' });
    if (!deUrls && !ficheiro && !pasta.length) erros.push({ campo: 'ficheiro', texto: 'Escolha um ficheiro HTML ou ZIP, ou uma pasta.' });
    if (ficheiro && pasta.length) erros.push({ campo: 'pasta', texto: 'Escolha um ficheiro ou uma pasta, não os dois.' });
    if (ficheiro && !/\.(zip|html?)$/i.test(ficheiro.name)) erros.push({ campo: 'ficheiro', texto: 'O ficheiro tem de ser ZIP ou HTML.' });
    else if (ficheiro && !/\.zip$/i.test(ficheiro.name)) { const r = await validarHtml(ficheiro); if (r.erro) erros.push({ campo: 'ficheiro', texto: r.erro }); if (emCurso) return; }
    const comLogin = deUrls && $('#login').checked, loginUrl = $('#login-url').value.trim();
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
      const { id } = await api('POST', '/api/auditorias', { urls, subida, nomeEntrada, paginas, idioma, projeto, login: comLogin ? { url: loginUrl } : null, evidencias: $('#evidencias').checked, leitor: $('#leitor').checked, voiceover: $('#voiceover').checked });
      if (emCurso && emCurso.local) { emCurso.id = id; emCurso.local = false; } // o evento «estado» pode ter-se perdido
    } catch (x) {
      if (emCurso && emCurso.local) esconderProgresso();
      const campo = x.campo === 'ficheiro' && !ficheiro ? 'pasta' : x.campo || null;
      mostrarErros([{ campo, texto: x instanceof TypeError ? 'Não foi possível falar com a ferramenta. Confirme que ainda está aberta e tente outra vez.' : x.message }]);
      if (x.codigo === 409) recuperarEstado();
    }
  });

  const origem = () => $('input[name="origem"]:checked').value;
  const verOrigem = () => { for (const c of ['urls', 'ficheiro']) $(`#campo-${c}`).hidden = origem() !== c; };
  for (const x of document.querySelectorAll('input[name="origem"]')) x.addEventListener('change', () => { limparErros(); verOrigem(); });
  verOrigem(); // o browser pode repor a escolha ao recarregar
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
