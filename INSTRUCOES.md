# Auditoria WCAG · guia rápido

## Instalar (uma única vez)

1. Instale o **Node.js** (versão LTS) a partir de nodejs.org.
2. Descompacte a pasta `auditoria-wcag` num sítio fixo, por exemplo em Documentos.
3. Abra um terminal dentro dessa pasta e escreva `npm run instalar`.

Em **macOS antigo** (por exemplo, macOS 13), instale primeiro o **Google Chrome**: a ferramenta usa-o em vez do Chromium, que já não se instala nesses sistemas.

No fim aparece o atalho **Auditoria WCAG** no ambiente de trabalho. Não volta a precisar do terminal.

## Abrir

Faça duplo clique no atalho. A ferramenta abre no browser, em `http://127.0.0.1:4787/`. Se já estava aberta, o atalho só traz a página de volta.

## Fazer uma auditoria

1. Em **O que analisar**, escreva um ou mais URLs (um por linha) ou carregue:
   - um **ficheiro ZIP** com o site ou protótipo;
   - um **ficheiro HTML** (a ferramenta confirma que é HTML e avisa se faltarem CSS ou imagens);
   - ou uma **pasta**.
2. Para protótipos com várias vistas, âncoras ou sessão iniciada, carregue também a **lista de vistas** (JSON, como `exemplos/vistas.json`).
3. Escolha a língua do relatório: **Espanhol** (por omissão) ou **Português**.
4. Carregue em **Iniciar auditoria** e acompanhe o progresso. Várias páginas são analisadas ao mesmo tempo. Pode fechar o separador: a auditoria continua.

## Auditar páginas com login

1. Escreva em **URLs a analisar** as páginas da área privada.
2. Marque **Os URLs só se veem depois de fazer login**. Se quiser, indique o endereço da página de login.
3. Carregue em **Iniciar auditoria**. Abre-se uma janela do Chrome.
4. Faça o login nessa janela. Quando vir a área privada, volte à ferramenta e carregue em **Já entrei, continuar**.

Se a sessão não servir, a ferramenta diz-lho e volta a pedir o login. Para desistir, use **Cancelar**.

A palavra-passe não é lida e a sessão não fica gravada. Use uma **conta de teste**: os relatórios e as capturas mostram os dados que estiverem nas páginas.

## Ver os resultados

- **Rever e criar o relatório final** abre o relatório do auditor. Decida cada problema (**É erro**, **Não é erro**, **Não consegui verificar**), reveja os critérios e, em **Fechar revisão**, veja o que falta e descarregue o documento para entregar. Use **Guardar cópia** para continuar noutro computador.
- **Abrir o relatório automático**, **Descarregar PDF** (o relatório automático, em versão curta), **Descarregar anexos em PDF** (o detalhe técnico) e **Descarregar Excel** aparecem quando a auditoria termina.
- **Gerar o relatório em português/espanhol** cria a outra língua sem repetir a análise.
- **Auditorias anteriores** lista tudo o que já fez. **Ver resultado** abre qualquer auditoria sem a repetir.

Armadilhas de teclado, colar bloqueado, tabelas de dados largas e tamanho dos alvos ficam sempre **a validar**: confirme-os à mão. O conteúdo dos iframes é analisado pelo axe-core.

As suas decisões nos testes manuais ficam ligadas a cada problema e mantêm-se quando volta a gerar o relatório. Se o problema mudou entretanto, a página pede-lhe que reconfirme a decisão.

Cada auditoria fica numa pasta própria em `Auditorias-WCAG`, na sua pasta pessoal. Lá estão os ficheiros analisados, os resultados, as capturas de ecrã e os relatórios.

## Fechar

Botão **Fechar a ferramenta**, no topo da página.

## Se algo falhar

- **O atalho não abre nada:** veja o ficheiro `Auditorias-WCAG/interface.log`.
- **Aviso de porta ocupada:** outro programa está a usar a porta 4787. Feche-o e volte a tentar.
- **«Auditoria incompleta»:** uma página não abriu ou uma parte, por exemplo o QualWeb, falhou. Podem faltar problemas: repita a auditoria.
- **A instalação para sem browser:** instale o Google Chrome e volte a correr `npm run instalar`.
- **Uma auditoria termina com erro:** a mensagem aparece no resultado. O registo completo está em `auditoria.log`, na pasta dessa auditoria.

A ferramenta nunca declara um critério como conforme. A validação final é sempre do auditor.
