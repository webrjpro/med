/*
 * MedDoc Smart — catálogos, modelos e conteúdo institucional
 * Copyright (c) 2026 Carlos Antonio de Oliveira Piquet.
 * Licença proprietária: consulte LICENSE.md.
 */

'use strict';

const html = String.raw;

const documentTitles = {
  exams: 'Pedido de exames',
  prescription: 'Receita médica',
  certificate: 'Atestado médico',
  nursing: 'Registro de enfermagem',
  custom: 'Documento livre',
};
const documentOrder = ['exams', 'prescription', 'certificate', 'nursing', 'custom'];
const documentSuffixes = {
  exams: 'EXA',
  prescription: 'REC',
  certificate: 'ATE',
  nursing: 'ENF',
  custom: 'DOC',
};

const examCatalog = [
  { id: 'hemogram', name: 'Hemograma completo', category: 'Hematologia' },
  { id: 'reticulocytes', name: 'Reticulócitos', category: 'Hematologia' },
  { id: 'ferritin', name: 'Ferritina', category: 'Hematologia' },
  { id: 'serum-iron', name: 'Ferro sérico', category: 'Hematologia' },
  { id: 'transferrin', name: 'Transferrina e saturação', category: 'Hematologia' },
  { id: 'b12', name: 'Vitamina B12', category: 'Vitaminas' },
  { id: 'folate', name: 'Ácido fólico', category: 'Vitaminas' },
  { id: 'vitamin-d', name: '25-OH Vitamina D', category: 'Vitaminas' },
  { id: 'glucose', name: 'Glicemia de jejum', category: 'Metabolismo' },
  { id: 'hba1c', name: 'Hemoglobina glicada — HbA1c', category: 'Metabolismo' },
  { id: 'insulin', name: 'Insulina de jejum', category: 'Metabolismo' },
  { id: 'lipid', name: 'Perfil lipídico completo', category: 'Metabolismo' },
  { id: 'uric-acid', name: 'Ácido úrico', category: 'Metabolismo' },
  { id: 'creatinine', name: 'Creatinina com TFG estimada', category: 'Renal' },
  { id: 'urea', name: 'Ureia', category: 'Renal' },
  { id: 'sodium', name: 'Sódio', category: 'Eletrólitos' },
  { id: 'potassium', name: 'Potássio', category: 'Eletrólitos' },
  { id: 'calcium', name: 'Cálcio total', category: 'Eletrólitos' },
  { id: 'magnesium', name: 'Magnésio', category: 'Eletrólitos' },
  { id: 'urinalysis', name: 'Urina tipo I — EAS', category: 'Renal' },
  { id: 'acr', name: 'Relação albumina/creatinina urinária', category: 'Renal' },
  { id: 'ast', name: 'AST / TGO', category: 'Hepático' },
  { id: 'alt', name: 'ALT / TGP', category: 'Hepático' },
  { id: 'ggt', name: 'Gama-GT', category: 'Hepático' },
  { id: 'alk-phos', name: 'Fosfatase alcalina', category: 'Hepático' },
  { id: 'bilirubin', name: 'Bilirrubina total e frações', category: 'Hepático' },
  { id: 'tsh', name: 'TSH', category: 'Tireoide' },
  { id: 't4-free', name: 'T4 livre', category: 'Tireoide' },
  { id: 'anti-tpo', name: 'Anticorpos anti-TPO', category: 'Tireoide' },
  { id: 'crp', name: 'Proteína C reativa — PCR', category: 'Inflamatório' },
  { id: 'esr', name: 'Velocidade de hemossedimentação — VHS', category: 'Inflamatório' },
  { id: 'pt-inr', name: 'Tempo de protrombina / INR', category: 'Coagulação' },
  { id: 'aptt', name: 'TTPa', category: 'Coagulação' },
  { id: 'testosterone', name: 'Testosterona total', category: 'Hormônios' },
  { id: 'shbg', name: 'SHBG', category: 'Hormônios' },
  { id: 'lh', name: 'LH', category: 'Hormônios' },
  { id: 'fsh', name: 'FSH', category: 'Hormônios' },
  { id: 'prolactin', name: 'Prolactina', category: 'Hormônios' },
  { id: 'estradiol', name: 'Estradiol', category: 'Hormônios' },
  { id: 'psa', name: 'PSA total', category: 'Outros' },
  { id: 'beta-hcg', name: 'Beta-hCG', category: 'Outros' },
];

const examPresets = {
  child: {
    label: 'Criança',
    ids: ['hemogram', 'ferritin', 'urinalysis'],
    note:
      'Conjunto inicial para avaliação pediátrica quando houver indicação clínica. ' +
      'Rastreamentos em crianças dependem de idade, sintomas, crescimento, alimentação, ' +
      'histórico e curvas específicas; remova o que não se aplica.',
  },
  older: {
    label: 'Pessoa idosa',
    ids: [
      'hemogram',
      'glucose',
      'hba1c',
      'creatinine',
      'sodium',
      'potassium',
      'ast',
      'alt',
      'tsh',
      'b12',
      'urinalysis',
    ],
    note: 'Conjunto amplo de referência geriátrica. Ajuste conforme fragilidade, comorbidades, medicamentos, função renal, sintomas e objetivos do cuidado.',
  },
  obesity: {
    label: 'Obesidade',
    ids: ['glucose', 'hba1c', 'lipid', 'ast', 'alt', 'ggt', 'creatinine', 'tsh', 'acr'],
    note: 'Referência cardiometabólica e hepática. A indicação depende do risco, comorbidades, história e estratégia clínica individual.',
  },
  male: {
    label: 'Homem',
    ids: ['hemogram', 'glucose', 'hba1c', 'lipid', 'creatinine', 'ast', 'alt'],
    note: 'Base geral editável. PSA e avaliação hormonal não foram incluídos automaticamente; exigem indicação e decisão clínica apropriada.',
  },
  female: {
    label: 'Mulher',
    ids: ['hemogram', 'ferritin', 'glucose', 'hba1c', 'lipid', 'creatinine', 'tsh'],
    note: 'Base geral editável. Beta-hCG, hormônios e rastreamentos específicos dependem de idade, sintomas, ciclo, gestação possível e indicação.',
  },
  preop: {
    label: 'Pré-operatório',
    ids: ['hemogram', 'glucose', 'creatinine', 'sodium', 'potassium', 'pt-inr', 'aptt'],
    note: 'Conjunto de referência, não protocolo universal. Porte cirúrgico, anestesia, comorbidades, sangramento e protocolos locais definem os exames pertinentes.',
  },
};

const medicationCatalog = [
  { name: 'Losartana potássica', api: 'losartan' },
  { name: 'Metformina', api: 'metformin' },
  { name: 'Paracetamol', api: 'acetaminophen' },
  { name: 'Dipirona monoidratada', api: 'metamizole' },
  { name: 'Amoxicilina', api: 'amoxicillin' },
  { name: 'Omeprazol', api: 'omeprazole' },
  { name: 'Sinvastatina', api: 'simvastatin' },
  { name: 'Enoxaparina sódica', api: 'enoxaparin' },
  { name: 'Insulina glargina', api: 'insulin glargine' },
  { name: 'Rivaroxabana', api: 'rivaroxaban' },
];

const rxIngredientTranslations = [
  ['hydrochlorothiazide', 'hidroclorotiazida'],
  ['losartan potassium', 'losartana potássica'],
  ['insulin glargine', 'insulina glargina'],
  ['acetaminophen', 'paracetamol'],
  ['metamizole', 'dipirona monoidratada'],
  ['metformin', 'metformina'],
  ['amoxicillin', 'amoxicilina'],
  ['omeprazole', 'omeprazol'],
  ['simvastatin', 'sinvastatina'],
  ['enoxaparin', 'enoxaparina sódica'],
  ['rivaroxaban', 'rivaroxabana'],
];

const legalSections = {
  license: html`<h3>1. Titularidade declarada</h3>
    <p>
      O MedDoc Smart, seu código, arquitetura, interface, identidade visual, textos originais,
      fluxos e documentação são identificados nesta versão como desenvolvidos por
      <strong>Carlos Antonio de Oliveira Piquet</strong>, com todos os direitos reservados,
      ressalvados componentes e dados de terceiros.
    </p>
    <h3>2. Licença proprietária</h3>
    <p>
      O acesso a uma cópia não transfere propriedade intelectual. Reprodução, redistribuição,
      sublicenciamento, venda, locação, engenharia reversa, derivação ou exploração comercial exigem
      autorização prévia e escrita do titular.
    </p>
    <h3>3. Contratação</h3>
    <p>
      Uso, prazo de validade técnica, suporte, atualizações e níveis de serviço deverão constar de
      contrato ou autorização própria. Referências:
      <a
        href="https://www.planalto.gov.br/ccivil_03/leis/l9609.htm"
        target="_blank"
        rel="noreferrer"
        >Lei nº 9.609/1998</a
      >
      e
      <a
        href="https://www.planalto.gov.br/ccivil_03/leis/l9610.htm"
        target="_blank"
        rel="noreferrer"
        >Lei nº 9.610/1998</a
      >.
    </p>`,
  terms: html`<h3>1. Finalidade</h3>
    <p>
      A ferramenta gera documentos a partir de conteúdo fornecido por profissional e mantém somente
      um rascunho local recuperável. Não oferece prontuário, histórico de pacientes, diagnóstico,
      prescrição autônoma ou canal de emergência.
    </p>
    <h3>2. Responsabilidade do usuário</h3>
    <p>
      O usuário deve revisar exatidão, necessidade, competência profissional, requisitos formais,
      assinatura e destino do documento. É proibido inserir informação falsa, assinar por terceiro
      ou usar a solução para finalidade ilícita.
    </p>
    <h3>3. Exportação e novo cliente</h3>
    <p>
      Ao fechar a impressão de um pacote com receita, os medicamentos e as orientações da prescrição
      são apagados do rascunho local. Os demais dados continuam recuperáveis até
      <strong>Novo cliente</strong>. PDF, fila de impressão, cópias, backups do dispositivo e
      compartilhamentos ficam sob responsabilidade do usuário.
    </p>
    <h3>4. Bases externas</h3>
    <p>
      O catálogo regulatório é preparado a partir dos dados abertos oficiais da Anvisa. O RxNorm é
      uma fonte pública internacional de apoio às apresentações. As fontes têm cobertura,
      atualização e disponibilidade próprias; resultados e bulas são referência e não constituem
      prescrição.
    </p>`,
  privacy: html`<h3>1. Rascunho local</h3>
    <p>
      Campos e logotipo do cliente ativo são salvos automaticamente no IndexedDB deste navegador
      para recuperação após fechamento acidental. Não há conta, backend clínico, prontuário, lista
      de pacientes, cookies ou analytics.
    </p>
    <h3>2. Exclusão</h3>
    <p>
      O botão <strong>Novo cliente</strong> limpa a interface e todo o armazenamento usado pelo
      aplicativo no IndexedDB. Ao fechar a impressão de uma receita, somente a parte da prescrição é
      descartada automaticamente.
    </p>
    <h3>3. Consultas de medicamentos</h3>
    <p>
      O catálogo Anvisa é estático e pesquisado dentro do navegador. Somente o termo digitado pode
      ser enviado ao RxNorm para localizar apresentações internacionais. Dados do paciente,
      diagnóstico, documento e profissional nunca compõem essa requisição; resultados não entram no
      IndexedDB.
    </p>
    <h3>4. Limites técnicos</h3>
    <p>
      O rascunho não é criptografado pela aplicação. Navegador, perfil do sistema, extensões, disco,
      impressão e PDFs estão fora de seu controle. A implantação deve usar dispositivo individual
      protegido, criptografia de disco, bloqueio de tela, HTTPS, CSP e testes de segurança.
    </p>
    <h3>5. LGPD</h3>
    <p>
      Controlador, operador, base legal, acesso ao dispositivo, descarte e atendimento ao titular
      devem ser definidos pela operação contratante conforme a
      <a
        href="https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm"
        target="_blank"
        rel="noreferrer"
        >LGPD</a
      >.
    </p>`,
  clinical: html`<h3>1. Competência profissional</h3>
    <p>
      Pedido de exames, receita e atestado ficam disponíveis ao perfil médico. Técnico de enfermagem
      gera anotação ou relatório de atendimento; evolução de enfermagem fica restrita ao enfermeiro.
    </p>
    <h3>2. Documentos médicos</h3>
    <p>
      O fluxo exige identificação, contato e endereço profissional. Campos opcionais só aparecem
      quando informados. O usuário deve conferir os requisitos da
      <a
        href="https://sistemas.cfm.org.br/normas/visualizar/resolucoes/BR/2024/2381"
        target="_blank"
        rel="noreferrer"
        >Resolução CFM nº 2.381/2024</a
      >, finalidade, assinatura e demais normas vigentes.
    </p>
    <h3>3. Assistência textual</h3>
    <p>
      A organização de texto somente transforma o conteúdo informado. Não cria fatos, diagnósticos,
      condutas ou assinatura.
    </p>
    <h3>4. Consulta de medicamentos e bulas</h3>
    <p>
      A busca localiza produtos na base pública da Anvisa e apresentações de apoio no RxNorm, mas
      nunca escolhe tratamento ou completa dose, via, frequência, duração ou orientações. Registro,
      empresa e situação só aparecem como Anvisa quando vierem do arquivo oficial. Como os dados
      abertos não incluem os PDFs, a bula vigente deve ser confirmada no Bulário oficial.
    </p>
    <h3>5. Calculadora de medicação</h3>
    <p>
      A calculadora converte matematicamente dados de uma prescrição já definida. Não valida
      indicação, dose, diluição, compatibilidade, estabilidade, via ou adequação ao paciente. O
      resultado exige conferência do rótulo e novo cálculo independente; alertas não cobrem todos os
      riscos.
    </p>
    <h3>6. Modelos de exames</h3>
    <p>
      Conjuntos por perfil são pontos de partida editáveis, não protocolos universais. Idade, sexo,
      sintomas, risco, comorbidades e diretrizes determinam a indicação. Fluxos de enfermagem tomam
      como referência a
      <a
        href="https://www.cofen.gov.br/resolucao-cofen-no-736-de-17-de-janeiro-de-2024/"
        target="_blank"
        rel="noreferrer"
        >Resolução Cofen nº 736/2024</a
      >.
    </p>`,
};
