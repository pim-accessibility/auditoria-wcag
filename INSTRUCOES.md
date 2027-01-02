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

O ecrã é o mesmo da página do GitHub. A versão instalada tem a mais o login e o carregamento de ZIP e pastas. Em Mac, pode também ler as páginas com o VoiceOver. O NVDA e a validação dos PDF ligados nas páginas só existem na página do GitHub.

1. Em **O que analisar**, escolha **Endereços** e escreva-os, um por linha, ou escolha **Ficheiro HTML** e carregue:
   - um **ficheiro HTML** (a ferramenta confirma que é HTML e avisa se faltarem CSS ou imagens);
   - um **ficheiro ZIP** com o site ou protótipo;
   - ou, em **Analisar uma pasta ou uma lista de vistas**, uma **pasta**.
2. Para protótipos com várias vistas, âncoras ou sessão iniciada, carregue também a **lista de vistas** (JSON, como `exemplos/vistas.json`).
3. Escolha a língua do relatório: **Espanhol** (por omissão) ou **Português**.
4. Carregue em **Iniciar auditoria** e acompanhe o progresso. Várias páginas são analisadas ao mesmo tempo. Pode fechar o separador: a auditoria continua.

## Auditar páginas com login

1. Escreva em **Endereços a analisar** as páginas da área privada.
2. Marque **Os endereços só se veem depois de fazer login**. Se quiser, indique o endereço da página de login.
3. Carregue em **Iniciar auditoria**. Abre-se uma janela do Chrome.
4. Faça o login nessa janela. Quando vir a área privada, volte à ferramenta e carregue em **Já entrei, continuar**.

Se a sessão não servir, a ferramenta diz-lho e volta a pedir o login. Para desistir, use **Cancelar**.

A palavra-passe não é lida e a sessão não fica gravada. Use uma **conta de teste**: os relatórios e as capturas mostram os dados que estiverem nas páginas.

## Avisos de cookies

A ferramenta analisa o aviso e depois fecha-o, para ver a página que está por baixo. Usa o botão que rejeita. Se não existir, usa o dos cookies necessários e, sem outra opção, aceita. O relatório diz que botão foi usado, ou avisa se não o conseguiu fechar.

Do próprio aviso só se fazem testes automáticos: reveja à mão o teclado e o foco.

## Ler com o VoiceOver (só em Mac)

Prepare uma única vez:

1. No Terminal, na pasta da ferramenta, escreva `npm run preparar-voiceover`.
2. Abra o **Utilitário VoiceOver**, escolha **Geral** e ative **Permitir que o VoiceOver seja controlado com AppleScript**.
3. Ligue o VoiceOver uma vez com **Cmd + F5**. Se aparecer a janela de boas-vindas, marque para não a voltar a mostrar e escolha **Usar VoiceOver**. Desligue-o com **Cmd + F5**.
4. Se instalou uma versão anterior à 0.14.2, feche a ferramenta, corra `npm run atalho` e feche as **Definições do Sistema**.
5. Em **Definições do Sistema › Privacidade e segurança › Acessibilidade**, adicione **Auditoria WCAG** com **+** e ligue o interruptor. Se já lá estava de uma versão anterior, retire-a primeiro com **−**.
6. Abra a ferramenta pelo atalho **Auditoria WCAG**. Na primeira leitura, aceite os pedidos do Mac para controlar o VoiceOver e o System Events.

Se a ferramenta continuar a dizer que não pode enviar teclas, corra `tccutil reset PostEvent com.pim-accessibility.auditoria-wcag` no Terminal, feche-a e volte a abri-la pelo atalho.

Depois, marque **Incluir o VoiceOver deste Mac** ao iniciar a auditoria. A leitura começa no fim da análise, em voz alta e numa janela própria. Enquanto durar, não use o teclado nem o rato. No fim, o VoiceOver desliga-se.

## Ver os resultados

O relatório do auditor aparece no próprio resultado.

- **Rever a auditoria** abre-o na página inteira. Decida cada problema (**É erro**, **Não é erro**, **Não consegui verificar**), reveja os critérios e, em **Fechar revisão**, veja o que falta e descarregue o documento para entregar. Use **Guardar cópia** para continuar noutro computador.
- **Abrir o relatório automático**, **Transferir PDF** (o relatório automático, em versão curta), **Transferir anexos em PDF** (o detalhe técnico), **Transferir Excel** e **Transferir tudo** (ZIP com os relatórios e as capturas) aparecem quando a auditoria termina.
- **Mais opções** tem **Gerar em português/espanhol**, que cria a outra língua sem repetir a análise.
- **Auditorias** lista a que está em curso e tudo o que já fez. Carregue no nome para abrir uma auditoria sem a repetir.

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
