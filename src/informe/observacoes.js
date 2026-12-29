'use strict';
// O que a própria ferramenta mediu ou observou, em palavras, para a evidência de cada problema. As mensagens guardam-se em espanhol; aqui passam a português.
// Uma mensagem sem tradução não aparece na evidência em português: continua no detalhe técnico.
const PT = [
  [/^Ancho del documento (\d+) px en un viewport de (\d+) px; el elemento acaba en (\d+) px\.$/, 'O documento ocupa $1 px numa janela de $2 px; o elemento acaba aos $3 px.'],
  [/^Ancho del documento (\d+) px en un viewport de (\d+) px\.$/, 'O documento ocupa $1 px numa janela de $2 px.'],
  [/^A 320×256 quedan (\d+) px de (\d+) para el contenido; .*$/, 'A 320×256 ficam $1 px de $2 para o conteúdo; o resto está ocupado por elementos fixos.'],
  [/^A 390×844, los 5 puntos del elemento quedan tapados por (.+)\.$/, 'A 390×844, o elemento com foco fica todo tapado por $1.'],
  [/^Al recibir el foco con el teclado no cambia ningún píxel de la pantalla\.$/, 'Ao receber o foco com o teclado, não muda nenhum píxel do ecrã.'],
  [/^No cambia ningún píxel alrededor del elemento al recibir el foco\.$/, 'Não muda nenhum píxel à volta do elemento quando recebe o foco.'],
  [/^Recibe el foco con Tab estando fuera de la pantalla, y la página no lo trae a la vista\.$/, 'Recebe o foco com Tab estando fora do ecrã, e a página não o traz à vista.'],
  [/^Un clic muestra (\d+) textos nuevos \((.*)\), pero el control no recibe el foco: con el teclado no se puede abrir\.$/, 'Um clique mostra $1 textos novos ($2), mas o controlo não recebe o foco: com o teclado não se consegue abrir.'],
  [/^Con (.*) abierto, el foco pasa por detrás del panel en (\d+) de (\d+) pulsaciones de Tab y nunca entra en él\. Con Esc no se cierra\.$/, 'Com $1 aberto, o foco passa por trás do painel em $2 de $3 toques em Tab e nunca entra nele. Com Esc não se fecha.'],
  [/^Con (.*) abierto, el foco pasa por detrás del panel en (\d+) de (\d+) pulsaciones de Tab\. Con Esc no se cierra\.$/, 'Com $1 aberto, o foco passa por trás do painel em $2 de $3 toques em Tab. Com Esc não se fecha.'],
  [/^Al escribir una letra, la página inicia un envío automático\. .*$/, 'Ao escrever uma letra, a página inicia um envio automático. Foi bloqueado: verificar se, ao receber a resposta, o foco se perde ou o conteúdo muda sem aviso.'],
  [/^Al escribir una sola letra, sin pulsar Intro, la página intenta cambiar de dirección.*$/, 'Ao escrever uma só letra, sem carregar em Enter, a página tenta mudar de endereço.'],
  [/^Al escribir una sola letra, sin pulsar Intro, el campo pierde el foco.*$/, 'Ao escrever uma só letra, sem carregar em Enter, o campo perde o foco.'],
  [/^Al pulsar letras, números y símbolos sueltos, .*$/, 'Ao carregar em letras, números e símbolos soltos, sem nenhum campo ativo, a página muda.'],
  [/^La página no tiene enlace para saltar al contenido, .*$/, 'A página não tem ligação para saltar para o conteúdo, região principal (main) nem cabeçalhos.'],
  [/^La página no tiene ningún encabezado y este texto se ve como un título: (\d+) px, frente a (\d+) px del texto normal\.$/, 'A página não tem nenhum cabeçalho e este texto parece um título: $1 px, face a $2 px do texto normal.'],
  [/^No hay ninguna etiqueta visible junto al campo\. Solo se ve (.*) dentro del campo, .*$/, 'Não há nenhuma etiqueta visível junto ao campo. Só se vê $1 dentro do campo.'],
  [/^No hay ninguna etiqueta visible junto al campo\.$/, 'Não há nenhuma etiqueta visível junto ao campo.'],
  [/^Formas detectadas: (.*)\. No se aplica.*$/, (m, l) => `Formas detetadas: ${l.replace('navegación', 'navegação').replace('búsqueda', 'pesquisa').replace('mapa del sitio', 'mapa do site').replace('ninguna', 'nenhuma')}. Não se aplica a passos de um processo.`],
  [/^Escucha (.*) y no recibe el foco\.$/, 'Reage a $1 e não recebe o foco.'],
  [/^Tiene cursor de mano y no recibe el foco\.$/, 'Tem cursor de mão e não recebe o foco.']
];
// Até «max» observações diferentes, das regras próprias
function observacoes(ocs, idioma, max = 2) {
  const l = new Set();
  for (const o of ocs) for (const f of o.fuentes || []) {
    if (!/^playwright:/.test(f.regla || '') || !f.mensaje) continue;
    const m = String(f.mensaje).trim(); if (idioma === 'es') l.add(m); else { const x = PT.find(([re]) => re.test(m)); if (x) l.add(m.replace(x[0], x[1])); }
    if (l.size >= max) return [...l];
  }
  return [...l];
}
module.exports = { observacoes };
