'use strict';
// O que a ferramenta mediu ou observou, em palavras, para a evidência de cada problema. As verificações próprias guardam-se em espanhol; aqui passam a português.
// Uma mensagem sem tradução nunca desaparece: mostra-se no original, com a língua marcada.
// O que se encontrou ao procurar outro acesso ao conteúdo de um menu
const ACESSO = [
  [/Ni los controles cercanos|no se encontró otro/, 'Nem os controlos próximos o abrem com o teclado, nem há outras ligações iguais, pelo endereço ou pelo nome, a que Tab chegue.'],
  [/Los enlaces del menú reciben el foco/, 'As ligações do menu recebem o foco com Tab, mas sem se verem: falta ver se alguém consegue usá-las assim.'],
  [/Los mismos enlaces están/, 'As mesmas ligações estão noutra parte da página e Tab chega a elas: falta ver se servem.'],
  [/Otro control abre lo mismo/, 'Outro controlo abre o mesmo com o teclado: falta ver se é fácil de encontrar e de perceber.'],
  [/enlace con el mismo nombre/, 'Há uma ligação com o mesmo nome noutra parte da página, mas não se sabe se dá o mesmo conteúdo.'],
  [/enlace del propio menú/, 'A ligação do próprio menu leva a outra página, que pode ter o mesmo conteúdo: não foi aberta.'],
  [/otros controles cerca/, 'Há outros controlos próximos que não se experimentaram com o teclado.'],
  [/cambia sola/, 'A página muda sozinha ou nem sempre responde igual: é preciso ver se é mesmo o rato que o abre.'],
  [/otro control/, 'Pode haver outro acesso com o teclado, mas não ficou comprovado.']
];
const PT = [
  [/^Ancho del documento (\d+) px en un viewport de (\d+) px(?:; el elemento acaba en (\d+) px)?\.( No se encontró texto, imagen ni control cortado\.)?$/, (m, a, b, c, d) => `A página ocupa ${a} px num ecrã de ${b} px${c ? `; o elemento acaba aos ${c} px` : ''}.${d ? ' Não se encontrou texto, imagem nem controlo cortado.' : ''}`],
  [/^Ancho del documento (\d+) px en un viewport de (\d+) px; el elemento \((\w+)\) acaba en (\d+) px\..*$/, 'A página ocupa $1 px num ecrã de $2 px; o elemento ($3) acaba aos $4 px. As tabelas de dados, os mapas, as imagens e os vídeos podem ter exceção.'],
  [/^La página no se desplaza en horizontal y este contenido queda (totalmente fuera de la pantalla|cortado) a (\d+) px: va de (-?\d+) a (-?\d+) px\..*$/, (m, q, a, b, c) => `A página não se desloca para o lado e este conteúdo fica ${q === 'cortado' ? 'cortado' : 'todo fora do ecrã'} a ${a} px de largura: vai dos ${b} aos ${c} px.`],
  [/^A 320×256 quedan (\d+) px de (\d+) para el contenido; .*$/, 'Num ecrã de 320 × 256 px ficam $1 px de $2 de altura para o conteúdo; o resto está ocupado por elementos fixos.'],
  [/^A 390×844, los 5 puntos del elemento quedan tapados por (.+)\.$/, (m, x) => `Num ecrã de 390 × 844 px, o elemento onde o teclado para fica todo tapado por ${blocoDe(x, 1)}.`],
  [/^Al recibir el foco con el teclado no cambia ningún píxel de la pantalla\.$/, 'Quando o teclado chega ao elemento, não muda nenhum píxel do ecrã.'],
  [/^No cambia ningún píxel alrededor del elemento al recibir el foco\.$/, 'Quando o teclado chega ao elemento, não muda nenhum píxel à volta dele.'],
  [/^Recibe el foco con Tab estando fuera de la pantalla, y la página no lo trae a la vista\.$/, 'A tecla Tab para neste elemento quando ele está fora do ecrã, e a página não o traz à vista.'],
  [/^Recibe el foco y no se ve en pantalla\.$/, 'A tecla Tab para neste elemento e ele não se vê no ecrã.'],
  [/^Recibe el foco con Tab y lo pierde de inmediato .*$/, 'A tecla Tab para neste elemento, mas ele perde logo o foco (por exemplo, onfocus="blur()").'],
  [/^Un clic muestra (\d+) textos nuevos \((.*)\), pero el control no recibe el foco y no se encontró otro control que muestre lo mismo con el teclado\.$/, 'Um clique mostra $1 textos novos ($2), mas a tecla Tab não para neste controlo. Procurou-se outro acesso só pelo endereço das ligações: podem existir as mesmas ligações com outro endereço, por exemplo no rodapé.'],
  [/^Un clic muestra (\d+) textos? nuevos? \((.*)\), pero el control no recibe el foco(.*)$/, (m, n, l, r) => `Um clique mostra ${n === '1' ? '1 texto novo' : `${n} textos novos`} (${l}), mas a tecla Tab não para neste controlo. ${(ACESSO.find(([re]) => re.test(r)) || ['', ''])[1]}`.trim()],
  [/^El elemento aparece al bajar la página, no tiene texto y el navegador no le da ningún nombre\.$/, 'O elemento aparece ao descer a página, não tem texto e o navegador não lhe dá nenhum nome.'],
  [/^Al pasar el ratón se muestran? (\d+) textos? nuevos? \((.*)\), pero el teclado no los? muestra(.*)$/, (m, n, l, r) => `Ao passar o rato ${n === '1' ? 'aparece 1 texto novo' : `aparecem ${n} textos novos`} (${l}), mas o teclado não ${n === '1' ? 'o' : 'os'} mostra. ${(ACESSO.find(([re]) => re.test(r)) || ['', ''])[1]}`.trim()],
  [/^Con el elemento a la vista, su texto sigue oculto y el navegador no le da ningún nombre\.$/, 'Com o elemento à vista, o texto dele continua escondido e o navegador não lhe dá nenhum nome.'],
  [/^Con (.*) abierto, el foco pasa por detrás del panel en (\d+) de (\d+) pulsaciones de Tab( y nunca entra en él)?\. Con Esc no se cierra\.$/, (m, n, a, b, x) => `Com ${n} aberto, o foco passa por trás do painel em ${a} de ${b} toques em Tab${x ? ' e nunca entra nele' : ''}. Com Esc não se fecha.`],
  [/^Al escribir una letra, la página inicia un envío automático\. .*$/, 'Ao escrever uma letra, a página inicia um envio automático. Foi bloqueado: falta ver se, ao receber a resposta, o foco se perde ou o conteúdo muda sem aviso.'],
  [/^Al escribir una sola letra, sin pulsar Intro, la página intenta cambiar de dirección.*$/, 'Ao escrever uma só letra, sem carregar em Enter, a página tenta mudar de endereço. Só se admite se a página o avisar antes.'],
  [/^Al escribir una sola letra, sin pulsar Intro, el campo pierde el foco.*$/, 'Ao escrever uma só letra, sem carregar em Enter, o campo perde o foco. Só se admite se a página o avisar antes.'],
  [/^Al pulsar letras, números y símbolos sueltos, .*$/, 'Ao carregar em letras, números e símbolos soltos, sem nenhum campo ativo, a página muda.'],
  [/^La página no tiene enlace para saltar al contenido, .*$/, 'A página não tem ligação para saltar para o conteúdo, nem zona principal (main), nem títulos marcados.'],
  [/^La página no tiene ningún encabezado y este texto se ve como un título: (\d+) px, frente a (\d+) px del texto normal\.$/, 'A página não tem nenhum título marcado e este texto parece um: $1 px, face a $2 px do texto normal.'],
  [/^No hay ninguna etiqueta visible junto al campo\. Solo se ve (.*) dentro del campo, .*$/, 'Não há nenhuma etiqueta visível junto ao campo. Só se vê $1 dentro dele, que muda ao preencher.'],
  [/^No hay ninguna etiqueta visible junto al campo\.$/, 'Não há nenhuma etiqueta visível junto ao campo.'],
  [/^Formas detectadas: (.*)\. No se aplica.*$/, (m, l) => `Caminhos encontrados: ${l.replace('navegación', 'menu').replace('búsqueda', 'pesquisa').replace('mapa del sitio', 'mapa do site').replace('ninguna', 'nenhum')}. Não se aplica a passos de um processo.`],
  [/^Escucha (.*) y no recibe el foco\.$/, 'Reage ao rato ($1), mas a tecla Tab não para nele.'],
  [/^Tiene cursor de mano y no recibe el foco\.$/, 'O cursor muda para uma mão, mas a tecla Tab não para nele.'],
  [/^Texto sobre imagen: casi todo el fondo llega al mínimo.*$/, 'Texto sobre imagem: quase todo o fundo atinge o mínimo, mas uma parte não.'],
  [/^Aparece contenido al pasar el puntero\. Con Esc (se|no se) cierra\.( Se mantiene al llevar el puntero encima\.| Desaparece al llevar el puntero encima\.)?$/, (m, e, k) => `Aparece conteúdo ao passar o rato. Com Esc ${e === 'se' ? 'fecha-se' : 'não se fecha'}.${!k ? '' : /mantiene/.test(k) ? ' Mantém-se ao levar o rato para cima.' : ' Desaparece ao levar o rato para cima.'}`],
  [/^El texto queda recortado \((-?\d+) px en horizontal, (-?\d+) px en vertical\)\.$/, 'O texto fica cortado ($1 px na horizontal, $2 px na vertical).'],
  [/^El destino «(.*)» no existe\.$/, 'O destino «$1» não existe.'], [/^El borde y el fondo del campo llegan como máximo a ([\d.]+):1 .*$/, 'A borda e o fundo do campo chegam no máximo a $1:1 face ao que os rodeia (mínimo 3:1).'],
  [/^Se mueve sin parar o durante más de 5 segundos: .*$/, 'Mexe-se sem parar ou durante mais de 5 segundos.'], [/^El texto se refiere a un elemento por posición, forma o color\.$/, 'O texto refere-se a um elemento pela posição, forma ou cor.'], [/^El texto no describe el tema o la finalidad\.$/, 'O texto não descreve o tema ou a finalidade.'],
  [/^Reproductor externo: .*$/, 'Leitor de vídeo externo.'], [/^Tiene pista de subtítulos: .*$/, 'O vídeo tem legendas: falta ver se estão certas.'], [/^Vídeo sin elemento track de subtítulos\.$/, 'O vídeo não tem legendas associadas.'], [/^Comprobar si es solo audio .*$/, 'Áudio ou vídeo encontrado na página.'], [/^Tiene autoplay .*$/, 'Começa sozinho e tem som.'],
  [/^Usa order o una dirección inversa: .*$/, 'O código muda a ordem visual dos elementos.'], [/^Escucha gestos: .*$/, 'Reage a gestos.'], [/^Actúa al pulsar .*$/, 'Atua ao premir e não ao largar.'], [/^La página cambió de dirección al avanzar con Tab\.$/, 'A página mudou de endereço ao avançar com Tab.'], [/^Campo de contraseña sin atributo autocomplete\.?.*$/, 'O campo da palavra-passe não permite o preenchimento automático (falta autocomplete).'], [/^El evento paste se cancela .*$/, 'A página impede colar no campo. Falta ver se há outra forma de entrar sem memorizar nem transcrever.'], [/^Elemento con draggable="true"\.?.*$/, 'O elemento pode arrastar-se.'], [/^Iframe de CAPTCHA: .*$/, 'Há um CAPTCHA. Falta ver se existe alternativa sem teste cognitivo.'],
  [/^El foco retrocede: pasa de y=(-?\d+) px a y=(-?\d+) px sin cambiar de columna\.$/, 'O foco recua: passa da altura $1 px para a altura $2 px, na mesma coluna.'],
  [/^tabindex="(\d+)": altera el orden natural\.$/, 'O código (tabindex="$1") altera a ordem natural do teclado.'],
  [/^A (.+?), el foco queda en (un elemento|un ciclo de (\d+) elementos) y no sale con Tab, Mayús\+Tab ni Esc: (.*)\. Comprobar si hay otra salida.*$/, (m, v, c, n, l) => `Num ecrã de ${v}, o foco fica preso ${n ? `num ciclo de ${n} elementos` : 'num elemento'} e não sai com Tab, Shift+Tab nem Esc: ${l}. Falta ver se há outra saída com o teclado (por exemplo, um botão «Fechar») e se a página a explica.`],
  [/^Texto sobre imagen sin resultado de las reglas y sin medición fiable.*$/, 'Texto sobre imagem que nenhuma regra avaliou e que não se conseguiu medir com segurança.'],
  [/^Con el elemento a la vista, su texto sigue oculto y el nombre es solo un símbolo \((.*)\)\.$/, 'Com o elemento à vista, o texto dele continua escondido e o nome é só um símbolo ($1).'],
  [/^Se abrió una ventana al avanzar con Tab\.$/, 'Abriu-se uma janela ao avançar com Tab.']
];
// Mensagens em inglês do axe-core e do QualWeb, nas duas línguas do relatório
const n1 = (x) => String(x).replace('.', ','), INGLES = [
  [/Target has insufficient size \(([\d.]+)px by ([\d.]+)px/, (m) => [`Mide ${n1(m[1])} × ${n1(m[2])} px. El mínimo es 24 × 24 px o un espacio equivalente alrededor.`, `Mede ${n1(m[1])} × ${n1(m[2])} px. O mínimo é 24 × 24 px ou um espaço equivalente à volta.`]],
  [/Text alternative needs manual verification/, (m, h) => { const a = /<img\b[^>]*?\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(h || ''), x = a && (a[1] ?? a[2]).trim(); return x ? [`El texto alternativo es «${x}». La regla pide que lo compruebe una persona.`, `O texto alternativo é «${x}». A regra pede que uma pessoa o verifique.`] : ['La regla pide que una persona compruebe el texto alternativo.', 'A regra pede que uma pessoa verifique o texto alternativo.']; }],
  [/explicit <label> that is hidden/, () => ['El campo tiene una etiqueta en el código, pero está oculta.', 'O campo tem uma etiqueta no código, mas está escondida.']],
  [/multiple elements referenced with ARIA with the same id attribute: (\S+)/, (m) => [`El código interno (id) repetido es «${m[1]}».`, `O código interno (id) repetido é «${m[1]}».`]],
  [/Element does not have an alt attribute/, () => ['La imagen no tiene texto alternativo en el código.', 'A imagem não tem texto alternativo no código.']],
  [/doesn't have an accessible name, or it's empty|does not have text that is visible to screen readers/, () => ['El código no da ningún nombre al elemento.', 'O código não dá nenhum nome ao elemento.']],
  [/owns elements that doesn't have the correct role|list item is not contained in a correct list element/, () => ['La lista contiene algo que no está marcado como elemento de lista, o está vacía.', 'A lista contém algo que não está marcado como item de lista, ou está vazia.']]
];

// «<div id="aviso">» em palavras
function blocoDe(x, i) { const m = /^<(\w+)(?: id="([^"]*)")?[^>]*>$/.exec(x); return m ? (m[2] ? [`un bloque de la página (id «${m[2]}»)`, `um bloco da página (id «${m[2]}»)`] : ['un bloque de la página', 'um bloco da página'])[i] : x; }
const limpo = (m) => String(m).replace(/^(.*?«)[^«»]*Created with [A-Z]\w+\.?\s*/, '$1').replace(/\s+/g, ' ').trim();
function traduzir(f, idioma, html) {
  const propria = /^playwright:/.test(f.regla || ''), m = limpo(f.mensaje || ''); if (!m) return null;
  if (propria) { if (idioma === 'es') return { texto: m.replace(/quedan tapados por (<[^>]*>)/, (q, b) => `quedan tapados por ${blocoDe(b, 0)}`).replace(/ y no se encontró otro control que muestre lo mismo con el teclado\.$/, '. Se buscó otro acceso solo por la dirección de los enlaces: pueden existir los mismos enlaces con otra dirección, por ejemplo en el pie.').replace(/Comprobar si otro control permite lo mismo con el teclado\.$/, 'Puede haber otro acceso con el teclado, pero no quedó comprobado.') }; const x = PT.find(([re]) => re.test(m)); return x ? { texto: m.replace(x[0], x[1]) } : { texto: m, lingua: 'es' }; }
  for (const [re, g] of INGLES) { const x = re.exec(m); if (x) return { texto: g(x, html)[idioma === 'es' ? 0 : 1] }; }
  return { texto: m, lingua: 'en' };
}
// Observações diferentes: { lista: [{ texto, lingua? }], mais }. As mensagens em inglês sem tradução vêm só se não houver outra evidência («original»)
function observacoes(ocs, idioma, { max = 3, original = false, tamanhos = true } = {}) {
  const m = new Map(), en = new Map();
  for (const o of ocs) for (const f of o.fuentes || []) { const x = !tamanhos && /insufficient size/.test(f.mensaje || '') ? null : traduzir(f, idioma, o.html); if (x) (x.lingua === 'en' ? en : m).set(x.texto, x); }
  const l = m.size || !original ? [...m.values()] : [...en.values()];
  return { lista: l.slice(0, max), mais: Math.max(0, l.length - max) };
}
module.exports = { observacoes, traduzir, limpo };
