#!/usr/bin/env node

/**
 * Converte o CSV público de medicamentos da Anvisa em pequenos arquivos JSON
 * pesquisáveis pelo navegador. Não há dados de pacientes neste processo.
 */

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const sourcePath = resolve(process.argv[2] || '.anvisa-medicamentos.csv');
const outputPath = resolve(process.argv[3] || 'data/medicamentos');
const allowedOutput = `${resolve('data')}${sep}`;

if (!outputPath.startsWith(allowedOutput) || outputPath === resolve('data')) {
  throw new Error('O diretório de saída deve ficar dentro de data/.');
}

const bytes = await readFile(sourcePath);
const csv = new TextDecoder('windows-1252').decode(bytes);

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ';') {
      row.push(field);
      field = '';
    } else if (character === '\n') {
      row.push(field.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }

  if (field || row.length) {
    row.push(field.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows;
}

function normalized(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanCompany(value = '') {
  return String(value)
    .replace(/^\s*\d{14}\s*-\s*/, '')
    .trim();
}

const parsed = parseCsv(csv);
const headers = parsed.shift()?.map((header) => header.replace(/^\uFEFF/, '').trim()) || [];
const position = Object.fromEntries(headers.map((header, index) => [header, index]));
const required = [
  'NOME_PRODUTO',
  'NUMERO_REGISTRO_PRODUTO',
  'EMPRESA_DETENTORA_REGISTRO',
  'SITUACAO_REGISTRO',
  'PRINCIPIO_ATIVO',
];

for (const header of required) {
  if (!(header in position)) throw new Error(`Coluna obrigatória ausente no CSV: ${header}`);
}

const uniqueProducts = new Map();
for (const row of parsed) {
  const type = row[position.TIPO_PRODUTO]?.trim();
  const name = row[position.NOME_PRODUTO]?.trim();
  if (type !== 'MEDICAMENTO' || !name) continue;

  const product = {
    n: name,
    p: row[position.PRINCIPIO_ATIVO]?.trim() || '',
    e: cleanCompany(row[position.EMPRESA_DETENTORA_REGISTRO]),
    r: row[position.NUMERO_REGISTRO_PRODUTO]?.trim() || '',
    c: row[position.CATEGORIA_REGULATORIA]?.trim() || '',
    t: row[position.CLASSE_TERAPEUTICA]?.trim() || '',
    s: row[position.SITUACAO_REGISTRO]?.trim() || '',
    v: row[position.DATA_VENCIMENTO_REGISTRO]?.trim() || '',
  };
  uniqueProducts.set(`${normalized(product.n)}|${product.r}|${normalized(product.e)}`, product);
}

const shards = new Map();
for (const product of uniqueProducts.values()) {
  const tokens = normalized(`${product.n} ${product.p}`).match(/[a-z0-9]{3,}/g) || [];
  // Dois caracteres mantêm o repositório compacto; a interface só pesquisa a
  // partir de três letras e filtra localmente o conteúdo do arquivo carregado.
  const prefixes = new Set(tokens.map((token) => token.slice(0, 2)));
  for (const prefix of prefixes) {
    if (!shards.has(prefix)) shards.set(prefix, new Map());
    shards
      .get(prefix)
      .set(`${product.r}|${normalized(product.n)}|${normalized(product.e)}`, product);
  }
}

await rm(outputPath, { recursive: true, force: true });
await mkdir(outputPath, { recursive: true });

const generatedAt = new Date().toISOString();
await Promise.all(
  [...shards.entries()].map(async ([prefix, products]) => {
    const sorted = [...products.values()].sort((left, right) =>
      left.n.localeCompare(right.n, 'pt-BR'),
    );
    await writeFile(
      resolve(outputPath, `${prefix}.json`),
      JSON.stringify({ generatedAt, products: sorted }),
    );
  }),
);

const metadata = {
  generatedAt,
  source: 'https://dados.anvisa.gov.br/dados/DADOS_ABERTOS_MEDICAMENTOS.csv',
  products: uniqueProducts.size,
  shards: shards.size,
  fields: [
    'nome',
    'principioAtivo',
    'empresa',
    'registro',
    'categoria',
    'classeTerapeutica',
    'situacao',
    'vencimento',
  ],
};
await writeFile(resolve(outputPath, '_meta.json'), `${JSON.stringify(metadata, null, 2)}\n`);

process.stdout.write(
  `Catálogo Anvisa gerado: ${metadata.products} produtos em ${metadata.shards} arquivos.\n`,
);
