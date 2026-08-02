# Privacidade e rascunho local — MedDoc Smart

Versão 1.4 — 1º de agosto de 2026  
Desenvolvedor: Carlos Antonio de Oliveira Piquet

## Rascunho recuperável

O MedDoc Smart mantém somente um atendimento ativo no IndexedDB do navegador. Campos, documentos selecionados, exames, medicamentos e logotipo são salvos automaticamente para recuperação após atualização ou fechamento acidental. Não existe conta, lista de pacientes, histórico, sincronização ou banco clínico no servidor.

Ao fechar a impressão de um pacote com receita, medicamentos, dose, via, frequência, duração, orientações e a busca temporária são removidos. Os demais dados permanecem para permitir a emissão conjunta dos outros documentos.

## Exclusão pelo botão Novo cliente

Ao terminar o atendimento, o profissional deve usar o botão vermelho **Novo cliente**. A aplicação limpa o registro clínico do IndexedDB e só então reinicia a interface. Se a exclusão falhar, o formulário é preservado e o erro é informado.

A exclusão não alcança PDFs já salvos, fila de impressão, cópias, capturas de tela ou backups fora da aplicação.

## Consulta de medicamentos

O catálogo oficial da Anvisa é publicado junto com a aplicação e pesquisado dentro do navegador. Essa busca não transmite o termo à Anvisa. Para localizar apresentações internacionais, somente o texto digitado no campo de medicamento é enviado diretamente ao RxNorm.

Nome, CPF, diagnóstico, nascimento, documento, CRM/COREN, logotipo e cálculos nunca são incluídos nessa requisição. Resultados das consultas não são gravados no IndexedDB. O RxNorm pode tratar o termo e metadados técnicos conforme sua própria política.

## O que não é utilizado

- backend clínico, banco remoto ou API própria;
- cookies ou ferramentas de analytics;
- `localStorage` ou `sessionStorage` para guardar conteúdo;
- token, chave comercial ou API paga;
- envio de formulário ou PDF ao GitHub.

## Cache da PWA

Para permitir abertura offline, o service worker mantém apenas arquivos públicos da interface, ícones e partes públicas do catálogo Anvisa que já tenham sido acessadas. Esses caches não contêm campos do formulário, pacientes, prescrições, documentos, PDFs ou respostas do RxNorm. O rascunho clínico continua restrito ao único registro no IndexedDB e é apagado por **Novo cliente**.

## Proteção do dispositivo e LGPD

O IndexedDB não é criptografado pela aplicação. O navegador, o perfil do sistema, extensões e pessoas com acesso ao computador podem alcançar o rascunho. A operação deve utilizar HTTPS, perfil individual, criptografia integral de disco, senha forte, bloqueio de tela, dispositivo administrado e política segura de impressão.

Informações de saúde são dados pessoais sensíveis. A instituição que utilizar a ferramenta deve definir controlador, operador, base legal, controle de acesso, resposta a incidentes, direitos do titular e descarte dos PDFs. O processamento local reduz transmissão, mas não elimina as obrigações da LGPD.
