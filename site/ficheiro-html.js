'use strict';
// Valida e lê um ficheiro HTML escolhido pelo utilizador. O mesmo código corre na página pública, na interface local e no servidor (Node).
(function (raiz, fabrica) { if (typeof module === 'object' && module.exports) module.exports = fabrica(); else raiz.FicheiroHtml = fabrica(); })(typeof self !== 'undefined' ? self : this, () => {
  const EXTENSAO = /\.html?$/i, MAXIMO = 50 * 1024 * 1024;
  const ELEMENTO = /<(?:!doctype\s+html|html|head|body|title|main|header|footer|nav|section|article|aside|div|p|h[1-6]|a|ul|ol|dl|table|form|fieldset|button|input|select|textarea|label|img|span|iframe|video|audio)(?=[\s>/])[^>]*>/i;
  const tamanho = (n) => (n < 1024 ? `${n} bytes` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1).replace('.', ',').replace(',0', '')} MB`);
  const comeca = (b, s) => [...s].every((c, i) => b[i] === c.charCodeAt(0));

  // Devolve o texto, respeitando a codificação: BOM, UTF-8 válido, a declarada no próprio ficheiro ou, em último caso, windows-1252
  function decodificar(b) {
    const ler = (cod, o) => new TextDecoder(cod, o).decode(b);
    if (b[0] === 0xff && b[1] === 0xfe) return ler('utf-16le');
    if (b[0] === 0xfe && b[1] === 0xff) return ler('utf-16be');
    try { return ler('utf-8', { fatal: true }); } catch (e) { /* não é UTF-8 */ }
    const m = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(new TextDecoder('windows-1252').decode(b.subarray(0, 4096)));
    // Declara UTF-8 mas não é: a declaração está errada
    try { return ler(m && !/^utf-?(8|16)/i.test(m[1]) ? m[1] : 'windows-1252'); } catch (e) { return ler('windows-1252'); }
  }

  // Recursos que a página pede a ficheiros ao lado dela: num ficheiro sozinho não existem
  function recursosEmFalta(texto) {
    const t = texto.replace(/<!--[\s\S]*?-->/g, ''), out = new Set();
    if (/<base\s[^>]*href\s*=\s*["']?\s*https?:/i.test(t)) return [];
    for (const [tag, nome] of t.matchAll(/<(link|script|img|iframe|source|video|audio|embed)\s[^>]*>/gi)) {
      if (/^link$/i.test(nome) && !/\srel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag)) continue;
      const m = (/^link$/i.test(nome) ? /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i : /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i).exec(tag);
      const u = m && (m[1] || m[2] || m[3] || '').trim();
      if (u && !/^(?:https?:|data:|blob:|about:|javascript:|\/\/|#)/i.test(u)) out.add(u);
    }
    return [...out];
  }

  // bytes: Uint8Array ou Buffer. Devolve { erro } ou { nome, texto, bytes, emFalta }
  function validar(bytes, nome, { maximo = MAXIMO } = {}) {
    if (!EXTENSAO.test(nome || '')) return { erro: 'O ficheiro tem de ser .html ou .htm.' };
    if (!bytes.length) return { erro: 'O ficheiro está vazio.' };
    if (bytes.length > maximo) return { erro: `O ficheiro tem ${tamanho(bytes.length)}. O máximo é ${tamanho(maximo)}.` };
    const outro = comeca(bytes, 'PK\x03\x04') ? 'um ZIP ou documento do Office' : comeca(bytes, '%PDF') ? 'um PDF' : comeca(bytes, '\x89PNG') || comeca(bytes, '\xff\xd8\xff') || comeca(bytes, 'GIF8') ? 'uma imagem' : null;
    if (outro) return { erro: `O conteúdo do ficheiro é ${outro}, não HTML.` };
    const texto = decodificar(bytes).replace(/^\ufeff/, '');
    if (texto.includes('\0')) return { erro: 'O ficheiro não é de texto: não parece ser HTML.' };
    if (/^\s*(?:[\w-]+:[^\n]*\n)*?content-type:\s*multipart\/related/i.test(texto.slice(0, 4000))) return { erro: 'É uma página guardada em formato MHTML. Guarde-a como HTML e volte a carregá-la.' };
    if (!texto.trim()) return { erro: 'O ficheiro está vazio.' };
    if (!ELEMENTO.test(texto.replace(/<!--[\s\S]*?-->/g, ''))) return { erro: 'O ficheiro não contém código HTML.' };
    return { nome, texto, bytes: bytes.length, emFalta: recursosEmFalta(texto) };
  }

  // Frase para a interface depois de escolher o ficheiro
  function resumo(r) {
    const n = r.emFalta.length, l = r.emFalta.slice(0, 3).map((x) => x.slice(0, 80)).join(', ');
    return `Ficheiro HTML válido: ${r.nome}, ${tamanho(r.bytes)}.${n ? ` Atenção: a página usa ${n === 1 ? '1 recurso que não vem' : `${n} recursos que não vêm`} no ficheiro (${l}${n > 3 ? '…' : ''}). Sem ${n === 1 ? 'ele' : 'eles'}, o aspeto e o contraste podem ser diferentes dos reais.` : ''}`;
  }
  return { EXTENSAO, MAXIMO, validar, resumo, tamanho };
});
