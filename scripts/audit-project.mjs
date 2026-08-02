#!/usr/bin/env node

/** Auditoria estrutural sem dependências para impedir regressões simples. */

import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';

const root = resolve('.');
const failures = [];
const requiredFiles = [
  'index.html',
  'styles.css',
  'documents.css',
  'components.css',
  'responsive.css',
  'print.css',
  'reference-data.js',
  'clinical-tools.js',
  'app.js',
  'pwa.js',
  'sw.js',
  'manifest.webmanifest',
  'favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'data/medicamentos/_meta.json',
];

function fail(message) {
  failures.push(message);
}

function read(relativePath) {
  return readFileSync(resolve(root, relativePath), 'utf8');
}

for (const file of requiredFiles) {
  if (!existsSync(resolve(root, file))) fail(`Arquivo obrigatório ausente: ${file}`);
}

const html = read('index.html');
const runtimeScriptFiles = ['reference-data.js', 'clinical-tools.js', 'app.js', 'pwa.js', 'sw.js'];
const scripts = [
  read('reference-data.js'),
  read('clinical-tools.js'),
  read('app.js'),
  read('pwa.js'),
].join('\n');
const allRuntimeScripts = runtimeScriptFiles.map(read).join('\n');
const ids = [...html.matchAll(/\bid="([A-Za-z][\w:-]*)"/g)].map((match) => match[1]);
const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
if (duplicateIds.length) fail(`IDs duplicados: ${duplicateIds.join(', ')}`);

const referencedIds = new Set();
const selectorPatterns = [
  /\$\(\s*['"]#([A-Za-z][\w:-]*)/g,
  /querySelector\(\s*['"]#([A-Za-z][\w:-]*)/g,
  /setElementText\(\s*['"]#([A-Za-z][\w:-]*)/g,
];
for (const pattern of selectorPatterns) {
  for (const match of scripts.matchAll(pattern)) referencedIds.add(match[1]);
}
const missingIds = [...referencedIds].filter((id) => !ids.includes(id));
if (missingIds.length) fail(`Seletores apontam para IDs inexistentes: ${missingIds.join(', ')}`);

for (const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
  const reference = match[1];
  if (/^(?:#|https?:|data:|mailto:|tel:)/.test(reference)) continue;
  const localPath = reference.split(/[?#]/, 1)[0];
  if (localPath && !existsSync(resolve(root, localPath))) {
    fail(`Referência local quebrada no HTML: ${reference}`);
  }
}

const manifest = JSON.parse(read('manifest.webmanifest'));
for (const member of ['name', 'short_name', 'start_url', 'scope', 'display', 'icons']) {
  if (!manifest[member]) fail(`Manifesto sem o campo obrigatório: ${member}`);
}
for (const size of ['192x192', '512x512']) {
  if (!manifest.icons?.some((icon) => icon.sizes === size && existsSync(resolve(root, icon.src)))) {
    fail(`Manifesto sem ícone PNG válido de ${size}`);
  }
}

function pngDimensions(relativePath) {
  const buffer = readFileSync(resolve(root, relativePath));
  if (buffer.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null;
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
}

for (const [file, expected] of [
  ['icons/icon-192.png', 192],
  ['icons/icon-512.png', 512],
  ['icons/icon-maskable-512.png', 512],
]) {
  const dimensions = pngDimensions(file);
  if (!dimensions || dimensions[0] !== expected || dimensions[1] !== expected) {
    fail(`Dimensão inválida em ${file}`);
  }
}

const forbidden = /Infosimples|INFOSIMPLES|openfda|MedDoc Smart\.exe|INICIAR_MEDDOC|servidor_local/;
for (const file of [
  'index.html',
  'reference-data.js',
  'clinical-tools.js',
  'app.js',
  'pwa.js',
  'sw.js',
  'README.md',
]) {
  if (forbidden.test(read(file))) fail(`Integração ou artefato obsoleto encontrado em ${file}`);
}

if (/rxnav\.nlm\.nih\.gov/i.test(read('sw.js'))) {
  fail('O service worker não pode interceptar ou armazenar respostas do RxNorm.');
}

const sourceFiles = [
  'index.html',
  'styles.css',
  'documents.css',
  'components.css',
  'responsive.css',
  'print.css',
  'reference-data.js',
  'clinical-tools.js',
  'app.js',
  'pwa.js',
  'sw.js',
  'scripts/build-anvisa-catalog.mjs',
  'scripts/audit-project.mjs',
];
for (const file of sourceFiles) {
  const lines = read(file).split(/\r?\n/);
  if (lines.length > 1800)
    fail(`Arquivo-fonte excessivamente longo: ${file} (${lines.length} linhas)`);
  lines.forEach((line, index) => {
    if (line.length > 320)
      fail(`Linha excessiva em ${file}:${index + 1} (${line.length} caracteres)`);
  });
  if (!['.html', '.css', '.js', '.mjs'].includes(extname(file))) {
    fail(`Extensão inesperada na auditoria: ${file}`);
  }
}

const declaredFunctions = runtimeScriptFiles.flatMap((file) =>
  [...read(file).matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map((match) => ({
    file,
    name: match[1],
  })),
);
const unreferencedFunctions = declaredFunctions.filter(({ name }) => {
  const occurrences = allRuntimeScripts.match(new RegExp(`\\b${name}\\b`, 'g')) || [];
  return occurrences.length === 1;
});
if (unreferencedFunctions.length) {
  fail(
    `Funções declaradas sem referência: ${unreferencedFunctions
      .map(({ file, name }) => `${file}:${name}`)
      .join(', ')}`,
  );
}

if (failures.length) {
  failures.forEach((message) => process.stderr.write(`ERRO: ${message}\n`));
  process.exit(1);
}

process.stdout.write(
  `Auditoria aprovada: ${ids.length} IDs únicos, ${referencedIds.size} seletores, ${declaredFunctions.length} funções referenciadas e PWA íntegra.\n`,
);
