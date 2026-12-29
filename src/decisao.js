'use strict';
// Decisão com a prova já recolhida: o que uma medição ou duas ferramentas demonstram não fica à espera de uma pessoa.
// Devolve { estado, motivo, … } ou null, se for a regra geral (consolidar.js) a decidir. Nada se apaga: tudo fica no registo.
const CONFIG = require('../config/decision.json');

const CONFIRMAN = new Set(CONFIG.confirman), CORROBORAN = new Set(CONFIG.corroboran), CUBIERTAS = new Set(CONFIG.cubiertas);
const RECORDATORIOS = new Map(CONFIG.recordatorios.map((x) => [x.regla, x]));
const FUNDO_TEXTO = 'qualweb:QW-WCAG-T31'; // só vê o próprio elemento, não a cor que herda: a medição desmente-a, mas nunca a confirma

const atributo = (h, n) => { const m = new RegExp(`^\\s*<[^>]*?\\s${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(h || ''); return m ? (m[1] ?? m[2]).trim() : null; };
// Alternativas que parecem um nome de ficheiro ou um texto de enchimento
function alternativaDudosa(html) {
  const alt = atributo(html, 'alt'); if (!alt) return false;
  const src = (atributo(html, 'src') || '').split(/[?#]/)[0].split('/').pop().replace(/\.\w+$/, ''), so = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return /\.(jpe?g|png|gif|svg|webp|bmp)$/i.test(alt) || /^(imagen?|imagem|foto(graf[ií]a)?|image|picture|photo|img|logo|banner|[ií]cone?|icono?|sin t[ií]tulo|untitled|dsc|img)[\s_-]*\d*$/i.test(alt)
    || /^\S*[_\d]\S*$/.test(alt) && /[a-z]/i.test(alt) && alt.length > 4 || /^logo\p{L}{3,}$/iu.test(alt) || (!!src && /[-_\d]/.test(src) && so(src) === so(alt) && !/\s/.test(alt));
}
const SALVO = {
  'alternativa-dudosa': (r) => alternativaDudosa(r.elemento.html),
  'tabla-compleja': (r) => /\s(rowspan|colspan)\s*=\s*["']?([2-9]|\d{2,})/i.test(r.elemento.html || '')
};
// Texto escondido de propósito para leitores de ecrã: ficar cortado é o que se pretende
const SO_LEITOR = /^\s*<[^>]*\sclass\s*=\s*["'](?:[^"']*\s)?(sr-only|visually-hidden|visuallyhidden|screen-reader-text|element-invisible)(?=[\s"'])/i;

// Regras em que o nome vem do conteúdo do elemento. Se o elemento tem texto próprio, não é um «sem nome»: estava escondido ou a mudar quando foi testado
const NOME_DO_CONTEUDO = new Set(['axe:link-name', 'axe:button-name', 'axe:aria-command-name', 'qualweb:QW-ACT-R11', 'qualweb:QW-ACT-R12']);
function textoProprio(html) {
  const dentro = /^\s*<[a-z][^>]*>([\s\S]*)$/i.exec(html || ''); if (!dentro) return false;
  if (/aria-hidden\s*=\s*["']?true|\shidden(?=[\s>=])|display\s*:\s*none/i.test(dentro[1])) return false; // o texto está escondido de propósito: pode mesmo faltar o nome
  return !!dentro[1].replace(/<(script|style|title|desc)\b[\s\S]*?(<\/\1>|$)/gi, ' ').replace(/<!--[\s\S]*?(-->|$)/g, ' ').replace(/<[^>]*(>|$)/g, ' ').replace(/&nbsp;|&#160;/g, ' ').trim();
}
// «conTexto»: visto na página pela própria ferramenta. As auditorias antigas não o têm: decide o HTML guardado
const temTexto = (r) => NOME_DO_CONTEUDO.has(r.regla) && r.veredicto === 'fallo' && (r.conTexto ?? textoProprio(r.elemento.html));
// «nomeVisivel»: o nome medido com o elemento à vista. Vazio prova a falta; preenchido aponta para um falso alarme; sem medição não se aponta para nenhum lado
const textoNaoLido = (r) => (r.nomeVisivel === '' ? { estado: 'confirmado', motivo: 'nombre-ausente-visible' } : { estado: 'validar', motivo: 'texto-no-leido', ...(r.nomeVisivel ? { sugerencia: 'probable-falso-positivo' } : {}) });
const SEM_NOME_A_VISTA = new Set(['playwright:enlace-sin-nombre-visible', 'playwright:boton-sin-nombre-visible']);

const TXT = {
  cumple: { es: 'La medición en píxeles sobre la página real alcanza el mínimo exigido.', pt: 'A medição em píxeis na página real atinge o mínimo exigido.' },
  cubierto: { es: 'El mismo elemento ya aparece en este criterio con una regla más directa.', pt: 'O mesmo elemento já aparece neste critério com uma regra mais direta.' },
  soLector: { es: 'Texto oculto a propósito para lectores de pantalla: no se ve a ningún tamaño.', pt: 'Texto escondido de propósito para leitores de ecrã: não se vê em nenhum tamanho.' }
};
const descartar = (motivo, justificacion) => ({ estado: 'descartado', motivo, justificacion });

/** «completas»: conjunto de «página|regla» das verificações próprias que correram até ao fim. «desacuerdo»: outra ferramenta aprova o mesmo elemento */
function decidir(r, { completas, desacuerdo, contraste }) {
  const rec = RECORDATORIOS.get(r.regla);
  if (rec && (!rec.veredicto || rec.veredicto === r.veredicto) && !(rec.salvoCodigos && rec.salvoCodigos.includes(r.codigoResultado)) && !(rec.salvo && SALVO[rec.salvo](r)) && (!rec.sustituta || completas.has(`${r.pagina}|${rec.sustituta}`))) return { estado: 'recordatorio', motivo: rec.motivo || (r.veredicto === 'fallo' ? 'tecnica-no-usada' : 'solo-recordatorio') };

  const m = r.medida;
  // Só decide a medição feita debaixo das letras; a das versões antigas via a caixa toda e continua a ser só uma sugestão
  if (contraste && m && !m.inconclusa && m.zona === 'texto') {
    // Só se descarta se até o pior píxel debaixo do texto atingir o mínimo
    if (m.minima >= m.minimo) return m.sobreImagen || r.veredicto === 'revisar' || r.regla === FUNDO_TEXTO ? descartar('medicion-cumple', TXT.cumple) : null;
    // Falha provada: também a mediana fica abaixo. Entre as duas, parte do fundo passa e outra não: decide uma pessoa
    if (r.regla !== FUNDO_TEXTO && m.mediana < m.minimo) return { estado: 'confirmado', motivo: 'medicion-prueba' };
    return null;
  }
  if (SEM_NOME_A_VISTA.has(r.regla) && r.veredicto === 'fallo') return { estado: 'confirmado', motivo: 'nombre-ausente-visible' };
  if (CONFIRMAN.has(r.regla) && temTexto(r)) return textoNaoLido(r);
  if (CONFIRMAN.has(r.regla) && r.veredicto === 'fallo') {
    // Uma etiqueta oculta ainda pode dar nome ao campo, conforme o browser: não há prova
    if (/that is hidden/i.test(r.mensaje || '')) return null;
    return desacuerdo ? null : { estado: 'confirmado', motivo: 'nombre-ausente' };
  }
  // A página desloca-se, mas não se encontrou texto, imagem nem controlo cortado: sem perda provada, decide uma pessoa
  if (r.regla === 'playwright:reflow-320' && (r.sinPerdida || (r.veredicto === 'fallo' && /^\/html\[1\](\/body\[1\])?$/.test(r.elemento.xpath || '')))) return { estado: 'validar', motivo: 'sin-perdida-probada' };
  // Auditorias antigas: a página era mais larga do que o ecrã, mas não se mediu se alguma coisa se perdia
  if (r.regla === 'playwright:reflow-320' && r.veredicto === 'fallo' && !r.perdida) return { estado: 'validar', motivo: 'perdida-sin-comprobar' };
  // Encontraram-se as mesmas ligações, ou outro controlo abriu o mesmo com o teclado: falta ver se serve, e o indício deixa de ser forte
  if (r.regla === 'playwright:menu-raton' && r.veredicto === 'revisar' && /^(enlaces|control)$/.test(r.acceso || '')) return { estado: 'validar', motivo: 'otro-acceso-visto' };
  // Auditorias antigas: havia um controlo por perto ou ligações iguais, mas não ficou registado qual, nem se experimentou
  if (r.regla === 'playwright:menu-raton' && r.veredicto === 'revisar' && !r.acceso && /Comprobar si otro control/.test(r.mensaje || '')) return { estado: 'validar', motivo: 'otro-acceso-posible' };
  // Auditorias antigas: só se compararam os endereços, e as mesmas ligações podiam estar noutro sítio com outro endereço
  if (r.regla === 'playwright:menu-raton' && r.veredicto === 'fallo' && !r.nomesComparados) return { estado: 'validar', motivo: 'otro-acceso-posible', sugerencia: 'probable-fallo' };
  if (r.regla === 'playwright:foco-sin-indicador' && r.veredicto === 'fallo') return { estado: 'confirmado', motivo: 'prueba-directa' };
  if (r.regla === 'playwright:reflow-320' && r.veredicto === 'revisar' && r.escondido !== false && SO_LEITOR.test(r.elemento.html || '')) return descartar('solo-lector', TXT.soLector);
  return null;
}

// Segunda passagem: o que outro resultado já trata no mesmo elemento e critério
function rematar(registro) {
  const conf = new Map(), directos = new Set(), chave = (r) => `${r.pagina}|${r.elemento.xpath}`;
  for (const r of registro) {
    if (!r.elemento.xpath || CUBIERTAS.has(r.regla)) continue;
    if (r.decision.estado === 'confirmado') r.criterios.forEach((c) => { conf.set(`${chave(r)}|${c}`, true); directos.add(`${chave(r)}|${c}`); });
    else if (r.decision.estado === 'validar') r.criterios.forEach((c) => directos.add(`${chave(r)}|${c}`));
  }
  for (const r of registro) {
    if (r.decision.estado !== 'validar' || !r.elemento.xpath) continue;
    const tem = (m) => r.criterios.some((c) => m.has(`${chave(r)}|${c}`));
    if (CORROBORAN.has(r.regla) && r.veredicto === 'fallo' && !r.desacuerdo && tem(conf)) r.decision = { estado: 'confirmado', motivo: 'nombre-ausente' };
    else if (temTexto(r)) r.decision = textoNaoLido(r);
    else if (CUBIERTAS.has(r.regla) && tem(directos)) r.decision = descartar('ya-tratado', TXT.cubierto);
  }
}

module.exports = { decidir, rematar, alternativaDudosa, textoProprio, NOME_DO_CONTEUDO };
