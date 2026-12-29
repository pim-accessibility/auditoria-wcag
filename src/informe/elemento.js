'use strict';
// Descreve um elemento por palavras («botão “Enviar”») a partir do HTML guardado, para o relatório não mostrar código.
const TIPOS = {
  a: ['enlace', 'ligação'], button: ['botón', 'botão'], img: ['imagen', 'imagem'], svg: ['imagen', 'imagem'], input: ['campo', 'campo'], select: ['lista de opciones', 'lista de opções'], textarea: ['campo de texto', 'campo de texto'],
  h: ['encabezado', 'cabeçalho'], table: ['tabla', 'tabela'], td: ['celda', 'célula'], th: ['celda de encabezado', 'célula de cabeçalho'], ul: ['lista', 'lista'], ol: ['lista', 'lista'], dl: ['lista', 'lista'], li: ['elemento de lista', 'item de lista'],
  iframe: ['iframe', 'iframe'], video: ['vídeo', 'vídeo'], audio: ['audio', 'áudio'], form: ['formulario', 'formulário'], label: ['etiqueta', 'etiqueta'], nav: ['navegación', 'navegação'], meta: ['etiqueta meta', 'etiqueta meta'], link: ['etiqueta link', 'etiqueta link'],
  dialog: ['diálogo', 'diálogo'], menu: ['menú', 'menu'], tab: ['pestaña', 'separador'], checkbox: ['casilla', 'caixa de verificação'], radio: ['botón de opción', 'botão de opção'], texto: ['texto', 'texto'], outro: ['elemento', 'elemento'], pagina: ['la página entera', 'a página inteira']
};
const PAPEL = { link: 'a', button: 'button', img: 'img', image: 'img', heading: 'h', dialog: 'dialog', alertdialog: 'dialog', menu: 'menu', tab: 'tab', checkbox: 'checkbox', radio: 'radio', switch: 'checkbox', textbox: 'input', searchbox: 'input', combobox: 'select', navigation: 'nav' };
const COM_NOME = new Set(['a', 'button', 'img', 'input', 'select', 'textarea', 'h', 'iframe', 'dialog', 'tab', 'checkbox', 'radio', 'label']); // os que se espera que tenham nome
const DE_TEXTO = new Set(['p', 'span', 'strong', 'b', 'em', 'i', 'small', 'kbd', 'code', 'text', 'textpath', 'tspan', 'dt', 'dd', 'figcaption', 'caption', 'legend', 'blockquote']);
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const limpar = (s) => String(s || '').replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (m, d, h, n) => (n ? ENTIDADES[n.toLowerCase()] || m : String.fromCodePoint(Math.min(0x10ffff, parseInt(d || h, d ? 10 : 16))))).replace(/\s+/g, ' ').trim();
const cortar = (s, n = 60) => { const l = [...s]; return l.length > n ? `${l.slice(0, n - 1).join('').trim()}…` : s; };

// Programas de desenho deixam uma nota no ícone («… Created with Sketch.») que não é o nome do elemento
const semNotas = (s) => { const x = String(s || '').replace(/^.*?Created with [A-Z]\w+\.?\s*/, ''); return x || s; };

// Lê a primeira etiqueta e os atributos. O HTML pode vir cortado a meio
function ler(html) {
  const m = /^\s*<([a-z][\w:-]*)/i.exec(html); if (!m) return null;
  const at = {}, re = /\s*(?:([^\s=>/"']+)(?:\s*=\s*(?:"([^"]*)"?|'([^']*)'?|([^\s>]+)))?|[/"'=])/y; re.lastIndex = m[0].length;
  let fim = m[0].length; for (let a; (a = re.exec(html)); fim = re.lastIndex) if (a[1]) { const k = a[1].toLowerCase(); if (!(k in at)) at[k] = limpar(a[2] ?? a[3] ?? a[4] ?? ''); }
  const resto = html.slice(fim);
  const texto = limpar(resto.replace(/^\s*>/, '').replace(/<(script|style|title|desc)\b[\s\S]*?(<\/\1>|$)/gi, ' ').replace(/<!--[\s\S]*?(-->|$)/g, ' ').replace(/<[^>]*(>|$)/g, ' '));
  const alt = /<img\b[^>]*?\salt="([^"]+)"/i.exec(resto);
  const src = /<img\b[^>]*?\ssrc="([^"]+)"/i.exec(resto), imagem = src && !src[1].startsWith('data:') ? limpar(src[1]).split(/[?#]/)[0].split('/').pop() : '';
  return { tag: m[1].toLowerCase(), at, imagem, texto: semNotas(texto), alt: alt ? limpar(alt[1]) : '' };
}

// «semNome»: só se diz que falta o nome quando é esse o problema; noutros casos, o HTML guardado pode estar cortado
function descrever(html, idioma, semNome = true) {
  if (!html) return null;
  const e = ler(html), i = idioma === 'es' ? 0 : 1; if (!e) return cortar(limpar(html), 80);
  const { tag, at } = e; if (tag === 'html' || tag === 'body') return TIPOS.pagina[i];
  const papel = PAPEL[(at.role || '').split(' ')[0]], botao = tag === 'input' && /^(submit|button|reset|image)$/i.test(at.type || '');
  const tipo = papel || (botao ? 'button' : tag === 'input' && TIPOS[at.type] && /^(checkbox|radio)$/.test(at.type) ? at.type : /^h[1-6]$/.test(tag) ? 'h' : TIPOS[tag] ? tag : DE_TEXTO.has(tag) && e.texto ? 'texto' : 'outro');
  const nome = [at['aria-label'], at.alt, e.texto, e.alt, botao ? at.value : '', at.title, at.placeholder].find((x) => x);
  if (nome) return `${TIPOS[tipo][i]} «${cortar(nome)}»`;
  // Sem nome: o que ajuda a encontrá-lo
  const ficheiro = (at.src || '').startsWith('data:') ? '' : (at.src || '').split(/[?#]/)[0].split('/').pop(), pista = [ficheiro, at.id && `id ${at.id}`, at.name && `name ${at.name}`, at.href && !/^javascript:/i.test(at.href) && `${at.href}${e.imagem ? `, ${i ? 'imagem' : 'imagen'} ${e.imagem}` : ''}`, at['http-equiv'], at.class && `class ${at.class.split(' ')[0]}`].find((x) => x);
  return `${TIPOS[tipo][i]}${tipo === 'outro' ? ` ${tag}` : ''}${semNome && COM_NOME.has(tipo) ? (i ? ' sem nome' : ' sin nombre') : ''}${pista ? ` (${cortar(pista, 110)})` : ''}`;
}

// Zona da página, a partir da localização e do próprio elemento
function zona(o, idioma) {
  const x = o.xpath || '', h = (o.html || '').slice(0, 400), i = idioma === 'es' ? 0 : 1; if (!x || /^\/html\[1\](\/body\[1\])?$/.test(x)) return ['toda la página', 'toda a página'][i];
  for (const [t, n] of [['header', ['cabecera', 'cabeçalho']], ['footer', ['pie de página', 'rodapé']], ['nav', ['menú', 'menu']], ['aside', ['columna lateral', 'coluna lateral']]]) if (new RegExp(`/${t}\\[`).test(x)) return n[i];
  // Uma ligação para a política de cookies não é o aviso
  if (/cookie/i.test(h) && !/^\s*<a\b[^>]*\shref\s*=\s*["']?(?!#|javascript:)[^"'\s>]/i.test(h)) return ['aviso de cookies', 'aviso de cookies'][i];
  return ['contenido', 'conteúdo'][i];
}

module.exports = { descrever, zona, semNotas };
