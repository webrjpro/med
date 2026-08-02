# MedDoc Smart — gerador online de documentos clínicos

Aplicação web progressiva (PWA) em HTML, CSS e JavaScript para gerar pedidos de exames, receitas, atestados e registros profissionais. Não há login, prontuário, cadastro de pacientes, histórico clínico ou backend que receba o formulário.

**Desenvolvedor e titular declarado:** Carlos Antonio de Oliveira Piquet  
Copyright © 2026. Todos os direitos reservados.

## Arquitetura de produção

- Os arquivos HTML, CSS e JavaScript executam integralmente no navegador.
- O IndexedDB mantém apenas um rascunho ativo, recuperável após fechamento acidental.
- O botão vermelho **Novo cliente** apaga o rascunho completo antes de outro atendimento.
- A prévia aparece em modal e cada documento é formatado em sua própria página A4.
- A exportação usa o diálogo de impressão do navegador para salvar ou imprimir PDF.
- Ao fechar a impressão de um pacote com receita, os medicamentos e os campos da prescrição são eliminados do rascunho.
- Não existem executável, CMD, servidor clínico, proxy, token ou API paga.
- A instalação como aplicativo e o modo offline são fornecidos pelo navegador, sem instalador executável.

## Consulta gratuita de medicamentos

Na publicação, uma GitHub Action baixa o arquivo público `DADOS_ABERTOS_MEDICAMENTOS.csv` da Anvisa e o converte em blocos JSON compactos. A busca brasileira ocorre dentro do navegador e pode exibir somente os campos realmente presentes na fonte oficial: nome, princípio ativo, empresa detentora, registro, categoria, classe terapêutica, situação e vencimento informado.

O arquivo de dados abertos não contém forma farmacêutica, concentração nem PDFs das bulas. Esses dados não são inferidos. O sistema abre o Bulário oficial para conferência da bula vigente. O RxNorm é consultado separadamente para apresentar referências internacionais de forma e concentração; somente o termo digitado é enviado, e o resultado é identificado como `RXNORM`, nunca como registro brasileiro.

Nenhuma fonte escolhe tratamento ou preenche quantidade, dose, via, frequência, duração ou orientações. Esses campos permanecem manuais e sob confirmação do médico.

## PWA e funcionamento offline

Em Chrome ou Edge, use o botão **Instalar** quando ele aparecer. Em dispositivos móveis, também é possível usar a opção de adicionar à tela inicial oferecida pelo navegador.

O service worker armazena somente a estrutura pública da aplicação, ícones e blocos públicos do catálogo Anvisa já consultados. Formulários, dados do paciente, rascunho, PDF e respostas do RxNorm não entram no Cache Storage. Sem internet, documentos e cálculos continuam disponíveis; o RxNorm e blocos do catálogo ainda não carregados podem ficar indisponíveis.

## Publicação gratuita no GitHub Pages

1. Crie um repositório público no GitHub e envie esta pasta para a branch `main` ou `master`.
2. Em **Settings → Pages → Build and deployment**, selecione **GitHub Actions**.
3. Abra a aba **Actions** e aguarde o fluxo “Publicar MedDoc Smart”.
4. O endereço será exibido no job de publicação, normalmente no formato:

   `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`

O workflow `.github/workflows/pages.yml` também atualiza o catálogo Anvisa toda segunda-feira e pode ser executado manualmente. O GitHub Pages serve apenas arquivos estáticos; os dados clínicos preenchidos não passam pela Action nem pelo GitHub.

Como a opção gratuita do Pages normalmente usa repositório público, o código-fonte ficará visível. A licença continua proprietária e proíbe cópia e exploração sem autorização, mas visibilidade pública não equivale a sigilo técnico.

## Fluxo do profissional

1. Preencha os dados profissionais e do paciente uma única vez.
2. Selecione um ou vários documentos para emissão conjunta.
3. Complete exames, medicamentos, atestado e demais campos necessários.
4. Revise tudo no modal **Prévia**.
5. Use **Exportar / imprimir PDF** e escolha “Salvar como PDF”.
6. Ao encerrar o atendimento, use **Novo cliente** e confirme a exclusão.

## Segurança e limites

O IndexedDB não é criptografado pela aplicação. Use HTTPS, dispositivo administrado, perfil individual, criptografia integral de disco, senha forte e bloqueio automático de tela. PDFs, fila de impressão, extensões, capturas e backups permanecem fora do controle da página.

O software auxilia redação e cálculos matemáticos. Ele não diagnostica, prescreve, valida indicação ou substitui bula brasileira, protocolo institucional, conferência humana independente, assinatura válida ou revisão jurídica. Consulte [LICENSE.md](LICENSE.md), [TERMOS_DE_USO.md](TERMOS_DE_USO.md) e [PRIVACIDADE.md](PRIVACIDADE.md).

## Estrutura

- `index.html`: interface sem múltiplas telas e todos os modais.
- `styles.css`: fundação visual e formulários.
- `documents.css`: prévia e documentos A4.
- `components.css`: modais, buscas e calculadoras.
- `responsive.css`: adaptação por tamanho de tela.
- `print.css`: regras exclusivas de impressão/PDF.
- `reference-data.js`: catálogos, modelos e conteúdo institucional.
- `clinical-tools.js`: consulta de medicamentos e calculadoras locais.
- `app.js`: controlador, rascunho IndexedDB, documentos e descarte.
- `pwa.js`: instalação, registro seguro do service worker e estado de conectividade.
- `sw.js`: cache offline limitado a recursos públicos.
- `manifest.webmanifest` e `icons/`: identidade e instalação da PWA.
- `data/medicamentos/`: catálogo Anvisa público dividido para busca rápida.
- `scripts/build-anvisa-catalog.mjs`: conversor do CSV oficial, sem dependências.
- `.github/workflows/pages.yml`: atualização do catálogo e publicação no Pages.
- `LICENSE.md`, `TERMOS_DE_USO.md` e `PRIVACIDADE.md`: proteção e limites de uso.
