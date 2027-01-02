'use strict';
// Texto, barra e anúncios do progresso. Sem DOM, para se poder testar; usado por app.js.
// Com várias páginas ao mesmo tempo conta-se pelas concluídas («feitas»), que só aumentam. Cada evento traz o estado completo.
(function (raiz, fazer) { if (typeof module === 'object' && module.exports) module.exports = fazer(); else raiz.Progresso = fazer(); })(typeof self !== 'undefined' ? self : this, () => {
  const LINGUAS = { es: 'espanhol', pt: 'português' };
  const dePagina = (p) => /^pagina(-|$)/.test(p.fase);
  const paginas = (n) => `${n} ${n === 1 ? 'página' : 'páginas'}`;
  const contagem = (p) => `${p.feitas} de ${paginas(p.n)} ${p.feitas === 1 ? 'concluída' : 'concluídas'}${p.falhadas ? `, ${p.falhadas} não ${p.falhadas === 1 ? 'analisada' : 'analisadas'}` : ''}`;

  function texto(p, t) {
    if (!p) return 'A preparar…';
    if (dePagina(p) && p.feitas !== undefined && p.n > 1) return `A analisar: ${contagem(p)}${(p.emCurso || []).length ? `. Em curso: ${p.emCurso.join('; ')}` : ''}`;
    switch (p.fase) {
      case 'envio': return `A enviar ficheiros: ${p.i} de ${p.n}`;
      case 'sesion': return 'A iniciar a sessão de teste';
      case 'login': return `${p.aviso ? `${p.aviso} ` : ''}À espera do login na janela do Chrome`;
      case 'login-verificar': return 'A confirmar a sessão';
      case 'pagina': case 'pagina-concluida': return `A analisar a página ${p.i} de ${p.n}: ${p.nombre}`;
      case 'pagina-falhada': return `Página ${p.i} de ${p.n} não analisada: ${p.motivo}`;
      case 'voiceover': return `A ler com o VoiceOver a página ${p.i} de ${p.n}. Não use o teclado nem o rato`;
      case 'consolidar': return 'A consolidar os resultados';
      case 'evidencias': return `A guardar capturas de ecrã: ${p.i} de ${p.n}`;
      case 'informes': return `A gerar os relatórios em ${LINGUAS[p.idioma] || p.idioma}`;
      case 'fin': return 'A terminar';
      default: if (t && t.tipo === 'recuperar') return 'A gerar o relatório com o que foi analisado';
        return t && t.tipo === 'regenerar' ? `A regenerar os relatórios em ${LINGUAS[t.idioma]}` : 'A preparar…';
    }
  }
  // Peso aproximado de cada fase na barra (as páginas ocupam a maior parte do tempo). «anterior» garante que nunca recua
  function valor(p, anterior) {
    if (!p || p.fase === 'envio') return null;
    const v = dePagina(p) ? 5 + 70 * ((p.feitas === undefined ? p.i - 1 : p.feitas) / p.n)
      : p.fase === 'voiceover' ? 75 : p.fase === 'consolidar' ? 76 : p.fase === 'evidencias' ? 77 + 15 * (p.i / p.n) : p.fase === 'informes' ? 93 : p.fase === 'fin' ? 100 : 2;
    return Math.max(Math.round(v), anterior || 0);
  }
  // O que o leitor de ecrã deve ouvir, ou null: o início, cada página terminada e as mudanças de fase
  function anuncio(p, t) {
    if (p && p.fase === 'envio') return p.i === 1 ? 'A enviar ficheiros' : null;
    if (p && p.fase === 'evidencias') return p.i === 1 ? 'A guardar capturas de ecrã' : null;
    if (p && dePagina(p) && p.feitas !== undefined && p.n > 1) {
      if (p.fase === 'pagina') return p.feitas ? null : `A analisar ${paginas(p.n)}`;
      return `${p.fase === 'pagina-falhada' ? `Página ${p.i} não analisada: ${p.motivo} ` : ''}${contagem(p)}`;
    }
    return texto(p, t);
  }
  // Páginas já analisadas, para a tabela; null nas fases que não as contam
  function paginasDe(p) { if (!p || !dePagina(p) || !p.n) return null; const vistas = p.feitas === undefined ? p.i - 1 : p.feitas; return { vistas, feitas: vistas - (p.falhadas || 0), total: p.n }; }
  // Estado do trabalho em curso, com as palavras da tabela. As tarefas são as páginas e o relatório
  function estado(p, paginas) {
    if (p && p.fase === 'voiceover') return { estado: 'executar', detalhe: 'Páginas analisadas. Falta a leitura com o VoiceOver' };
    if (p && p.fase === 'login') return { estado: 'aguardar', detalhe: 'Falta fazer o login' };
    if (!p || (!dePagina(p) && !paginas)) return { estado: 'iniciar', detalhe: '' };
    const total = paginas.total + 1, feitas = dePagina(p) ? paginas.vistas : p.fase === 'fin' ? total : paginas.total;
    return { estado: dePagina(p) ? 'analisar' : 'relatorio', detalhe: '', progresso: { feitas, total, percentagem: Math.floor((100 * feitas) / total) } };
  }
  return { texto, valor, anuncio, paginasDe, estado };
});
