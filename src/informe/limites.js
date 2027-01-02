'use strict';
// Limites da análise em palavras simples, nas duas línguas. A ferramenta guarda-os em português. O que não tiver tradução mostra-se como está.
const L = [
  [/^carga: a página não terminou de carregar em (.+) s;.*$/, 'Carga: la página no terminó de cargar en $1 s. Se analizó como estaba y puede faltar contenido.', 'Carga: a página não terminou de carregar em $1 s. Foi analisada como estava e pode faltar conteúdo.'],
  [/^indicador de foco: só foram verificados os primeiros (.+) elementos de (.+)$/, 'Cambio visual al llegar con el teclado: solo se comprobaron $1 de $2 elementos.', 'Mudança visual ao chegar com o teclado: só se verificaram $1 de $2 elementos.'],
  [/^indicador de foco: (.+) elementos não puderam ser avaliados.*$/, 'Cambio visual al llegar con el teclado: $1 elementos quedaron sin probar (ocultos o sin recibir el foco).', 'Mudança visual ao chegar com o teclado: $1 elementos ficaram sem teste (escondidos ou sem receber o foco).'],
  [/^hover: só se experimentaram os primeiros (.+) elementos de (.+)$/, 'Contenido que aparece al pasar el ratón: solo se probaron $1 de $2 elementos.', 'Conteúdo que aparece ao passar o rato: só se experimentaram $1 de $2 elementos.'],
  [/^hover: só se procurou conteúdo novo nos primeiros (.+) elementos da página$/, 'Contenido que aparece al pasar el ratón: solo se buscó en los primeros $1 elementos de la página.', 'Conteúdo que aparece ao passar o rato: só se procurou nos primeiros $1 elementos da página.'],
  [/^nome à vista: só foram verificados os primeiros (.+) elementos.*$/, 'Nombre de enlaces y botones que aparecen al bajar la página: solo se comprobaron los primeros $1.', 'Nome das ligações e botões que aparecem ao descer a página: só se verificaram os primeiros $1.'],
  [/^nome à vista: a página continua depois dos primeiros (.+) ecrãs percorridos$/, 'Nombre de enlaces y botones que aparecen al bajar la página: solo se recorrieron las primeras $1 pantallas.', 'Nome das ligações e botões que aparecem ao descer a página: só se percorreram os primeiros $1 ecrãs.'],
  [/^menus: só se passou o rato por (.+) de (.+) elementos com submenu$/, 'Menús: solo se pasó el ratón por $1 de $2 elementos con submenú.', 'Menus: só se passou o rato por $1 de $2 elementos com submenu.'],
  [/^menus: só se abriram os primeiros (.+) de (.+) controlos$/, 'Menús: solo se abrieron $1 de $2 controles.', 'Menus: só se abriram $1 de $2 controlos.'],
  [/^menus: (.+) controlos? não (?:foi aberto|foram abertos) por precaução$/, 'Menús: $1 sin abrir por precaución.', 'Menus: $1 por abrir, por precaução.'],
  [/^menus: (.+) controlos? (?:pediu|pediram) conteúdo ao servidor.*$/, 'Menús que piden su contenido al servidor: $1. La petición se bloqueó y ese contenido no se vio.', 'Menus que pedem o conteúdo ao servidor: $1. O pedido foi bloqueado e esse conteúdo não foi visto.'],
  [/^menus: (.+) elementos? com submenu estava.*$/, 'Submenús tapados por otro contenido, sin probar con el ratón: $1.', 'Submenus tapados por outro conteúdo, por experimentar com o rato: $1.'],
  [/^menus: (.+) folhas? de estilo de outro domínio.*$/, 'Hojas de estilo de otro dominio que no se pudieron leer: $1. Puede haber submenús sin probar.', 'Folhas de estilo de outro domínio que não se puderam ler: $1. Pode haver submenus por experimentar.'],
  [/^menus: (.+) componentes? com shadow DOM.*$/, 'Componentes con shadow DOM donde no se buscaron menús: $1.', 'Componentes com shadow DOM onde não se procuraram menus: $1.'],
  [/^escrita: só se escreveu nos primeiros (.+) de (.+) campos$/, 'Escritura en campos: solo se probaron $1 de $2 campos.', 'Escrita em campos: só se experimentaram $1 de $2 campos.'],
  [/^escrita: ao escrever, a página pediu dados.*$/, 'Escritura en campos: la página pidió datos al servidor. La petición se bloqueó y no se vio qué haría con la respuesta.', 'Escrita em campos: a página pediu dados ao servidor. O pedido foi bloqueado e não se viu o que faria com a resposta.'],
  [/^atalhos: ao carregar nas teclas.*$/, 'Atajos de teclado: la página pidió datos al servidor. La petición se bloqueó y no se vio qué haría.', 'Atalhos de teclado: a página pediu dados ao servidor. O pedido foi bloqueado e não se viu o que faria.'],
  [/^contraste: só foram medidos os primeiros (.+) textos sobre imagem$/, 'Contraste: solo se midieron los primeros $1 textos sobre imagen.', 'Contraste: só se mediram os primeiros $1 textos sobre imagem.'],
  [/^reflow: só se listam os primeiros (.+) de (.+) conteúdos cortados$/, 'Pantalla estrecha: solo se listan $1 de $2 contenidos cortados.', 'Ecrã estreito: só se listam $1 de $2 conteúdos cortados.'],
  [/^reflow: só se listam os primeiros (.+) de (.+) elementos que alargam a página$/, 'Pantalla estrecha: solo se listan $1 de $2 elementos que ensanchan la página.', 'Ecrã estreito: só se listam $1 de $2 elementos que alargam a página.'],
  [/^reflow: só se listam os primeiros (.+) de (.+) conteúdos com possível exceção$/, 'Pantalla estrecha: solo se listan $1 de $2 contenidos que pueden tener excepción.', 'Ecrã estreito: só se listam $1 de $2 conteúdos que podem ter exceção.'],
  [/^navegação: só se compararam as primeiras (.+) de (.+) ligações dos menus$/, 'Menús: solo se compararon entre páginas los primeros $1 de $2 enlaces.', 'Menus: só se compararam entre páginas as primeiras $1 de $2 ligações.'],
  [/^ampliação e espaçamento: só foram medidos os primeiros (.+) textos$/, 'Ampliación y espaciado: solo se midieron los primeros $1 textos.', 'Ampliação e espaçamento: só se mediram os primeiros $1 textos.'],
  [/^eventos: só foram vistos os primeiros (.+) elementos com eventos$/, 'Acciones de ratón: solo se vieron los primeros $1 elementos.', 'Ações de rato: só se viram os primeiros $1 elementos.'],
  [/^percurso de teclado: (.+)$/, 'Recorrido con el teclado: $1', 'Percurso com o teclado: $1'], [/^percurso com Tab a (.+?): (.+)$/, 'Recorrido con Tab a $1: $2', 'Percurso com Tab a $1: $2'],
  [/^cookies: aviso fechado com «(.+)» \(rejeitar\)$/, 'Aviso de cookies: se cerró con «$1», que rechaza, para analizar la página sin nada encima.', 'Aviso de cookies: fechou-se com «$1», que rejeita, para analisar a página sem nada por cima.'],
  [/^cookies: aviso fechado com «(.+)» \(necessarios\)$/, 'Aviso de cookies: se cerró con «$1», que solo acepta las necesarias. No se reconoció un botón para rechazarlas todas.', 'Aviso de cookies: fechou-se com «$1», que só aceita os necessários. Não se reconheceu um botão para rejeitar todos.'],
  [/^cookies: aviso fechado com «(.+)» \(aceitar\)$/, 'Aviso de cookies: se cerró con «$1», que acepta. No se reconoció un botón para rechazar.', 'Aviso de cookies: fechou-se com «$1», que aceita. Não se reconheceu um botão para rejeitar.'],
  [/^cookies: do próprio aviso.*$/, 'Aviso de cookies: del propio aviso solo se hicieron pruebas automáticas. Revise a mano el teclado y el foco.', 'Aviso de cookies: do próprio aviso só se fizeram testes automáticos. Reveja à mão o teclado e o foco.'],
  [/^cookies: o próprio aviso não foi analisado$/, 'Aviso de cookies: el propio aviso no se pudo analizar. Revíselo a mano.', 'Aviso de cookies: o próprio aviso não se conseguiu analisar. Reveja-o à mão.'],
  [/^cookies: o aviso não se conseguiu fechar.*$/, 'Aviso de cookies: no se pudo cerrar y puede tapar contenido. Hay textos sin medir: revíselos a mano.', 'Aviso de cookies: não se conseguiu fechar e pode tapar conteúdo. Há textos por medir: reveja-os à mão.'],
  [/^sessão: (.+)$/, 'Sesión: la página muestra una petición de contraseña. Confirme en la captura que es el área privada y no el inicio de sesión.', 'Sessão: a página mostra um pedido de palavra-passe. Confirme na captura que é a área privada e não o login.'],
  [/^([\w-]+): só se listam os primeiros (.+) de (.+) casos$/, 'Regla $1: solo se listan $2 de $3 casos.', 'Regra $1: só se listam $2 de $3 casos.']
];
// Os mesmos limites com números diferentes juntam-se: «40 de 69 a 109 elementos»
// Só as quantidades: «1366×768», «p01-0002.jpg» e outros nomes ficam inteiros
const CONTA = /(?<![\w×.,/-])\d+(?![\w×/-]|[.,]\w)/g;
function limites(l, idioma) {
  const m = new Map();
  for (const x of l) { const nums = x.texto.match(CONTA) || [], k = x.texto.replace(CONTA, '\u0001'); const g = m.get(k) || { k, paginas: [], nums: nums.map(() => []) }; if (!g.paginas.includes(x.pagina)) g.paginas.push(x.pagina); nums.forEach((n, i) => g.nums[i].push(+n)); m.set(k, g); }
  return [...m.values()].map((g) => {
    let i = 0; const texto = g.k.replace(/\u0001/g, () => { const n = g.nums[i++], a = Math.min(...n), b = Math.max(...n); return a === b ? a : `${a} a ${b}`; });
    const x = L.find(([re]) => re.test(texto)); return { paginas: g.paginas, texto: x ? texto.replace(x[0], x[idioma === 'es' ? 1 : 2]) : texto };
  });
}
module.exports = { limites };
