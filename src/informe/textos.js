'use strict';
// Motivos pelos quais não se conseguiu medir o contraste
const SEM_MEDIDA = {"background-clip: text":{"es":"texto recortado sobre el fondo","pt":"texto recortado sobre o fundo"},"color no interpretable":{"es":"color que no se pudo leer","pt":"cor que não se conseguiu ler"},"control desactivado":{"es":"control desactivado","pt":"controlo desativado"},"filter":{"es":"efecto visual sobre el texto","pt":"efeito visual sobre o texto"},"grupo con opacidad y fondo propio":{"es":"bloque semitransparente con fondo propio","pt":"bloco semitransparente com fundo próprio"},"mask":{"es":"texto con máscara","pt":"texto com máscara"},"mix-blend-mode":{"es":"colores mezclados con el fondo","pt":"cores misturadas com o fundo"},"posible logotipo":{"es":"posible logotipo","pt":"possível logótipo"},"sombra o contorno de texto":{"es":"sombra o contorno en el texto","pt":"sombra ou contorno no texto"},"texto SVG":{"es":"texto dentro de un dibujo","pt":"texto dentro de um desenho"},"texto tapado por otro elemento":{"es":"texto tapado por otro elemento","pt":"texto tapado por outro elemento"},"texto transparente":{"es":"texto transparente","pt":"texto transparente"}}, porque = (m, i) => (SEM_MEDIDA[m] ? SEM_MEDIDA[m][i] : m);
// Textos del informe en español (por defecto) y portugués.
const RELATORIO = require('./textos-relatorio');
module.exports = {
  es: {
    titulo: 'Informe de auditoría de accesibilidad WCAG 2.2 A/AA',
    aviso: 'Este informe lo genera una herramienta automática. No declara la conformidad de ningún criterio: la validación final es responsabilidad del auditor.',
    resumen: 'Resumen', paginas: 'Páginas analizadas', fecha: 'Fecha', proyecto: 'Proyecto', idioma: 'es',
    estadosProblema: { confirmado: 'Confirmado por la herramienta', validar: 'Por confirmar', descartado: 'Descartado', recordatorio: 'Recordatorio' },
    estadosCriterio: {
      'con-errores': 'Con problemas confirmados', 'por-validar': 'Con situaciones por confirmar', 'revision-pendiente': 'Sin situaciones detectadas: falta la revisión manual',
      'sin-errores-auto': 'Pruebas automáticas sin errores', 'sin-contenido': 'La herramienta no encontró qué probar: confirmar', 'no-testado': 'No testado'
    },
    cobertura: { A: 'Automática', S: 'Semiautomática', M: 'Manual' },
    severidad: { alta: 'Alta', media: 'Media', baja: 'Baja' },
    motivos: {
      'comprobado-aparte': 'La herramienta lo comprueba en la página con una prueba propia, más directa, que es la que decide.',
      'tecnica-no-usada': 'La página no usa una técnica opcional, y eso por sí solo no incumple el criterio: no es un problema. El criterio queda en revisión manual.',
      'solo-recordatorio': 'La herramienta solo pide una comprobación manual y no indica ningún defecto: no es un problema. El criterio queda en revisión manual.',
      'medicion-prueba': 'La medición en píxeles prueba el fallo: la mediana del contraste, debajo de las letras, queda por debajo del mínimo.',
      'medicion-cumple': 'La medición en píxeles alcanza el mínimo.',
      'nombre-ausente-visible': 'Con el elemento a la vista, el navegador no le da ningún nombre.', 'nombre-ausente': 'El nombre accesible no existe: comprobado por axe-core, sin otra herramienta que lo contradiga.',
      'texto-no-leido': 'El elemento tiene texto propio, pero estaba oculto o cambiando cuando se probó: no se puede dar por «sin nombre».', 'otro-acceso-visto': 'Los mismos enlaces están en otra parte, u otro control abre lo mismo con el teclado: falta ver si sirven.', 'otro-acceso-posible': 'Puede haber otro acceso con el teclado, pero la herramienta no lo comprobó.', 'perdida-sin-comprobar': 'La página es más ancha que la pantalla, pero esta auditoría no midió si se pierde contenido.', 'sin-perdida-probada': 'La página se desplaza en horizontal, pero no se encontró contenido ni función que se pierda.',
      'ya-tratado': 'Ya tratado por otra regla en el mismo elemento.',
      'solo-lector': 'Texto solo para lectores de pantalla.', 'prueba-directa': 'Comprobado en la página por la propia herramienta.',
      'regla-automatica': 'Detectado por una regla automática.',
      'regla-sensible': 'Regla configurada como sensible: siempre requiere validación manual.',
      'herramienta-no-decide': 'La herramienta no puede decidir (aviso o resultado incompleto).',
      'desacuerdo': 'Las herramientas no coinciden: una lo detecta y la otra da el elemento por correcto.',
      'medicion-contradice': 'La medición en píxeles contradice el resultado de la regla.',
      'medicion-inconclusa': 'La regla lo da como error, pero la medición en píxeles no es concluyente: hay que comprobar el contraste a mano.',
      'descarte-configurado': 'Descartado por una regla de descarte configurada.',
      'sin-criterio': 'La regla no está asociada a ningún criterio WCAG 2.2 A/AA.',
      'criterio-obsoleto': 'La regla solo está asociada al criterio 4.1.1, obsoleto en WCAG 2.2.',
      'solo-aaa': 'La regla solo está asociada a criterios AAA, fuera del alcance A/AA.',
      'tecnica-suficiente': 'Técnica WCAG suficiente no aplicada: no usarla no demuestra un incumplimiento; puede cumplirse de otra forma.',
      'regla-buena-practica': 'Buena práctica del QualWeb asociada al criterio: es un indicio, no un incumplimiento.'
    },
    veredictos: { fallo: 'fallo', revisar: 'revisar' }, viaRegra: 'regla',
    sugerencias: { 'probable-falso-positivo': 'Probable falsa alarma.', 'probable-fallo': 'Indicio fuerte, por confirmar.' },
    estadoTrabajo: 'Estado de trabajo',
    col: { id: 'ID', criterio: 'Criterio WCAG', nivel: 'Nivel', pagina: 'Página', componente: 'Componente', problema: 'Problema', evidencia: 'Evidencia', impacto: 'Impacto', recomendacion: 'Recomendación', severidad: 'Severidad', estado: 'Estado', herramienta: 'Herramienta', regla: 'Regla', version: 'Versión', decision: 'Decisión', justificacion: 'Justificación', ocurrencias: 'Ocurrencias', cobertura: 'Cobertura', reglas: 'Reglas ejecutadas', confirmados: 'Registros confirmados (por página)', aValidar: 'Registros por confirmar (por página)', descartados: 'Descartados', validacion: 'Validación del auditor', mensaje: 'Mensaje de la herramienta (original)', medida: 'Medición', fuentes: 'Fuentes', resultado: 'Resultado', sugerencia: 'Sugerencia' },
    secciones: { criterios: 'Estado de los 55 criterios', confirmados: 'Problemas confirmados', validar: 'Situaciones por confirmar', descartados: 'Resultados descartados', bp: 'Buenas prácticas y reglas fuera de alcance (sin criterio A/AA)', metodo: 'Herramientas y método', paginasLista: 'Páginas analizadas', indice: 'Contenido' },
    // Motores que faltaron y avisos: siempre visibles, para que un fallo no parezca un resultado limpio
    incompleta: { t: 'Auditoría incompleta', x: 'Parte de los análisis no se hizo o no terminó. Que no aparezcan errores en estas páginas no es un resultado limpio.', qw: 'Sin resultados del QualWeb', nav: 'Sin resultados de axe/Playwright', av: 'Aviso', lim: 'Límite', n: (n) => `${n} ${n === 1 ? 'aviso' : 'avisos'} de análisis`, np: 'Páginas no analizadas', faltan: (q, n, p, u) => `Resultado incompleto: ${[u && `no se analizó ${u}`, q && `faltó el QualWeb en ${q}`, n && `faltó axe/Playwright en ${n}`, p && `análisis parcial en ${p}`].filter(Boolean).join('; ')}.`, col: 'Motores que faltaron' },
    estadosTrabajo: { 'Por corregir': 'Por corregir', 'Validar': 'Validar' }, listaTrabajo: ['Por corregir', 'Corregido', 'Validar', 'Descartado por el auditor'],
    medidaTexto: (m) => m.inconclusa ? `Medición en píxeles no concluyente${typeof m.motivo === 'string' ? ` (${porque(m.motivo, 'es')})` : ''}: no confirma ni descarta el error.` : `Contraste medido en píxeles (percentil 90 del fondo): ${String(m.p90).replace('.', ',')}:1; mediana ${String(m.mediana).replace('.', ',')}:1; mínimo ${String(m.minimo).replace('.', ',')}:1${m.sobreImagen ? '; hay imagen o degradado debajo del texto' : ''}.`,
    sinElementos: 'Resultado de página (sin elemento concreto).',
    colCaptura: 'Captura',
    extra: {"tec": "Teclado", "tecx": "Orden de las paradas al pulsar Tab, desde el principio de la página. Sirve para revisar 2.1.1, 2.4.3 y 2.4.7. No se pulsa Intro ni Espacio, así que diálogos y menús desplegables necesitan prueba manual.", "papel": "Tipo", "nom": "Nombre", "avi": "Aviso", "ordem": "Orden dudoso", "invisivel": "No se ve", "retirado": "Pierde el foco", "semnome": "Sin nombre", "nada": "Ningún elemento recibió el foco.", "cambio": "El recorrido se detuvo: la página cambió o abrió una ventana al recibir el foco.", "esc": "Ampliación del texto (font scaling)", "escx": "La misma página a 1280×800, con zoom al 200 %, ampliando solo el texto al 200 % y con el espaciado de 1.4.12. Los elementos afectados están en «Resultados a validar», en 1.4.4 y 1.4.12. Las capturas muestran solo la parte superior de la página.", "vis": "Vista", "cort": "Textos recortados nuevos", "desb": "Desbordamiento horizontal nuevo", "vistas": {"base": "Referencia (100 %)", "zoom-200": "Zoom del navegador al 200 %", "texto-200": "Solo texto al 200 %", "espaciado": "Espaciado del texto (1.4.12)"}, "alt": "Captura", "nv": "NVDA", "nvx": "Lectura real con NVDA en Windows y Chromium, controlado con Guidepup. Los anuncios aparecen en inglés, el idioma de esta instalación de NVDA. Los indicios no cambian el estado de ningún criterio.", "nvn": "No se usó un lector de pantalla real (NVDA o VoiceOver) en esta auditoría.", "nve": "NVDA no pudo leer", "nvl": "Lectura continua", "nvt": "Recorrido con Tab", "nvh": "Encabezados (tecla H)", "voh": "Encabezados", "guia": "Guía de validación manual de los 55 criterios", "guiax": "Ninguna herramienta puede validar por sí sola todos los criterios. Esta tabla indica qué comprobar en cada uno; el resultado se anota en la hoja «Criterios» del Excel.", "como": "Cómo comprobarlo"},
    leitor: {"l": "Lector de pantalla virtual", "np": "Páginas no analizadas", "npx": "Estas páginas no forman parte de los resultados.", "mot": "Motivo", "av": "Aviso", "ex": "Orden de lectura y anuncios obtenidos con un simulador (Guidepup Virtual Screen Reader). Los indicios no cambian el estado de ningún criterio y no sustituyen la prueba con NVDA o VoiceOver. Los nombres de los roles aparecen en inglés.", "ind": "Indicios a comprobar con un lector real", "sn": "Anuncia el tipo de elemento sin nombre", "ng": "Texto de enlace genérico", "ed": "Leyó parte de la dirección: sin nombre", "an": "Anuncio", "tp": "Indicio", "tr": "Transcripción completa", "tit": "Encabezados anunciados", "zo": "Regiones anunciadas", "cor": "La lectura se cortó por el límite de tiempo o de anuncios.", "no": "Sin indicios.", "red": "Redirigida a", "sq": "QualWeb no devolvió resultados en esta página", "met": "Lector de pantalla virtual: recorrido completo de la página con Guidepup Virtual Screen Reader, solo como indicio.", "nl": "No se ejecutó el lector de pantalla virtual."},
    relatorio: RELATORIO.es,
    ninguno: 'Ninguno.', varias: 'Varias páginas',
    excel: { limpos: 'Criterios sin problemas', naoTestados: 'Criterios no testados', resumen: 'Resumen', criterios: 'Estado de los 55 criterios', problemas: 'Problemas por página', ocurrencias: 'Ocurrencias', descartados: 'Descartados', bp: 'Buenas prácticas', registro: 'Registro completo', ejecucion: 'Reglas ejecutadas', versiones: 'Versiones' }
  },
  pt: {
    titulo: 'Relatório de auditoria de acessibilidade WCAG 2.2 A/AA',
    aviso: 'Este relatório é gerado por uma ferramenta automática. Não declara a conformidade de nenhum critério: a validação final é da responsabilidade do auditor.',
    resumen: 'Resumo', paginas: 'Páginas analisadas', fecha: 'Data', proyecto: 'Projeto', idioma: 'pt-PT',
    estadosProblema: { confirmado: 'Confirmado pela ferramenta', validar: 'Por confirmar', descartado: 'Descartado', recordatorio: 'Lembrete' },
    estadosCriterio: {
      'con-errores': 'Com problemas confirmados', 'por-validar': 'Com situações por confirmar', 'revision-pendiente': 'Sem situações detetadas: falta a revisão manual',
      'sin-errores-auto': 'Testes automáticos sem erros', 'sin-contenido': 'A ferramenta não encontrou o que testar: confirmar', 'no-testado': 'Não testado'
    },
    cobertura: { A: 'Automática', S: 'Semiautomática', M: 'Manual' },
    severidad: { alta: 'Alta', media: 'Média', baja: 'Baixa' },
    motivos: {
      'comprobado-aparte': 'A ferramenta verifica isto na página com um teste próprio, mais direto, e é esse que decide.',
      'tecnica-no-usada': 'A página não usa uma técnica opcional, e isso só por si não é uma falha do critério: não é um problema. O critério fica em revisão manual.',
      'solo-recordatorio': 'A ferramenta só pede uma verificação manual e não indica nenhum defeito: não é um problema. O critério fica em revisão manual.',
      'medicion-prueba': 'A medição em píxeis prova a falha: a mediana do contraste, debaixo das letras, fica abaixo do mínimo.',
      'medicion-cumple': 'A medição em píxeis atinge o mínimo.',
      'nombre-ausente-visible': 'Com o elemento à vista, o navegador não lhe dá nenhum nome.', 'nombre-ausente': 'O nome acessível não existe: verificado pelo axe-core, sem outra ferramenta que o contradiga.',
      'texto-no-leido': 'O elemento tem texto próprio, mas estava escondido ou a mudar quando foi testado: não se pode dar como «sem nome».', 'otro-acceso-visto': 'As mesmas ligações estão noutra parte, ou outro controlo abre o mesmo com o teclado: falta ver se servem.', 'otro-acceso-posible': 'Pode haver outro acesso com o teclado, mas a ferramenta não o comprovou.', 'perdida-sin-comprobar': 'A página é mais larga do que o ecrã, mas esta auditoria não mediu se se perde conteúdo.', 'sin-perdida-probada': 'A página desloca-se na horizontal, mas não se encontrou conteúdo nem função que se perca.',
      'ya-tratado': 'Já tratado por outra regra no mesmo elemento.',
      'solo-lector': 'Texto só para leitores de ecrã.', 'prueba-directa': 'Comprovado na página pela própria ferramenta.',
      'regla-automatica': 'Detetado por uma regra automática.',
      'regla-sensible': 'Regra configurada como sensível: exige sempre validação manual.',
      'herramienta-no-decide': 'A ferramenta não consegue decidir (aviso ou resultado incompleto).',
      'desacuerdo': 'As ferramentas não coincidem: uma deteta e a outra dá o elemento como correto.',
      'medicion-contradice': 'A medição em píxeis contradiz o resultado da regra.',
      'medicion-inconclusa': 'A regra dá-o como erro, mas a medição em píxeis é inconclusiva: é preciso verificar o contraste à mão.',
      'descarte-configurado': 'Descartado por uma regra de descarte configurada.',
      'sin-criterio': 'A regra não está associada a nenhum critério WCAG 2.2 A/AA.',
      'criterio-obsoleto': 'A regra só está associada ao critério 4.1.1, obsoleto na WCAG 2.2.',
      'solo-aaa': 'A regra só está associada a critérios AAA, fora do âmbito A/AA.',
      'tecnica-suficiente': 'Técnica WCAG suficiente não aplicada: não a usar não demonstra um incumprimento; pode cumprir-se de outra forma.',
      'regla-buena-practica': 'Boa prática do QualWeb associada ao critério: é um indício, não um incumprimento.'
    },
    veredictos: { fallo: 'falha', revisar: 'rever' }, viaRegra: 'regra',
    sugerencias: { 'probable-falso-positivo': 'Provável falso alarme.', 'probable-fallo': 'Indício forte, por confirmar.' },
    estadoTrabajo: 'Estado de trabalho',
    col: { id: 'ID', criterio: 'Critério WCAG', nivel: 'Nível', pagina: 'Página', componente: 'Componente', problema: 'Problema', evidencia: 'Evidência', impacto: 'Impacto', recomendacion: 'Recomendação', severidad: 'Severidade', estado: 'Estado', herramienta: 'Ferramenta', regla: 'Regra', version: 'Versão', decision: 'Decisão', justificacion: 'Justificação', ocurrencias: 'Ocorrências', cobertura: 'Cobertura', reglas: 'Regras executadas', confirmados: 'Registos confirmados (por página)', aValidar: 'Registos por confirmar (por página)', descartados: 'Descartados', validacion: 'Validação do auditor', mensaje: 'Mensagem da ferramenta (original)', medida: 'Medição', fuentes: 'Fontes', resultado: 'Resultado', sugerencia: 'Sugestão' },
    secciones: { criterios: 'Estado dos 55 critérios', confirmados: 'Problemas confirmados', validar: 'Situações por confirmar', descartados: 'Resultados descartados', bp: 'Boas práticas e regras fora do âmbito (sem critério A/AA)', metodo: 'Ferramentas e método', paginasLista: 'Páginas analisadas', indice: 'Conteúdo' },
    incompleta: { t: 'Auditoria incompleta', x: 'Parte das análises não foi feita ou não terminou. Não aparecerem erros nestas páginas não é um resultado limpo.', qw: 'Sem resultados do QualWeb', nav: 'Sem resultados do axe/Playwright', av: 'Aviso', lim: 'Limite', n: (n) => `${n} ${n === 1 ? 'aviso' : 'avisos'} de análise`, np: 'Páginas não analisadas', faltan: (q, n, p, u) => `Resultado incompleto: ${[u && `não foi analisada ${u}`, q && `faltou o QualWeb em ${q}`, n && `faltou o axe/Playwright em ${n}`, p && `análise parcial em ${p}`].filter(Boolean).join('; ')}.`, col: 'Motores em falta' },
    estadosTrabajo: { 'Por corregir': 'Por corrigir', 'Validar': 'Validar' }, listaTrabajo: ['Por corrigir', 'Corrigido', 'Validar', 'Descartado pelo auditor'],
    medidaTexto: (m) => m.inconclusa ? `Medição em píxeis inconclusiva${typeof m.motivo === 'string' ? ` (${porque(m.motivo, 'pt')})` : ''}: não confirma nem afasta o erro.` : `Contraste medido em píxeis (percentil 90 do fundo): ${String(m.p90).replace('.', ',')}:1; mediana ${String(m.mediana).replace('.', ',')}:1; mínimo ${String(m.minimo).replace('.', ',')}:1${m.sobreImagen ? '; há imagem ou gradiente por baixo do texto' : ''}.`,
    sinElementos: 'Resultado de página (sem elemento concreto).',
    colCaptura: 'Captura',
    extra: {"tec": "Teclado", "tecx": "Ordem das paragens ao premir Tab, desde o início da página. Serve para rever 2.1.1, 2.4.3 e 2.4.7. Não se prime Enter nem Espaço, por isso diálogos e menus pendentes precisam de teste manual.", "papel": "Tipo", "nom": "Nome", "avi": "Aviso", "ordem": "Ordem duvidosa", "invisivel": "Não se vê", "retirado": "Perde o foco", "semnome": "Sem nome", "nada": "Nenhum elemento recebeu o foco.", "cambio": "O percurso parou: a página mudou ou abriu uma janela ao receber o foco.", "esc": "Ampliação do texto (font scaling)", "escx": "A mesma página a 1280×800, com zoom a 200 %, ampliando só o texto a 200 % e com o espaçamento de 1.4.12. Os elementos afetados estão em «Resultados a validar», em 1.4.4 e 1.4.12. As capturas mostram só a parte superior da página.", "vis": "Vista", "cort": "Textos cortados novos", "desb": "Transbordo horizontal novo", "vistas": {"base": "Referência (100 %)", "zoom-200": "Zoom do navegador a 200 %", "texto-200": "Só texto a 200 %", "espaciado": "Espaçamento do texto (1.4.12)"}, "alt": "Captura", "nv": "NVDA", "nvx": "Leitura real com o NVDA em Windows e Chromium, controlado com o Guidepup. Os anúncios aparecem em inglês, a língua desta instalação do NVDA. Os indícios não mudam o estado de nenhum critério.", "nvn": "Não se usou um leitor de ecrã real (NVDA ou VoiceOver) nesta auditoria.", "nve": "O NVDA não conseguiu ler", "nvl": "Leitura contínua", "nvt": "Percurso com Tab", "nvh": "Títulos (tecla H)", "voh": "Títulos", "guia": "Guia de validação manual dos 55 critérios", "guiax": "Nenhuma ferramenta consegue validar sozinha todos os critérios. Esta tabela indica o que verificar em cada um; o resultado anota-se na folha «Critérios» do Excel.", "como": "Como verificar"},
    leitor: {"l": "Leitor de ecrã virtual", "np": "Páginas não analisadas", "npx": "Estas páginas não fazem parte dos resultados.", "mot": "Motivo", "av": "Aviso", "ex": "Ordem de leitura e anúncios obtidos com um simulador (Guidepup Virtual Screen Reader). Os indícios não mudam o estado de nenhum critério e não substituem o teste com NVDA ou VoiceOver. Os nomes dos papéis aparecem em inglês.", "ind": "Indícios a confirmar com um leitor real", "sn": "Anuncia o tipo de elemento sem nome", "ng": "Texto de ligação genérico", "ed": "Leu parte do endereço: sem nome", "an": "Anúncio", "tp": "Indício", "tr": "Transcrição completa", "tit": "Títulos anunciados", "zo": "Regiões anunciadas", "cor": "A leitura foi cortada pelo limite de tempo ou de anúncios.", "no": "Sem indícios.", "red": "Redirecionada para", "sq": "O QualWeb não devolveu resultados nesta página", "met": "Leitor de ecrã virtual: percurso completo da página com o Guidepup Virtual Screen Reader, só como indício.", "nl": "O leitor de ecrã virtual não foi executado."},
    relatorio: RELATORIO.pt,
    ninguno: 'Nenhum.', varias: 'Várias páginas',
    excel: { limpos: 'Critérios sem problemas', naoTestados: 'Critérios não testados', resumen: 'Resumo', criterios: 'Estado dos 55 critérios', problemas: 'Problemas por página', ocurrencias: 'Ocorrências', descartados: 'Descartados', bp: 'Boas práticas', registro: 'Registo completo', ejecucion: 'Regras executadas', versiones: 'Versões' }
  }
};
