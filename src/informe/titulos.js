'use strict';
// Título de cada problema em linguagem simples, para o relatório e para os testes manuais: [espanhol, português].
// Regras diferentes com o mesmo título, no mesmo critério e com a mesma decisão, são um só problema no relatório.
// O nome original da regra fica no Excel e em resultados.json. Regra sem título aqui: usa-se o efeito do critério.
const { POR_ID } = require('../mapeo');
const { PW } = require('../motores/navegador');
const { ficha } = require('./fichas');

const GRUPOS = [
  // Imagens e multimédia
  ['image-alt role-img-alt svg-img-alt QW-ACT-R17 QW-ACT-R21', 'Imagen sin texto alternativo', 'Imagem sem texto alternativo'],
  ['object-alt QW-ACT-R42 QW-WCAG-T11', 'Objeto incrustado sin texto alternativo', 'Objeto incorporado sem texto alternativo'],
  ['input-image-alt QW-ACT-R6 QW-WCAG-T5', 'Botón de imagen sin texto alternativo', 'Botão de imagem sem texto alternativo'],
  ['area-alt QW-WCAG-T1', 'Zona de un mapa de imagen sin texto alternativo', 'Zona de um mapa de imagem sem texto alternativo'],
  ['aria-meter-name aria-progressbar-name', 'Indicador de progreso o de medida sin nombre', 'Indicador de progresso ou de medida sem nome'],
  ['QW-WCAG-T8', 'El texto alternativo puede no describir la imagen', 'O texto alternativo pode não descrever a imagem'],
  ['QW-WCAG-T10', 'Imagen y texto seguidos con enlaces al mismo destino', 'Imagem e texto seguidos com ligações para o mesmo destino'],
  ['audio-caption QW-ACT-R29 QW-ACT-R58 QW-ACT-R59', 'Audio sin transcripción', 'Áudio sem transcrição'],
  ['QW-ACT-R31', 'Vídeo sin sonido y sin alternativa', 'Vídeo sem som e sem alternativa'],
  ['video-caption QW-ACT-R26', 'Vídeo sin subtítulos', 'Vídeo sem legendas'],
  ['QW-ACT-R23 QW-ACT-R32', 'Vídeo sin audiodescripción', 'Vídeo sem audiodescrição'],
  ['no-autoplay-audio QW-ACT-R15', 'Audio que empieza solo', 'Áudio que começa sozinho'],
  // Estrutura
  ['QW-WCAG-T9', 'Los encabezados pueden no organizar bien la página', 'Os cabeçalhos podem não organizar bem a página'],
  ['QW-BP1', 'Comprobar que los encabezados están marcados como tales', 'Verificar se os cabeçalhos estão marcados como tal'],
  ['p-as-heading', 'Texto con aspecto de encabezado que no está marcado como tal', 'Texto com aspeto de cabeçalho que não está marcado como tal'],
  ['QW-WCAG-T32 list listitem definition-list dlitem', 'Lista mal marcada en el código', 'Lista mal marcada no código'],
  ['QW-WCAG-T2 table-fake-caption', 'Tabla sin título asociado', 'Tabela sem título associado'],
  ['QW-WCAG-T4', 'Tabla de datos sin resumen', 'Tabela de dados sem resumo'],
  ['QW-WCAG-T12 QW-WCAG-T18', 'Tabla usada para maquetar o datos sin marcar como tabla', 'Tabela usada para paginar ou dados não marcados como tabela'],
  ['QW-ACT-R36 QW-ACT-R39 QW-WCAG-T14 QW-WCAG-T25 td-has-header td-headers-attr th-has-data-cells', 'Celdas de tabla sin relación correcta con sus encabezados', 'Células de tabela sem relação correta com os cabeçalhos'],
  ['QW-WCAG-T3', 'Grupo de campos sin título común', 'Grupo de campos sem título comum'],
  ['QW-WCAG-T17', 'La etiqueta del campo puede no estar bien colocada', 'A etiqueta do campo pode não estar bem colocada'],
  ['form-field-multiple-labels', 'Campo con varias etiquetas', 'Campo com várias etiquetas'],
  ['aria-required-children aria-required-parent QW-ACT-R33 QW-ACT-R38', 'Componente ARIA con la estructura incompleta', 'Componente ARIA com a estrutura incompleta'],
  ['aria-hidden-body', 'Toda la página está oculta para el lector de pantalla', 'Toda a página está oculta para o leitor de ecrã'],
  // Aspeto e ampliação
  ['color-contrast contraste-pixeles QW-ACT-R37', 'Texto con poco contraste', 'Texto com pouco contraste'],
  ['QW-WCAG-T31', 'Color de texto o de fondo definido sin el otro', 'Cor do texto ou do fundo definida sem a outra'],
  ['link-in-text-block', 'Enlace que solo se distingue del texto por el color', 'Ligação que só se distingue do texto pela cor'],
  ['meta-viewport QW-ACT-R14', 'La página impide ampliar', 'A página impede a ampliação'],
  ['QW-ACT-R40', 'Texto que puede cortarse al ampliar', 'Texto que pode ficar cortado ao ampliar'],
  ['QW-WCAG-T28', 'Tamaños de letra en unidades fijas', 'Tamanhos de letra em unidades fixas'],
  ['avoid-inline-spacing QW-ACT-R67 QW-ACT-R68 QW-ACT-R69', 'Espaciado del texto que no se puede ajustar', 'Espaçamento do texto que não se pode ajustar'],
  ['css-orientation-lock QW-ACT-R7', 'La página bloquea la orientación de la pantalla', 'A página bloqueia a orientação do ecrã'],
  // Teclado e navegação
  ['scrollable-region-focusable QW-ACT-R43', 'Zona con desplazamiento a la que no llega el teclado', 'Zona com deslocamento a que o teclado não chega'],
  ['frame-focusable-content QW-ACT-R70', 'Contenido de un iframe al que no llega el teclado', 'Conteúdo de um iframe a que o teclado não chega'],
  ['server-side-image-map', 'Mapa de imagen que no funciona con teclado', 'Mapa de imagem que não funciona com teclado'],
  ['QW-WCAG-T6', 'Función que puede depender solo del ratón', 'Função que pode depender só do rato'],
  ['QW-WCAG-T24', 'La página retira el foco al recibirlo', 'A página retira o foco ao recebê-lo'],
  ['QW-ACT-R62', 'El foco del teclado puede no verse', 'O foco do teclado pode não se ver'],
  ['bypass QW-ACT-R63 QW-ACT-R64 QW-ACT-R73 QW-ACT-R74 QW-ACT-R75', 'Sin forma de saltar el contenido repetido', 'Sem forma de saltar o conteúdo repetido'],
  ['QW-WCAG-T23', 'Comprobar el enlace para saltar al contenido principal', 'Verificar a ligação para saltar para o conteúdo principal'],
  ['QW-BP17', 'Comprobar los enlaces para saltar bloques repetidos', 'Verificar as ligações para saltar blocos repetidos'],
  ['document-title QW-ACT-R1', 'Página sin título', 'Página sem título'],
  ['link-name QW-ACT-R12 QW-WCAG-T21', 'Enlace sin nombre', 'Ligação sem nome'],
  ['QW-ACT-R44', 'Enlaces con el mismo texto y destinos distintos', 'Ligações com o mesmo texto e destinos diferentes'],
  ['QW-WCAG-T20', 'Enlace que depende del atributo title para entenderse', 'Ligação que depende do atributo title para se perceber'],
  ['QW-WCAG-T15', 'Comprobar que hay más de una forma de llegar a las páginas', 'Verificar se há mais de uma forma de chegar às páginas'],
  ['meta-refresh QW-ACT-R4', 'La página se recarga o cambia sola', 'A página recarrega ou muda sozinha'],
  ['blink marquee QW-WCAG-T13 QW-WCAG-T30', 'Texto que parpadea o se mueve sin parar', 'Texto que pisca ou se move sem parar'],
  ['target-size', 'Zona de clic demasiado pequeña', 'Zona de clique demasiado pequena'],
  // Idioma e formulários
  ['html-has-lang QW-ACT-R2', 'La página no indica su idioma', 'A página não indica o idioma'],
  ['html-xml-lang-mismatch', 'La página indica dos idiomas distintos', 'A página indica dois idiomas diferentes'],
  ['html-lang-valid QW-ACT-R5', 'El idioma indicado para la página no es válido', 'O idioma indicado para a página não é válido'],
  ['valid-lang QW-ACT-R22', 'El idioma indicado para un fragmento no es válido', 'O idioma indicado para um trecho não é válido'],
  ['autocomplete-valid QW-ACT-R24', 'Valor de autocomplete incorrecto', 'Valor de autocomplete incorreto'],
  ['QW-WCAG-T19', 'Comprobar el botón de envío del formulario', 'Verificar o botão de envio do formulário'],
  ['QW-ACT-R41', 'Comprobar los mensajes de error del formulario', 'Verificar as mensagens de erro do formulário'],
  ['label aria-input-field-name aria-toggle-field-name select-name QW-ACT-R16', 'Campo sin etiqueta', 'Campo sem etiqueta'],
  // Nome, função e valor
  ['button-name input-button-name QW-ACT-R11', 'Botón sin nombre', 'Botão sem nome'],
  ['aria-command-name', 'Botón, enlace u opción de menú sin nombre', 'Botão, ligação ou opção de menu sem nome'],
  ['label-content-name-mismatch QW-ACT-R30', 'El nombre accesible no incluye el texto visible', 'O nome acessível não inclui o texto visível'],
  ['frame-title QW-ACT-R19', 'Iframe sin nombre', 'Iframe sem nome'],
  ['frame-title-unique QW-ACT-R10', 'Iframes distintos con el mismo nombre', 'Iframes diferentes com o mesmo nome'],
  ['aria-tab-name aria-tooltip-name summary-name QW-ACT-R66', 'Componente interactivo sin nombre', 'Componente interativo sem nome'],
  ['aria-hidden-focus QW-ACT-R13', 'Elemento oculto para el lector de pantalla que recibe el foco', 'Elemento oculto para o leitor de ecrã que recebe o foco'],
  ['nested-interactive QW-ACT-R65', 'Control interactivo dentro de otro', 'Controlo interativo dentro de outro'],
  ['QW-WCAG-T26', 'Control hecho sin indicar su función', 'Controlo feito sem indicar a sua função'],
  ['duplicate-id-aria', 'Identificador repetido que rompe la relación entre elementos', 'Identificador repetido que quebra a relação entre elementos'],
  ['aria-allowed-attr aria-prohibited-attr aria-conditional-attr aria-deprecated-role aria-required-attr aria-roledescription aria-roles aria-valid-attr aria-valid-attr-value aria-braille-equivalent QW-ACT-R20 QW-ACT-R25 QW-ACT-R27 QW-ACT-R28 QW-ACT-R34', 'Uso incorrecto de ARIA', 'Utilização incorreta de ARIA'],
  ['QW-WCAG-T16', 'Comprobar que el HTML cumple la especificación', 'Verificar se o HTML cumpre a especificação']
];
const TITULOS = Object.fromEntries(GRUPOS.flatMap(([regras, es, pt]) => regras.split(' ').map((r) => [r, { es, pt }])));

// O que fazer, quando a recomendação geral do critério não chega para este problema
const CORRECOES = [
  ['QW-WCAG-T10', 'Unir la imagen y el texto en un solo enlace, con la imagen decorativa (alt vacío).', 'Juntar a imagem e o texto numa só ligação, com a imagem decorativa (alt vazio).'],
  ['meta-refresh QW-ACT-R4', 'Quitar la recarga automática o dejar que la persona la active.', 'Retirar o recarregamento automático ou deixar que a pessoa o ative.'],
  ['QW-WCAG-T31', 'Definir siempre juntos el color del texto y el del fondo.', 'Definir sempre em conjunto a cor do texto e a do fundo.'],
  ['QW-WCAG-T32 list listitem definition-list dlitem', 'Marcar las listas con ul, ol o dl y sus elementos.', 'Marcar as listas com ul, ol ou dl e os respetivos itens.'],
  ['QW-WCAG-T9 QW-BP1 p-as-heading', 'Marcar con h1 a h6 solo lo que es un encabezado, sin saltos de nivel.', 'Marcar com h1 a h6 só o que é cabeçalho, sem saltos de nível.'],
  ['label aria-input-field-name aria-toggle-field-name select-name QW-ACT-R16', 'Asociar al campo una etiqueta visible con label.', 'Associar ao campo uma etiqueta visível com label.'],
  ['QW-WCAG-T17', 'Poner la etiqueta antes del campo (o después, en casillas y botones de opción).', 'Pôr a etiqueta antes do campo (ou depois, em caixas de verificação e botões de opção).'],
  ['aria-command-name', 'Dar al elemento un texto visible o un aria-label que diga qué hace.', 'Dar ao elemento um texto visível ou um aria-label que diga o que faz.'],
  ['html-xml-lang-mismatch', 'Poner el mismo idioma en lang y xml:lang, o dejar solo lang.', 'Pôr o mesmo idioma em lang e xml:lang, ou deixar só lang.'],
  ['aria-hidden-body', 'Quitar aria-hidden del elemento body.', 'Retirar aria-hidden do elemento body.'],
  ['aria-hidden-focus QW-ACT-R13', 'Quitar el elemento del recorrido del teclado, o dejar de ocultarlo con aria-hidden.', 'Retirar o elemento do percurso do teclado, ou deixar de o ocultar com aria-hidden.'],
  ['button-name input-button-name QW-ACT-R11', 'Dar al botón un texto visible o un aria-label que diga qué hace.', 'Dar ao botão um texto visível ou um aria-label que diga o que faz.'],
  ['link-name QW-ACT-R12 QW-WCAG-T21', 'Dar al enlace un texto que diga adónde lleva; si solo tiene una imagen, en su alt.', 'Dar à ligação um texto que diga para onde leva; se só tiver uma imagem, no alt da imagem.'],
  ['QW-WCAG-T20', 'Poner la información del title en el texto del enlace.', 'Pôr a informação do title no texto da ligação.'],
  ['frame-title QW-ACT-R19', 'Dar al iframe un title que describa su contenido.', 'Dar ao iframe um title que descreva o conteúdo.'],
  ['meta-viewport QW-ACT-R14', 'Quitar user-scalable=no y maximum-scale de la etiqueta viewport.', 'Retirar user-scalable=no e maximum-scale da etiqueta viewport.'],
  ['scrollable-region-focusable QW-ACT-R43', 'Hacer que la zona reciba el foco (tabindex="0") y tenga nombre, o que contenga controles que lo reciban.', 'Fazer com que a zona receba o foco (tabindex="0") e tenha nome, ou que contenha controlos que o recebam.'],
  ['QW-WCAG-T24 playwright:foco-retirado', 'Quitar el código que retira el foco (blur) al recibirlo.', 'Retirar o código que tira o foco (blur) quando o elemento o recebe.'],
  ['playwright:saltar-contenido', 'Corregir el destino del enlace para que lleve el foco al contenido principal.', 'Corrigir o destino da ligação para que leve o foco ao conteúdo principal.'],
  ['playwright:menu-raton playwright:solo-raton', 'Usar un botón (button) para abrir y cerrar, con aria-expanded, y comprobar que funciona con Tab, Intro y Espacio.', 'Usar um botão (button) para abrir e fechar, com aria-expanded, e confirmar que funciona com Tab, Enter e Espaço.'],
  ['playwright:menu-foco-detras', 'Al abrir el menú, llevar el foco dentro, mantenerlo ahí y cerrarlo con Esc devolviendo el foco al botón.', 'Ao abrir o menu, levar o foco para dentro, mantê-lo aí e fechá-lo com Esc, devolvendo o foco ao botão.'],
  ['playwright:escribir-cambia', 'No enviar mientras se escribe: esperar a que la persona pulse Buscar o Intro, y conservar el foco en el campo.', 'Não enviar enquanto se escreve: esperar que a pessoa carregue em Pesquisar ou Enter, e manter o foco no campo.'],
  ['playwright:campo-sin-etiqueta', 'Mostrar junto al campo una etiqueta (label) asociada, siempre visible.', 'Mostrar junto ao campo uma etiqueta (label) associada, sempre visível.'],
  ['playwright:saltar-bloques', 'Añadir un enlace para saltar al contenido, una región main y encabezados.', 'Acrescentar uma ligação para saltar para o conteúdo, uma região main e cabeçalhos.'],
  ['playwright:titulo-visual', 'Marcar los títulos con h1 a h6, según su nivel.', 'Marcar os títulos com h1 a h6, segundo o seu nível.'],
  ['playwright:foco-invisible', 'Quitar del recorrido del teclado lo que está oculto, o mostrarlo al recibir el foco.', 'Retirar do percurso do teclado o que está oculto, ou mostrá-lo quando recebe o foco.'],
  ['playwright:video-grabado', 'Añadir subtítulos sincronizados y audiodescripción.', 'Acrescentar legendas sincronizadas e audiodescrição.']
];
const CORRECAO = Object.fromEntries(CORRECOES.flatMap(([regras, es, pt]) => regras.split(' ').map((r) => [r, { es, pt }])));
function correcao(patron, idioma) {
  for (const r of patron.reglas) { const x = CORRECAO[r.regla.startsWith('playwright:') ? r.regla : r.regla.replace(/^\w+:/, '')]; if (x) return x[idioma]; }
  return null;
}

// Nome curto do problema, a partir da regra
function tituloDaRegra(patron, idioma) {
  for (const r of patron.reglas) { const k = r.regla.replace(/^\w+:/, ''), x = TITULOS[k] || (PW[k] && PW[k].nombre); if (x) return x[idioma]; }
  return POR_ID[patron.criterios[0]].impacto[idioma].replace(/\.$/, '');
}
const fichaDe = (g) => ficha(g.reglas.map((r) => r.regla), g.motivos || []);
// O mesmo nome no relatório, no Excel e na página de validação. O que falta confirmar é sempre uma pergunta, nunca uma afirmação
const A_CONFIRMAR = { es: 'A comprobar: ', pt: 'A confirmar: ' };
function titulo(patron, idioma) {
  const f = fichaDe(patron), i = idioma === 'es' ? 0 : 1, base = tituloDaRegra(patron, idioma);
  if (patron.estado === 'confirmado') return f.n ? f.n[i] : base;
  if (patron.estado === 'validar') return f.q ? f.q[i] : `${A_CONFIRMAR[idioma]}${base.charAt(0).toLowerCase()}${base.slice(1)}`;
  return base;
}

// O mesmo problema detetado por regras diferentes, ou separado por causa na consolidação, aparece uma só vez.
// Cada entrada guarda todos os identificadores G, porque as decisões do auditor se tomam por identificador.
// Se o NVDA também não leu o nome, já não é um provável falso alarme
// classe: confirmado · forte (a medição aponta para falha) · validar · alarme (a medição aponta para falso alarme)
const classeDe = (gs) => { if (gs[0].estado === 'confirmado') return 'confirmado'; const todos = (s) => gs.every((g) => (g.sugerencias || []).length === 1 && g.sugerencias[0] === s); return todos('probable-fallo') ? 'forte' : todos('probable-falso-positivo') && !gs.some((g) => g.nvdaEndereco) ? 'alarme' : 'validar'; };
// Uma lista mal construída é um só problema, mesmo que cada regra lhe chame outra coisa
const DE_LISTAS = /:(QW-ACT-R38|QW-WCAG-T32|list|listitem|aria-required-children)$/;
const temaDe = (g) => (g.reglas.every((r) => DE_LISTAS.test(r.regla)) ? 'lista' : g.grupo || '');
function entradas(patrones, idioma) {
  const m = new Map();
  for (const g of patrones) {
    if (g.estado !== 'confirmado' && g.estado !== 'validar') continue;
    const nome = titulo(g, idioma), k = [g.estado, g.criterios[0], nome].join('|');
    if (!m.has(k)) m.set(k, { estado: g.estado, nome, gs: [] }); m.get(k).gs.push(g);
  }
  // Regras de ferramentas diferentes para o mesmo problema (mesmo identificador ACT), nos mesmos elementos, são uma só ficha.
  // Dois problemas diferentes no mesmo elemento ficam em duas: cada um tem a sua correção
  const iguais = new Map(), l = [];
  for (const e of m.values()) {
    const els = [...new Set(e.gs.flatMap((g) => g.ocurrencias.flatMap((o) => (o.paginas || []).map((p) => `${p}|${o.xpath || ''}`))))].sort(), soPagina = els.every((x) => /\|(\/html\[1\])?$/.test(x));
    const k = [e.estado, e.gs[0].criterios[0], classeDe(e.gs), temaDe(e.gs[0]), els.join('¦')].join('|'), outra = soPagina ? null : iguais.get(k);
    if (outra) { if (!Object.keys(fichaDe(outra.gs[0])).length && Object.keys(fichaDe(e.gs[0])).length) { outra.nome = e.nome; outra.principal = e.gs[0]; } outra.gs.push(...e.gs); } else { iguais.set(k, e); l.push(e); }
  }
  return l.map((e) => ({ ...e, principal: e.principal || e.gs[0], classe: classeDe(e.gs), criterios: [...new Set(e.gs.flatMap((g) => g.criterios))], paginas: [...new Set(e.gs.flatMap((g) => g.paginas))].sort((a, b) => a - b), ocs: e.gs.flatMap((g) => g.ocurrencias.map((o) => ({ ...o, grupo: g.grupo, g: g.id }))), regras: new Set(e.gs.flatMap((g) => g.reglas.map((r) => r.regla))) }));
}

// Os mesmos números no relatório, no Excel, na tabela e na linha de comandos
const contarEntradas = (patrones) => { const l = entradas(patrones, 'pt').map((e) => e.classe), n = (c) => l.filter((x) => x === c).length; return { confirmado: n('confirmado'), validar: n('forte') + n('validar'), fortes: n('forte'), alarmes: n('alarme') }; };

module.exports = { titulo, tituloDaRegra, correcao, entradas, contarEntradas, fichaDe, TITULOS, CORRECAO };
