# Termos de uso — MedDoc Smart

Versão 1.4 — 1º de agosto de 2026  
Desenvolvedor: Carlos Antonio de Oliveira Piquet

> Minuta técnica sujeita a revisão jurídica e adaptação à operação real.

## 1. Finalidade

O MedDoc Smart é um gerador de documentos clínicos com um único rascunho local recuperável. Não é prontuário, histórico de pacientes, telemedicina, diagnóstico, prescritor autônomo, assinatura digital ou canal de emergência.

## 2. Responsabilidade profissional

O usuário deve possuir habilitação para o ato realizado. Antes de imprimir, assinar ou entregar, deve verificar identidade, conteúdo, indicação, dose, unidades, contraindicações, requisitos formais e normas do conselho e da instituição.

## 3. Cálculos de medicação

A calculadora converte valores de uma prescrição já definida. Não fornece dose recomendada nem valida indicação, diluição, estabilidade, compatibilidade, via, frequência, função renal ou hepática. Todo resultado exige conferência da prescrição e do rótulo e um cálculo independente conforme protocolo institucional.

## 4. Medicamentos, registros e bulas

Os resultados identificados como `ANVISA` vêm do arquivo oficial de dados abertos da agência. A base não contém concentração, forma farmacêutica nem PDFs das bulas; esses campos não são inferidos. A bula vigente deve ser confirmada no Bulário oficial.

Resultados `RXNORM` são referências internacionais de apresentação e não comprovam registro, empresa ou bula brasileira. Nenhuma busca importa dose, via, frequência, duração, orientações ou posologia para a receita.

## 5. Documentos e assinatura

O usuário deve revisar os requisitos formais vigentes. A exportação pelo diálogo de impressão não constitui assinatura eletrônica ou digital. O sistema não verifica CRM/COREN, identidade ou autenticidade de assinatura.

## 6. Rascunho e descarte

O cliente ativo é salvo no IndexedDB deste navegador. Ao fechar a impressão de um pacote com receita, os campos da prescrição são apagados; o navegador não informa se a impressão foi concluída ou cancelada. Ao terminar o atendimento, o usuário deve acionar **Novo cliente** e confirmar a exclusão.

PDFs, fila de impressão, cópias, backups e o dispositivo ficam sob responsabilidade do usuário e da instituição. O uso exige dispositivo confiável, perfil individual, criptografia de disco e bloqueio de tela.

## 7. Uso proibido

É proibido inserir informação falsa, emitir documento sem fundamento, usar identidade de terceiro, burlar restrições profissionais ou utilizar o software em violação à lei, à ética ou a direitos de terceiros.

## 8. Implantação e suporte

Condições comerciais, suporte, atualizações, disponibilidade, limites de responsabilidade e níveis de serviço devem ser definidos em contrato próprio. A operação contratante deve manter navegadores, dispositivos, rede, impressão e políticas de segurança adequados.

O modo offline mantém a estrutura do gerador, mas não garante consultas externas nem blocos do catálogo que ainda não tenham sido carregados. O estado de conectividade deve ser conferido antes de depender de uma referência externa.
