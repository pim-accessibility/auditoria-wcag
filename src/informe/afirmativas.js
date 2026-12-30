'use strict';
// Redação afirmativa dos problemas que a ferramenta só apresenta como pergunta. Usa-se no relatório final, depois de o auditor decidir «É erro»:
// o cliente nunca recebe uma pergunta nem uma dúvida. [regra, título es, título pt, o que acontece es, o que acontece pt]
const A = [
  ['QW-WCAG-T31', 'Texto con color propio y poco contraste', 'Texto com cor própria e pouco contraste', 'El texto no se distingue bien del fondo.', 'O texto não se distingue bem do fundo.'],
  ['color-contrast', null, null, 'El color del texto se parece demasiado al del fondo.', 'A cor do texto é demasiado parecida com a do fundo.'],
  ['barras-fijas-320x256', 'Con mucho zoom, las barras fijas tapan el contenido', 'Com muito zoom, as barras fixas tapam o conteúdo', 'Al ampliar la página, las barras fijas ocupan casi toda la pantalla y dejan poco espacio para leer.', 'Ao ampliar a página, as barras fixas ocupam quase todo o ecrã e deixam pouco espaço para ler.'],
  ['titulo-visual', 'Títulos que no están marcados como títulos', 'Títulos que não estão marcados como títulos', 'El texto funciona como título, pero el código no lo dice. El lector de pantalla no lo encuentra al saltar de título en título.', 'O texto funciona como título, mas o código não o diz. O leitor de ecrã não o encontra ao saltar de título em título.'],
  ['QW-WCAG-T32', 'Listas mal marcadas en el código', 'Listas mal marcadas no código', 'El lector de pantalla no anuncia bien la lista ni cuántos elementos tiene.', 'O leitor de ecrã não anuncia bem a lista nem quantos itens tem.'],
  ['QW-WCAG-T8', 'El texto alternativo no describe la imagen', 'O texto alternativo não descreve a imagem', 'Quien no ve la imagen recibe un texto que no dice lo que la imagen comunica.', 'Quem não vê a imagem recebe um texto que não diz o que a imagem comunica.'],
  ['image-alt', 'Imagen sin texto alternativo', 'Imagem sem texto alternativo', null, null],
  ['solo-raton', null, null, 'El control responde al ratón, pero no se puede usar con el teclado.', 'O controlo responde ao rato, mas não se consegue usar com o teclado.'],
  ['otro-acceso-visto', 'El otro acceso al contenido del menú no sirve a quien no usa ratón', 'O outro acesso ao conteúdo do menu não serve a quem não usa rato', 'El ratón muestra contenido que el teclado no abre, y la otra forma de llegar a él no da todo o no es fácil de encontrar.', 'O rato mostra conteúdo que o teclado não abre, e a outra forma de lá chegar não dá tudo ou não é fácil de encontrar.'],
  ['menu-raton', null, null, 'El ratón abre un panel con más contenido, pero no se llega a ese contenido con el teclado.', 'O rato abre um painel com mais conteúdo, mas não se chega a esse conteúdo com o teclado.'],
  ['menu-foco-detras', 'Con el menú abierto, el teclado sigue por detrás de él', 'Com o menu aberto, o teclado continua por trás dele', 'Con el panel abierto, Tab recorre la página de detrás, donde no se ve qué elemento está activo.', 'Com o painel aberto, Tab percorre a página de trás, onde não se vê que elemento está ativo.'],
  ['saltar-bloques', 'No se puede saltar el menú que se repite en todas las páginas', 'Não se consegue saltar o menu que se repete em todas as páginas', 'Quien usa teclado o lector de pantalla tiene que recorrer el menú entero en cada página.', 'Quem usa teclado ou leitor de ecrã tem de percorrer o menu inteiro em cada página.'],
  ['texto-no-leido', 'El lector de pantalla no lee el texto de este elemento', 'O leitor de ecrã não lê o texto deste elemento', 'El elemento tiene texto en el código, pero el lector de pantalla no lo dice.', 'O elemento tem texto no código, mas o leitor de ecrã não o diz.'],
  ['varias-formas', 'Solo hay una forma de encontrar la página', 'Só há uma forma de encontrar a página', 'No hay una segunda forma de llegar a la página, como un buscador o un mapa del sitio.', 'Não há uma segunda forma de chegar à página, como uma pesquisa ou um mapa do site.'],
  ['foco-tapado', 'Otro contenido tapa el elemento activo al usar el teclado', 'Outro conteúdo tapa o elemento ativo ao usar o teclado', 'Al avanzar con el teclado, el elemento activo queda escondido detrás de otro contenido.', 'Ao avançar com o teclado, o elemento ativo fica escondido por trás de outro conteúdo.'],
  ['target-size', 'Enlaces o botones demasiado pequeños para tocarlos bien', 'Ligações ou botões demasiado pequenos para tocar bem', 'El área para tocar es menor que el mínimo y está demasiado cerca de otras.', 'A área para tocar é menor do que o mínimo e está demasiado perto de outras.'],
  ['campo-sin-etiqueta', 'Campo sin una etiqueta visible que diga qué se pide', 'Campo sem uma etiqueta visível que diga o que se pede', 'No se ve qué hay que elegir o escribir en el campo.', 'Não se percebe o que é preciso escolher ou escrever no campo.'],
  ['duplicate-id-aria', null, null, 'Dos elementos comparten el mismo código interno (id) y el lector de pantalla puede anunciar el equivocado.', 'Dois elementos têm o mesmo código interno (id) e o leitor de ecrã pode anunciar o errado.'],
  ['zoom-200', 'Con el texto al 200 %, hay contenido cortado', 'Com o texto a 200 %, há conteúdo cortado', 'Al ampliar el texto, una parte queda cortada o tapada.', 'Ao ampliar o texto, uma parte fica cortada ou tapada.'],
  ['espaciado-texto', 'Con más espacio entre letras y líneas, hay texto cortado', 'Com mais espaço entre letras e linhas, há texto cortado', 'Al aumentar el espaciado, una parte del texto queda cortada o tapada.', 'Ao aumentar o espaçamento, uma parte do texto fica cortada ou tapada.'],
  ['hover-foco', 'Lo que aparece al pasar el ratón no se puede cerrar o leer con calma', 'O que aparece ao passar o rato não se consegue fechar ou ler com calma', 'El contenido que aparece no se puede cerrar con Esc, o desaparece al acercar el ratón.', 'O conteúdo que aparece não se fecha com Esc, ou desaparece ao aproximar o rato.'],
  ['orden-foco', 'El teclado recorre la página en un orden que no tiene lógica', 'O teclado percorre a página por uma ordem sem lógica', 'El orden del teclado no sigue el orden en que se lee la página.', 'A ordem do teclado não segue a ordem por que se lê a página.'],
  ['foco-retirado', 'El elemento pierde el foco en cuanto lo recibe', 'O elemento perde o foco logo que o recebe', 'Quien usa teclado no consigue quedarse en el elemento ni usarlo.', 'Quem usa teclado não consegue ficar no elemento nem usá-lo.'],
  ['trampa-teclado', 'El teclado se queda atrapado', 'O teclado fica preso', 'Con el teclado se entra en esta parte de la página, pero no se sale de ella.', 'Com o teclado entra-se nesta parte da página, mas não se sai dela.'],
  ['escribir-cambia', 'Al escribir en el campo ocurre algo inesperado', 'Ao escrever no campo acontece algo inesperado', 'Al escribir, la página cambia, se envía o quita el foco del campo sin avisar antes.', 'Ao escrever, a página muda, envia ou tira o foco do campo sem avisar antes.'],
  ['avoid-inline-spacing QW-ACT-R67 QW-ACT-R68 QW-ACT-R69', 'La página no deja ajustar el espacio entre letras y líneas', 'A página não deixa ajustar o espaço entre letras e linhas', 'El espaciado está fijado en el código, y quien necesita más espacio para leer no lo puede aumentar.', 'O espaçamento está fixado no código, e quem precisa de mais espaço para ler não o consegue aumentar.'],
  // Regras sem ficha própria, cujo nome é uma instrução para quem audita
  ['QW-WCAG-T9', 'Los encabezados no organizan bien la página', 'Os cabeçalhos não organizam bem a página', null, null],
  ['QW-WCAG-T12 QW-WCAG-T18', 'Tabla mal marcada en el código', 'Tabela mal marcada no código', null, null],
  ['QW-WCAG-T17', 'La etiqueta del campo no está bien colocada', 'A etiqueta do campo não está bem colocada', null, null],
  ['QW-WCAG-T23 QW-BP17', 'El enlace para saltar bloques repetidos falta o no funciona', 'A ligação para saltar blocos repetidos falta ou não funciona', null, null],
  ['QW-WCAG-T19', 'El formulario no tiene un botón de envío que funcione para todas las personas', 'O formulário não tem um botão de envio que funcione para todas as pessoas', null, null],
  ['QW-ACT-R41', 'Los mensajes de error del formulario no ayudan a corregir', 'As mensagens de erro do formulário não ajudam a corrigir', null, null],
  ['QW-WCAG-T16', 'El código HTML tiene errores que afectan al uso', 'O código HTML tem erros que afetam a utilização', null, null],
  ['solo-audio-video', 'Audio o vídeo sin una alternativa', 'Áudio ou vídeo sem uma alternativa', null, null],
  ['directo', 'Emisión en directo sin subtítulos', 'Emissão em direto sem legendas', null, null],
  ['audio-automatico', 'Audio que empieza solo y no se puede parar', 'Áudio que começa sozinho e não se consegue parar', null, null],
  ['referencia-sensorial', 'Instrucciones que dependen de la posición, la forma o el color', 'Instruções que dependem da posição, da forma ou da cor', null, null],
  ['orden-visual', 'El orden de lectura no coincide con el orden a la vista', 'A ordem de leitura não coincide com a ordem à vista', null, null],
  ['imagen-texto', 'Texto dentro de una imagen', 'Texto dentro de uma imagem', null, null],
  ['destellos', 'Contenido que destella más de tres veces por segundo', 'Conteúdo que pisca mais de três vezes por segundo', null, null],
  ['gesto', 'Acción que exige un gesto complejo', 'Ação que exige um gesto complexo', null, null],
  ['arrastre-candidato', 'Acción que solo funciona arrastrando', 'Ação que só funciona a arrastar', null, null],
  ['accion-al-pulsar', 'El control actúa al pulsar, sin poder cancelar', 'O controlo atua ao premir, sem se poder cancelar', null, null],
  ['movimiento-dispositivo', 'Función que depende de mover el dispositivo', 'Função que depende de mover o dispositivo', null, null],
  ['encabezado-generico', 'Encabezados o etiquetas que no describen el contenido', 'Cabeçalhos ou etiquetas que não descrevem o conteúdo', null, null],
  ['atajo-global', 'Atajos de una sola tecla que no se pueden desactivar', 'Atalhos de uma só tecla que não se podem desativar', null, null],
  ['captcha', 'CAPTCHA sin otra forma de acceso', 'CAPTCHA sem outra forma de acesso', null, null],
  ['autenticacion-sin-autocompletar', 'El campo de acceso no admite el rellenado automático', 'O campo de acesso não aceita o preenchimento automático', null, null],
  ['pegar-bloqueado', 'No se puede pegar la contraseña o el código', 'Não se consegue colar a palavra-passe ou o código', null, null],
  ['formulario', 'El formulario no ayuda a evitar o corregir errores', 'O formulário não ajuda a evitar ou corrigir erros', null, null],
  ['mensajes-estado', 'El lector de pantalla no anuncia los mensajes de estado', 'O leitor de ecrã não anuncia as mensagens de estado', null, null],
  ['contraste-control', 'El borde del campo no se distingue bien', 'A borda do campo não se distingue bem', 'El límite del campo se parece demasiado al fondo y cuesta encontrarlo.', 'O limite do campo é demasiado parecido com o fundo e custa encontrá-lo.'],
  ['movimiento', 'No se puede parar lo que se mueve', 'Não se consegue parar o que se mexe', 'Hay contenido que se mueve solo y no hay forma de pararlo.', 'Há conteúdo que se mexe sozinho e não há forma de o parar.'],
  ['video-grabado', 'Vídeo sin subtítulos o sin audiodescripción', 'Vídeo sem legendas ou sem audiodescrição', 'Quien no oye o no ve el vídeo pierde parte de la información.', 'Quem não ouve ou não vê o vídeo perde parte da informação.'],
  ['navegacion-coherente', 'El menú cambia de orden entre páginas', 'O menu muda de ordem entre páginas', 'Los mismos enlaces aparecen en otro orden según la página.', 'As mesmas ligações aparecem por outra ordem conforme a página.'],
  ['identificacion-coherente', 'Lo mismo tiene nombres diferentes según la página', 'A mesma coisa tem nomes diferentes conforme a página', 'Elementos con la misma función tienen nombres diferentes.', 'Elementos com a mesma função têm nomes diferentes.'],
  ['ayuda-coherente', 'La ayuda cambia de sitio entre páginas', 'A ajuda muda de sítio entre páginas', 'La forma de pedir ayuda no está en el mismo lugar en todas las páginas.', 'A forma de pedir ajuda não está no mesmo sítio em todas as páginas.']
];
const { FICHAS } = require('./fichas');
const DE = new Map(A.flatMap((x) => x[0].split(' ').map((k) => [k, x])));
// Título e frase para o relatório final, ou null em cada um se não houver redação própria
// A regra que disparou manda sobre a ficha, que pode juntar regras que veem coisas diferentes
function afirmativa(ficha, idioma, patron) {
  const par = FICHAS.find(([, f]) => f === ficha), i = idioma === 'es' ? 0 : 1, regras = [...(patron ? patron.reglas.map((r) => r.regla.replace(/^\w+:/, '')) : []), ...(par ? String(par[0]).split(' ') : [])], x = regras.map((k) => DE.get(k)).find(Boolean);
  return { titulo: x ? x[1 + i] : null, texto: x ? x[3 + i] : null };
}
// Instruções para quem audita, que deixam de fazer sentido depois de decidir. As ressalvas («não se conseguiu medir», «a regra não decidiu») ficam no texto do cliente
const DUVIDA = /falta (ver|verificar|comprobar|repeti)|(é preciso|há que|hay que) (ver|comprobar|verificar|decidir)|sem indicação|sin indicación|(medição|medición) (aponta|apunta)|(pede|pide) que/i;
// O que a ferramenta viu contraria a decisão «É erro», ou não chega para a afirmar: o auditor tem de explicar na nota ou corrigir a evidência
const CONTRA = /falso alarme|falsa alarma|não se encontrou texto, imagem nem controlo cortado|no se encontró texto, imagen ni control cortado|ou está vazia|o está vacía/i;
const semDuvida = (texto) => String(texto).split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚ«¿])/).filter((f) => !DUVIDA.test(f)).join(' ').trim();
module.exports = { afirmativa, semDuvida, CONTRA, AFIRMATIVAS: A };
