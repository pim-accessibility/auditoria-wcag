'use strict';
// Página pública: cria o pedido (issue pré-preenchida), espera pelo relatório e mostra-o. Não guarda nem pede palavras-passe ou tokens.
(async () => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CRITERIOS = { 'con-errores': 'Com erros confirmados', 'por-validar': 'Por validar', 'revision-pendiente': 'Revisão manual pendente', 'sin-errores-auto': 'Sem erros nos testes automáticos', 'sin-contenido': 'Sem conteúdo aplicável (confirmar)', 'no-testado': 'Não testados' };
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
  function desenhar() {
    const lista = auditorias.filter((a) => seguro(a.id));
    $('#historico').innerHTML = !lista.length ? '<p>Ainda não há auditorias.</p>' : `<div class="tabela" role="region" aria-labelledby="cap-historico" tabindex="0"><table>
      <caption id="cap-historico">Auditorias guardadas (${lista.length}), da mais recente para a mais antiga</caption>
      <thead><tr><th scope="col">Projeto</th><th scope="col">Data</th><th scope="col">Endereços</th><th scope="col">Estado</th><th scope="col">Erros confirmados</th><th scope="col">A validar</th><th scope="col">Ação</th></tr></thead>
      <tbody>${lista.map((a) => `<tr><th scope="row"><a href="?auditoria=${a.id}">${esc(a.projeto)}</a></th><td>${esc(data(a.criada))}</td><td>${a.urls.map(esc).join('<br>')}</td>
        <td class="estado estado-${a.estado === 'concluida' ? 'concluida' : 'erro'}">${a.estado === 'concluida' ? (a.resumen && a.resumen.incompleta ? 'Concluída, com análises em falta' : 'Concluída') : 'Não concluída'}</td><td>${a.resumen ? a.resumen.patrones.confirmado : '—'}</td><td>${a.resumen ? a.resumen.patrones.validar : '—'}</td>
        <td><button type="button" class="botao secundario pequeno" data-remover="${a.id}">Remover<span class="visualmente-oculto"> ${esc(a.projeto)}, ${esc(data(a.criada))}</span></button></td></tr>`).join('')}</tbody></table></div>
      <button type="button" class="botao secundario" data-remover="todas">Remover todas</button>`;
  }

  // Motores que faltaram ou avisos: as páginas seguem a ordem dos endereços do pedido
  function avisoIncompleta(a) {
    const i = a.resumen.incompleta; if (!i) return '';
    const l = (is) => is.map((k) => esc(a.urls[k] || `Página ${k + 1}`)).join(', ');
    const itens = [(i.paginas || []).length ? `<li>Páginas não analisadas: ${l(i.paginas)}</li>` : '', i.qualweb.length ? `<li>Sem resultados do QualWeb: ${l(i.qualweb)}</li>` : '', i.navegador.length ? `<li>Sem resultados do axe/Playwright: ${l(i.navegador)}</li>` : '', i.avisos ? `<li>${i.avisos} ${i.avisos === 1 ? 'aviso' : 'avisos'} de análise</li>` : ''].join('');
    return `<div class="mensagem erro"><p><strong>Auditoria incompleta.</strong> Não aparecerem erros não é um resultado limpo. O detalhe está no início do relatório.</p><ul>${itens}</ul></div>`;
  }

  // ---------- resultado: números, transferências e relatório na própria página
  function mostrar(a, focar) {
    const base = `relatorios/${a.id}/`, s = a.resumen;
    const cab = `<p><strong>${esc(a.projeto)}</strong> · ${esc(data(a.criada))}</p>`;
    if (a.estado !== 'concluida') {
      $('#resultado').innerHTML = `${cab}<p class="mensagem erro">A auditoria não foi concluída. ${esc(a.erro)}</p>${a.execucao ? `<p><a href="${esc(a.execucao)}">Ver o registo da execução</a></p>` : ''}`;
    } else {
      const f = a.ficheiros, nome = `auditoria-${a.id}`;
      $('#resultado').innerHTML = `${cab}
        ${a.falhadas && a.falhadas.length ? `<div class="mensagem erro"><p>Páginas não analisadas:</p><ul>${a.falhadas.map((p) => `<li>${esc(p.url)}: ${esc(p.motivo)}</li>`).join('')}</ul></div>` : ''}
        ${avisoIncompleta(a)}${a.emFalta ? `<p class="mensagem erro">Não foi possível gerar: ${a.emFalta.map((x) => ({ pdf: 'PDF', xlsx: 'Excel' }[x] || esc(x))).join(' e ')}. Os outros ficheiros estão completos.</p>` : ''}
        <h3>Problemas distintos</h3>
        <dl class="resumo"><div><dt>Erros confirmados</dt><dd>${(s.entradas || s.patrones).confirmado}</dd></div><div><dt>A validar</dt><dd>${(s.entradas || s.patrones).validar}</dd></div>
        <div><dt>Páginas analisadas</dt><dd>${s.paginas}</dd></div>${s.leitor ? `<div><dt>Indícios do leitor virtual</dt><dd>${s.leitor.indicios}</dd></div>` : ''}${s.nvda && s.nvda.paginas ? `<div><dt>Indícios do NVDA</dt><dd>${s.nvda.indicios}</dd></div>` : ''}</dl>
        ${s.nvda && !s.nvda.paginas ? '<p class="mensagem erro">O NVDA não conseguiu ler as páginas. O motivo está na secção NVDA do relatório.</p>' : ''}
        <details><summary>Estado dos 55 critérios</summary><ul>${Object.entries(s.criterios).map(([k, v]) => `<li>${esc(CRITERIOS[k] || k)}: ${v}</li>`).join('')}</ul></details>
        <p>Nenhum critério é marcado como conforme: a decisão final é do auditor.</p>
        <h3>Testes manuais</h3><p>Faça os testes manuais, aponte os erros e gere o relatório final com tudo junto.</p><p><a class="botao" href="validar.html?auditoria=${a.id}">Fazer os testes manuais</a></p>
        <h3>Transferir o relatório automático em ${LINGUAS[a.idioma]}</h3>
        <ul class="acoes">
          ${f.pdf ? `<li><a class="botao" href="${base}${f.pdf}" download="${nome}.pdf">Transferir PDF</a></li>` : ''}
          ${f.xlsx ? `<li><a class="botao" href="${base}${f.xlsx}" download="${nome}.xlsx">Transferir Excel</a></li>` : ''}
          <li><a class="botao" href="${base}${f.zip}" download="${nome}.zip">Transferir tudo (ZIP com HTML)</a></li>
          <li><a class="botao secundario" href="${base}${f.html}">Abrir o relatório em página inteira</a></li>
        </ul>
        <h3>Relatório</h3>
        <iframe class="moldura" title="Relatório de ${esc(a.projeto)}" src="${base}${f.html}"></iframe>
        <p class="ajuda">Identificador: ${esc(a.id)}</p>`;
      // As ligações externas do relatório (W3C) não abrem dentro da moldura: passam a abrir na página inteira
      $('.moldura').addEventListener('load', (e) => { try { e.target.contentDocument.querySelectorAll('a[href^="http"]').forEach((l) => { l.target = '_top'; }); } catch (x) { /* moldura inacessível */ } });
    }
    $('#sec-resultado').hidden = false;
    document.title = `${a.projeto} · Auditoria WCAG 2.2 A/AA`;
    if (focar) $('#t-resultado').focus();
  }

  // ---------- remover: cria o pedido no GitHub e espera que as auditorias saiam da lista
  let relogioRemocao = null;
  $('#historico').addEventListener('click', (e) => {
    const b = e.target.closest('[data-remover]'); if (!b) return;
    const alvo = b.dataset.remover === 'todas' ? auditorias.filter((a) => seguro(a.id)).slice(0, 200) : auditorias.filter((a) => a.id === b.dataset.remover);
    if (!alvo.length) return;
    $('#t-confirmar').textContent = alvo.length === 1 ? `Remover «${alvo[0].projeto}»?` : `Remover ${alvo.length} auditorias?`;
    $('#d-confirmar').innerHTML = `<p>Apaga o relatório, as capturas, o registo da execução e as suas anotações dos testes manuais neste navegador. Não é possível recuperar.</p><p>O GitHub abre num novo separador. Carregue lá em «Create» para confirmar.</p>`;
    $('#confirmar-sim').onclick = () => { $('#confirmar').close(); pedirRemocao(alvo.map((a) => a.id)); };
    $('#confirmar').showModal(); $('#confirmar-nao').focus();
  });
  $('#confirmar-nao').addEventListener('click', () => $('#confirmar').close());
  function pedirRemocao(ids) {
    const corpo = `Pedido para remover auditorias. Carregue em «Create» para confirmar.\n\n\`\`\`json\n${JSON.stringify({ remover: ids })}\n\`\`\`\n`;
    window.open(`${GH}/issues/new?title=${encodeURIComponent('[Remover] Auditorias')}&body=${encodeURIComponent(corpo)}`, '_blank', 'noopener');
    $('#remocao').textContent = 'À espera da remoção. Confirme o pedido no GitHub; a lista atualiza-se sozinha alguns minutos depois.';
    clearTimeout(relogioRemocao); const inicio = Date.now();
    const ver = async () => {
      try {
        await carregar();
        if (!auditorias.some((a) => ids.includes(a.id))) {
          for (const i of ids) window.Validacao.armazem.apagar(i).catch(() => {});
          desenhar(); $('#remocao').textContent = ids.length === 1 ? 'Auditoria removida.' : `${ids.length} auditorias removidas.`;
          if (ids.includes(new URLSearchParams(location.search).get('auditoria'))) { history.replaceState(null, '', location.pathname); $('#sec-resultado').hidden = true; $('#resultado').innerHTML = ''; document.title = 'Auditoria WCAG 2.2 A/AA'; }
          return;
        }
      } catch (x) { /* falha de rede passageira: volta a tentar */ }
      if (Date.now() - inicio > 1800000) { $('#remocao').textContent = 'A remoção ainda não aconteceu. Confirme se criou o pedido no GitHub.'; return; }
      relogioRemocao = setTimeout(ver, 15000);
    };
    relogioRemocao = setTimeout(ver, 15000);
  }

  // ---------- espera pelo relatório
  let relogio = null, voltas = 0;
  const estado = (t) => { const e = $('#espera-estado'); if (e.textContent !== t) e.textContent = t; };
  function pararEspera() { clearTimeout(relogio); relogio = null; memoria.gravar(null); $('#sec-espera').hidden = true; }
  function esperar(p, focar) {
    clearTimeout(relogio); voltas = 0;
    $('#espera-projeto').textContent = p.projeto;
    $('#espera-pedido').href = p.ligacao; $('#espera-pedido').textContent = `${p.copiar ? 'Abrir' : 'Abrir de novo'} o pedido no GitHub (novo separador)`;
    $('#espera-copiar').hidden = !p.copiar; $('#copiar-manual').hidden = true; $('#copiado').textContent = ''; $('#texto-pedido').value = p.copiar || ''; $('#espera-execucoes').href = `${GH}/actions/workflows/auditar.yml`;
    $('#sec-espera').hidden = false;
    estado('À espera que confirme o pedido no GitHub.');
    if (focar) $('#t-espera').focus();
    const ver = async () => {
      try {
        await carregar();
        const a = auditorias.find((x) => x.pedido === p.pedido);
        if (a) { pararEspera(); desenhar(); history.replaceState(null, '', `?auditoria=${a.id}`); mostrar(a, true); return; }
        // O estado da execução vem da API pública do GitHub (60 pedidos por hora sem sessão): só de 90 em 90 segundos
        if (voltas++ % 6 === 1) {
          const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/auditar.yml/runs?per_page=20`);
          if (r.ok) {
            const e = (await r.json()).workflow_runs.find((x) => x.display_title === p.titulo && Date.parse(x.created_at) > p.criado - 120000);
            if (e && e.status !== 'completed') estado('A auditoria está em curso. Demora alguns minutos; pode fechar esta página e voltar.');
            else if (e && e.conclusion === 'success') estado('Auditoria terminada. A publicar o relatório.');
            else if (e) estado('A execução falhou no GitHub. Abra a execução para ver o motivo.');
          }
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
    const dados = { ...entrada, projeto, idioma: $('input[name="idioma"]:checked').value, leitor: $('#leitor').checked, nvda: $('#nvda').checked, pedido };
    const titulo = `[Auditoria] ${projeto}`;
    const corpo = `Pedido de auditoria WCAG 2.2 A/AA. Carregue em «Create» para começar.\n\n\`\`\`json\n${JSON.stringify(dados, null, 1)}\n\`\`\`\n`;
    const abrir = (texto) => `${GH}/issues/new?title=${encodeURIComponent(titulo)}&body=${encodeURIComponent(texto)}`;
    let ligacao = abrir(corpo), copiar = null;
    // O identificador segue também no texto provisório: se for enviado sem colar o pedido, a página recebe o motivo em vez de esperar
    if (entrada.html && ligacao.length > MAX_LIGACAO) { copiar = corpo; ligacao = abrir(`Substitua este texto pelo pedido que copiou na página de auditoria.\n\n<!-- "pedido": "${pedido}" -->\n`); }
    const p = { pedido, projeto, titulo, ligacao, criado: Date.now(), ...(copiar ? { copiar } : {}) };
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
  try { await carregar(); desenhar(); } catch (e) { $('#historico').innerHTML = '<p class="mensagem erro">Não foi possível ler as auditorias. Recarregue a página.</p>'; }
  const id = new URLSearchParams(location.search).get('auditoria');
  const a = id && auditorias.find((x) => x.id === id);
  if (a && seguro(a.id)) mostrar(a, false);
  else if (id) { $('#resultado').innerHTML = '<p class="mensagem">Esta auditoria não existe ou ainda está a ser publicada. Recarregue a página daqui a um minuto.</p>'; $('#sec-resultado').hidden = false; }
  const p = memoria.ler();
  if (p && Date.now() - p.criado < 6 * 3600000) esperar(p, false); else memoria.gravar(null);
})();
