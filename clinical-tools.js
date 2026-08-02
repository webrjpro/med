/*
 * MedDoc Smart — consultas clínicas e calculadoras locais
 * Copyright (c) 2026 Carlos Antonio de Oliveira Piquet.
 * Licença proprietária: consulte LICENSE.md.
 */

'use strict';

function translateRxIngredient(value = '') {
  let translated = value.toLowerCase();
  rxIngredientTranslations.forEach(([source, target]) => {
    translated = translated.replaceAll(source, target);
  });
  return translated
    .split(' / ')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' + ');
}

function translateRxForm(value = '') {
  const forms = {
    'Delayed Release Oral Tablet': 'comprimido gastrorresistente',
    'Extended Release Oral Tablet': 'comprimido de liberação prolongada',
    'Oral Disintegrating Tablet': 'comprimido orodispersível',
    'Oral Tablet': 'comprimido',
    'Oral Capsule': 'cápsula',
    'Oral Suspension': 'suspensão oral',
    'Oral Solution': 'solução oral',
    'Injectable Solution': 'solução injetável',
    'Topical Cream': 'creme',
    'Topical Ointment': 'pomada',
  };
  return forms[value] || value || 'forma não informada';
}

function formatStrength(value = '') {
  return value
    .replace(/(\d)\.(\d)/g, '$1,$2')
    .replace(/\bMCG\b/g, 'mcg')
    .replace(/\bMG\b/g, 'mg')
    .replace(/\bML\b/g, 'mL')
    .replace(/\bG\b/g, 'g');
}

function formatRxNormProduct(item) {
  const raw = String(item.name || '')
    .replace(/\s+\[[^\]]+\]\s*$/, '')
    .trim();
  const formNames = [
    'Delayed Release Oral Tablet',
    'Extended Release Oral Tablet',
    'Oral Disintegrating Tablet',
    'Injectable Solution',
    'Oral Suspension',
    'Oral Solution',
    'Oral Tablet',
    'Oral Capsule',
    'Topical Cream',
    'Topical Ointment',
  ];
  const rxForm = formNames.find((form) => raw.toLowerCase().endsWith(form.toLowerCase())) || '';
  const withoutForm = rxForm ? raw.slice(0, -rxForm.length).trim() : raw;
  const combination = withoutForm.match(
    /hydrochlorothiazide\s+([\d.]+\s*MG)\s*\/\s*losartan potassium\s+([\d.]+\s*MG)/i,
  );
  let activeIngredient = '';
  let presentation = '';
  if (combination) {
    activeIngredient = 'losartana potássica + hidroclorotiazida';
    presentation = `${formatStrength(combination[2])} + ${formatStrength(combination[1])}`;
  } else {
    const firstStrength = withoutForm.search(
      /\b\d+(?:\.\d+)?\s*(?:MCG|MG|G|UNIT|MEQ)(?:\s*\/\s*ML)?\b/i,
    );
    const ingredientPart =
      firstStrength >= 0 ? withoutForm.slice(0, firstStrength).trim() : withoutForm;
    activeIngredient = translateRxIngredient(ingredientPart);
    presentation =
      firstStrength >= 0
        ? formatStrength(withoutForm.slice(firstStrength).replaceAll(' / ', ' + ').trim())
        : '';
  }
  const displayIngredient = activeIngredient
    ? activeIngredient.charAt(0).toUpperCase() + activeIngredient.slice(1)
    : raw;
  return {
    id: `rx-${item.rxcui || makeDocumentId()}`,
    title: `${displayIngredient}${presentation ? ` ${presentation}` : ''}`,
    prescriptionName: displayIngredient,
    activeIngredient,
    dosageForm: translateRxForm(rxForm),
    presentation,
    manufacturer: '',
    registration: '',
    source: 'rxnorm',
    sourceLabel: 'RxNorm • referência internacional',
  };
}

async function searchRxNormPresentations(term, signal) {
  const local = medicationCatalog.find((medication) =>
    normalize(`${medication.name} ${medication.api}`).includes(normalize(term)),
  );
  const requestOptions = {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  };
  const approximateResponse = await fetch(
    `https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=${encodeURIComponent(local?.api || term)}&maxEntries=12&option=1`,
    requestOptions,
  );
  if (!approximateResponse.ok) throw new Error('RxNorm indisponível');
  const approximateData = await approximateResponse.json();
  const candidateNames = [
    ...new Set(
      [
        local?.api,
        ...(approximateData.approximateGroup?.candidate || [])
          .map((candidate) => candidate.name)
          .filter((name) => name && !/\b(pill|tablet|capsule)\b/i.test(name)),
      ].filter(Boolean),
    ),
  ].slice(0, 3);
  const drugResponses = await Promise.allSettled(
    candidateNames.map(async (name) => {
      const response = await fetch(
        `https://rxnav.nlm.nih.gov/REST/drugs.json?name=${encodeURIComponent(name)}`,
        requestOptions,
      );
      if (!response.ok) throw new Error('RxNorm indisponível');
      return response.json();
    }),
  );
  const concepts = drugResponses.flatMap((result) =>
    result.status === 'fulfilled'
      ? (result.value.drugGroup?.conceptGroup || [])
          .filter((group) => ['SCD', 'SCDG'].includes(group.tty))
          .flatMap((group) => group.conceptProperties || [])
      : [],
  );
  const products = concepts
    .map(formatRxNormProduct)
    .filter((product) => product.activeIngredient && product.presentation);
  return [
    ...new Map(
      products.map((product) => [normalize(`${product.title} ${product.dosageForm}`), product]),
    ).values(),
  ].slice(0, 24);
}

function formatAnvisaRegistrationExpiry(value = '') {
  const digits = String(value).replace(/\D/g, '');
  return digits.length === 6 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : String(value).trim();
}

function formatAnvisaOpenProduct(item, index) {
  return {
    id: `anvisa-${item.r || index}-${index}`,
    title: String(item.n || '').trim(),
    prescriptionName: String(item.n || '').trim(),
    activeIngredient: String(item.p || '').trim(),
    dosageForm: '',
    presentation: '',
    manufacturer: String(item.e || '').trim(),
    registration: String(item.r || '').trim(),
    regulatoryCategory: String(item.c || '').trim(),
    therapeuticClass: String(item.t || '').trim(),
    registrationStatus: String(item.s || '').trim(),
    registrationExpiry: formatAnvisaRegistrationExpiry(item.v),
    source: 'anvisa-open-data',
    sourceLabel: 'Anvisa • dados abertos oficiais',
  };
}

function medicationQueryTokens(value) {
  return normalize(value).match(/[a-z0-9]{3,}/g) || [];
}

async function loadAnvisaShard(prefix, signal) {
  if (anvisaShardCache.has(prefix)) return anvisaShardCache.get(prefix);
  const response = await fetch(`data/medicamentos/${encodeURIComponent(prefix)}.json`, {
    cache: 'force-cache',
    credentials: 'same-origin',
    referrerPolicy: 'no-referrer',
    signal,
  });
  if (response.status === 404) {
    anvisaShardCache.set(prefix, []);
    return [];
  }
  if (!response.ok) throw new Error('Catálogo Anvisa indisponível');
  const payload = await response.json();
  const products = Array.isArray(payload.products) ? payload.products : [];
  anvisaShardCache.set(prefix, products);
  return products;
}

async function searchAnvisaOpenData(term, signal) {
  const tokens = medicationQueryTokens(term);
  if (!tokens.length) return [];
  const rawProducts = await loadAnvisaShard(tokens[0].slice(0, 2), signal);
  const normalizedQuery = normalize(term);
  const matches = rawProducts.filter((product) => {
    const searchable = normalize(`${product.n || ''} ${product.p || ''}`);
    return tokens.every((token) => searchable.includes(token));
  });
  matches.sort((left, right) => {
    const leftActive = normalize(left.s) === 'ativo' ? 1 : 0;
    const rightActive = normalize(right.s) === 'ativo' ? 1 : 0;
    if (leftActive !== rightActive) return rightActive - leftActive;
    const leftStarts =
      normalize(left.n).startsWith(normalizedQuery) || normalize(left.p).startsWith(normalizedQuery)
        ? 1
        : 0;
    const rightStarts =
      normalize(right.n).startsWith(normalizedQuery) ||
      normalize(right.p).startsWith(normalizedQuery)
        ? 1
        : 0;
    if (leftStarts !== rightStarts) return rightStarts - leftStarts;
    return String(left.n).localeCompare(String(right.n), 'pt-BR');
  });
  return matches.slice(0, 30).map(formatAnvisaOpenProduct);
}

function setMedicationProviderStatus(message, state = 'neutral') {
  const badge = $('#medicationProviderStatus');
  if (!badge) return;
  setElementText(badge, message);
  badge.dataset.state = state;
}

async function checkMedicationProvider() {
  try {
    const response = await fetch('data/medicamentos/_meta.json', {
      cache: 'no-cache',
      credentials: 'same-origin',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error('Catálogo indisponível');
    const status = await response.json();
    const count = Number(status.products || 0).toLocaleString('pt-BR');
    setMedicationProviderStatus(`Anvisa oficial • ${count} produtos`, 'success');
  } catch {
    setMedicationProviderStatus('Catálogo Anvisa indisponível nesta abertura', 'warning');
  }
}

async function searchProfessionalMedication() {
  window.clearTimeout(medicationSearchTimer);
  const query = $('#professionalMedicationSearch').value.trim();
  if (query.length < 3) {
    medicationSearchResults = [];
    $('#professionalMedicationResults').innerHTML =
      '<div class="empty-state">Digite pelo menos três letras do nome comercial ou princípio ativo.</div>';
    return;
  }
  const cacheKey = normalize(query);
  if (medicationSearchCache.has(cacheKey)) {
    const cached = medicationSearchCache.get(cacheKey);
    medicationSearchResults = cached.products;
    renderProfessionalMedicationResults(query, cached);
    return;
  }
  therapeuticAbortController?.abort();
  const requestController = new AbortController();
  therapeuticAbortController = requestController;
  $('#professionalMedicationResults').innerHTML =
    '<div class="loading-state">Pesquisando no catálogo oficial e nas apresentações de apoio — nenhum dado do paciente é enviado…</div>';
  const timeout = window.setTimeout(() => requestController.abort(), 25000);
  try {
    const rxNormSearch = navigator.onLine
      ? searchRxNormPresentations(query, requestController.signal)
      : Promise.resolve([]);
    const [anvisaResult, rxResult] = await Promise.allSettled([
      searchAnvisaOpenData(query, requestController.signal),
      rxNormSearch,
    ]);
    window.clearTimeout(timeout);
    if (requestController.signal.aborted || therapeuticAbortController !== requestController)
      return;
    const anvisaProducts = anvisaResult.status === 'fulfilled' ? anvisaResult.value : [];
    const rxProducts = rxResult.status === 'fulfilled' ? rxResult.value : [];
    const products = [...anvisaProducts, ...rxProducts];
    const result = {
      products,
      anvisaAvailable: anvisaResult.status === 'fulfilled',
      anvisaCount: anvisaProducts.length,
      rxCount: rxProducts.length,
    };
    medicationSearchCache.set(cacheKey, result);
    medicationSearchResults = products;
    setMedicationProviderStatus(
      anvisaResult.status === 'fulfilled'
        ? `Anvisa oficial • ${anvisaProducts.length} resultado(s)`
        : 'Catálogo Anvisa temporariamente indisponível',
      anvisaResult.status === 'fulfilled' ? 'success' : 'warning',
    );
    renderProfessionalMedicationResults(query, result);
  } catch (error) {
    window.clearTimeout(timeout);
    if (error.name === 'AbortError' || requestController.signal.aborted) return;
    medicationSearchResults = [];
    $('#professionalMedicationResults').innerHTML =
      '<div class="empty-state">As bases externas não responderam. Nenhum resultado foi inventado; tente novamente.</div>';
  }
}

function renderProfessionalMedicationResults(query, result) {
  const products = result.products || [];
  if (!products.length) {
    $('#professionalMedicationResults').innerHTML =
      `<div class="empty-state">Nenhum medicamento localizado para “${escapeHtml(query)}”. Confira a grafia ou consulte diretamente o Bulário oficial.</div>`;
    return;
  }
  const sourceText = result.anvisaCount
    ? 'Registros brasileiros vindos do arquivo oficial de dados abertos da Anvisa; apresentações RxNorm aparecem separadas como apoio internacional.'
    : result.anvisaAvailable
      ? 'A base oficial não encontrou correspondência; apresentações RxNorm, quando exibidas, são apoio internacional e não comprovam registro brasileiro.'
      : 'A base oficial não pôde ser carregada nesta consulta. Resultados RxNorm não comprovam registro brasileiro.';
  $('#professionalMedicationResults').innerHTML = html`<div class="condition-summary">
      <div>
        <strong>${escapeHtml(query)}</strong
        ><small
          >${products.length} resultado${products.length === 1 ? '' : 's'} • selecione para conferir
          os detalhes</small
        >
      </div>
      <span>BUSCA POR NOME</span>
    </div>
    <div class="drug-reference-list medication-result-list">
      ${products
        .map(
          (product, index) =>
            html`<button class="drug-reference" data-product-index="${index}" type="button">
              <span>${icon('pill')}</span
              ><span
                ><strong>${escapeHtml(product.title)}</strong
                ><small
                  >${escapeHtml(
                    product.manufacturer || product.dosageForm || product.sourceLabel,
                  )}</small
                ></span
              ><em class="source-chip ${product.source === 'anvisa-open-data' ? 'is-official' : ''}"
                >${product.source === 'anvisa-open-data' ? 'ANVISA' : 'RXNORM'}</em
              >${icon('chevron')}
            </button>`,
        )
        .join('')}
    </div>
    <div class="therapeutic-source">
      ${escapeHtml(sourceText)} A busca não preenche dose ou posologia.
    </div>`;
}

function openProfessionalMedicationSearch(term = '') {
  const dialog = $('#therapeuticModal');
  if (!dialog.open) dialog.showModal();
  const input = $('#professionalMedicationSearch');
  input.value = term;
  if (term.trim().length >= 3) void searchProfessionalMedication();
  else window.setTimeout(() => input.focus(), 50);
}

function openMedicationProduct(product) {
  if (!product) return;
  currentMedicationProduct = product;
  const isAnvisa = product.source === 'anvisa-open-data';
  const notProvided = 'Não informado nesta consulta';
  const bularioButton = html`<a
    class="button secondary"
    href="https://consultas.anvisa.gov.br/#/bulario/"
    target="_blank"
    rel="noreferrer"
    >${icon('file')}Consultar bulas na Anvisa</a
  >`;
  const regulatoryFacts = isAnvisa
    ? html`<div>
          <dt>Categoria regulatória</dt>
          <dd>${escapeHtml(product.regulatoryCategory || notProvided)}</dd>
        </div>
        <div>
          <dt>Classe terapêutica</dt>
          <dd>${escapeHtml(product.therapeuticClass || notProvided)}</dd>
        </div>
        <div>
          <dt>Situação do registro</dt>
          <dd>${escapeHtml(product.registrationStatus || notProvided)}</dd>
        </div>
        <div>
          <dt>Vencimento informado</dt>
          <dd>${escapeHtml(product.registrationExpiry || notProvided)}</dd>
        </div>`
    : '';
  $('#medicationInfoContent').innerHTML = html`<article class="drug-result product-detail">
    <header>
      <span>${icon('pill')}</span>
      <div>
        <strong>${escapeHtml(product.title)}</strong
        ><small>${escapeHtml(product.sourceLabel)}</small>
      </div>
    </header>
    <dl class="product-facts">
      <div>
        <dt>Princípio ativo</dt>
        <dd>${escapeHtml(product.activeIngredient || notProvided)}</dd>
      </div>
      <div>
        <dt>Forma farmacêutica</dt>
        <dd>${escapeHtml(product.dosageForm || notProvided)}</dd>
      </div>
      <div>
        <dt>Empresa detentora</dt>
        <dd>
          ${escapeHtml(
            product.manufacturer || (isAnvisa ? notProvided : 'Não disponível no RxNorm'),
          )}
        </dd>
      </div>
      <div>
        <dt>Registro Anvisa</dt>
        <dd>
          ${escapeHtml(
            product.registration || (isAnvisa ? notProvided : 'Não verificado nesta fonte'),
          )}
        </dd>
      </div>
      ${regulatoryFacts}
    </dl>
    <div class="product-safety-note">
      ${icon('alert')}
      <p>
        <strong>Nenhuma posologia será importada.</strong> Ao adicionar, o médico ainda deverá
        preencher quantidade, dose, via, frequência, duração e orientações.
      </p>
    </div>
    <div class="product-actions">
      ${bularioButton}<button class="button primary" data-add-product type="button">
        ${icon('plus')}Adicionar à receita
      </button>
    </div>
    <div class="drug-source">
      <span
        >${isAnvisa
          ? 'Dados regulatórios oficiais. O arquivo aberto não contém os PDFs; confirme a bula vigente no Bulário.'
          : 'Referência internacional; fabricante, registro e bula Anvisa não foram inferidos.'}</span
      >
    </div>
  </article>`;
  $('#medicationInfoModal').showModal();
}

function medicationIsBlank(medication) {
  return ![
    'name',
    'dosageForm',
    'presentation',
    'quantity',
    'dose',
    'route',
    'frequency',
    'instructions',
    'duration',
    'startTime',
    'endTime',
    'doctorNotes',
  ].some((field) => String(medication[field] || '').trim());
}

function addCurrentProductToPrescription() {
  const product = currentMedicationProduct;
  if (!product) return;
  if ($('#professionalRole').value !== 'doctor') {
    showToast(
      'Ação restrita ao médico',
      'A inclusão no receituário está disponível somente no perfil médico.',
      'warning',
    );
    return;
  }
  session.selectedDocuments.add('prescription');
  let medication = session.medications.find(medicationIsBlank);
  if (!medication) {
    medication = createMedication();
    session.medications.push(medication);
  }
  medication.name = product.prescriptionName || product.title;
  medication.dosageForm =
    product.dosageForm && product.dosageForm !== 'forma não informada' ? product.dosageForm : '';
  medication.presentation = product.presentation || '';
  medication.quantity = '';
  medication.dose = '';
  medication.route = '';
  medication.frequency = '';
  medication.instructions = '';
  medication.duration = '';
  medication.startTime = '';
  medication.endTime = '';
  medication.doctorNotes = '';
  renderMedications();
  refreshDocumentSelection();
  scheduleDraftSave(100);
  $('#medicationInfoModal').close();
  $('#therapeuticModal').close();
  $('#prescriptionFields').scrollIntoView({ behavior: 'smooth', block: 'start' });
  showToast(
    'Medicamento adicionado',
    'Preencha manualmente quantidade, dose, via, frequência, duração e orientações.',
    'success',
  );
}

function clearMedicationLookupState({ closeDialogs = false } = {}) {
  therapeuticAbortController?.abort();
  window.clearTimeout(medicationSearchTimer);
  medicationSearchCache.clear();
  anvisaShardCache.clear();
  medicationSearchResults = [];
  currentMedicationProduct = null;
  if ($('#professionalMedicationSearch')) $('#professionalMedicationSearch').value = '';
  if ($('#professionalMedicationResults'))
    $('#professionalMedicationResults').innerHTML =
      '<div class="empty-state">Comece digitando três letras, por exemplo: Losar.</div>';
  if ($('#medicationInfoContent'))
    $('#medicationInfoContent').innerHTML =
      '<div class="empty-state">Selecione um medicamento na busca profissional.</div>';
  if (closeDialogs) {
    if ($('#medicationInfoModal').open) $('#medicationInfoModal').close();
    if ($('#therapeuticModal').open) $('#therapeuticModal').close();
  }
}

function calculateBodyMetrics(event) {
  event.preventDefault();
  if (!event.currentTarget.checkValidity()) {
    event.currentTarget.reportValidity();
    return;
  }
  const weight = Number($('#calcWeight').value);
  const heightCm = Number($('#calcHeight').value);
  const height = heightCm / 100;
  const waist = Number($('#calcWaist').value);
  const age = Number($('#calcAge').value);
  const sex = $('#calcSex').value;
  const bmi = weight / (height * height);
  let bmiLabel = 'Use curvas específicas para idade';
  if (!age || age >= 18) {
    bmiLabel =
      bmi < 18.5
        ? 'Baixo peso'
        : bmi < 25
          ? 'Faixa de referência'
          : bmi < 30
            ? 'Sobrepeso'
            : bmi < 35
              ? 'Obesidade grau I'
              : bmi < 40
                ? 'Obesidade grau II'
                : 'Obesidade grau III';
  }
  const waistHeight = waist > 0 ? waist / heightCm : null;
  const waistLabel =
    waistHeight === null
      ? 'Cintura não informada'
      : waistHeight < 0.5
        ? 'Abaixo de 0,50'
        : waistHeight < 0.6
          ? 'Entre 0,50 e 0,59'
          : 'Igual ou acima de 0,60';
  const adultEstimateAllowed = age >= 18 && sex;
  const sexFactor = sex === 'male' ? 1 : 0;
  const bodyFat = adultEstimateAllowed ? 1.2 * bmi + 0.23 * age - 10.8 * sexFactor - 5.4 : null;
  $('#calculatorResults').innerHTML = html`<div class="result-grid">
    <article class="result-card primary-result">
      <small>Índice de massa corporal</small
      ><strong>${formatFixedClinicalNumber(bmi, 1)}<span>kg/m²</span></strong>
      <p>${escapeHtml(bmiLabel)}</p>
    </article>
    <article class="result-card">
      <small>Relação cintura / altura</small
      ><strong>${waistHeight === null ? '—' : formatFixedClinicalNumber(waistHeight, 2)}</strong>
      <p>${escapeHtml(waistLabel)}</p>
    </article>
    <article class="result-card">
      <small>Gordura corporal estimada</small
      ><strong
        >${bodyFat === null
          ? '—'
          : `${formatFixedClinicalNumber(Math.max(0, bodyFat), 1)}%`}</strong
      >
      <p>
        ${bodyFat === null
          ? 'Informe idade adulta e sexo para estimar'
          : 'Estimativa populacional de Deurenberg'}
      </p>
    </article>
  </div>`;
}

const unitToMg = { mcg: 0.001, mg: 1, g: 1000 };

function formatFixedClinicalNumber(value, decimals) {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

function formatClinicalNumber(value, maximumDecimals) {
  if (!Number.isFinite(value)) return '—';
  const decimals = maximumDecimals ?? (Math.abs(value) < 0.01 ? 6 : Math.abs(value) < 1 ? 4 : 2);
  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: 0,
  }).format(value);
}

function convertMgToUnit(valueMg, unit) {
  return valueMg / unitToMg[unit];
}

function medicationNameForResult() {
  return $('#medCalcName').value.trim() || 'Medicamento não identificado';
}

function renderMedicationCalculation({ title, blocked = false, values, formula, alert = '' }) {
  $('#medicationCalculationResult').innerHTML = html`<article
    class="calculation-output ${blocked ? 'is-blocked' : ''}"
  >
    <header>
      <strong>${escapeHtml(title)} • ${escapeHtml(medicationNameForResult())}</strong
      ><span>${blocked ? 'NÃO UTILIZAR' : 'CÁLCULO CONCLUÍDO'}</span>
    </header>
    <div class="calculation-values">
      ${values
        .map(
          (item) =>
            `<div class="calculation-value"><small>${escapeHtml(item.label)}</small><strong>${escapeHtml(item.value)}</strong></div>`,
        )
        .join('')}
    </div>
    <div class="calculation-formula">
      <strong>Fórmula e substituição dos valores</strong><code>${escapeHtml(formula)}</code>
    </div>
    ${alert
      ? `<div class="calculation-alert">${icon('alert')}<span>${escapeHtml(alert)}</span></div>`
      : ''}
    <div class="double-check-list">
      <span>□ paciente</span><span>□ prescrição original</span><span>□ peso atual</span
      ><span>□ unidade</span><span>□ concentração do rótulo</span><span>□ dose máxima</span
      ><span>□ via</span><span>□ cálculo independente</span>
    </div>
  </article>`;
}

function calculateWeightDose(event) {
  event.preventDefault();
  if (!event.currentTarget.checkValidity()) {
    event.currentTarget.reportValidity();
    return;
  }
  const weight = Number($('#doseWeight').value);
  const dosePerKg = Number($('#dosePerKg').value);
  const doseUnit = $('#dosePerKgUnit').value;
  const regimen = $('#doseRegimen').value;
  const dosesPerDay = Number($('#dosesPerDay').value);
  const availableAmount = Number($('#availableAmount').value);
  const availableUnit = $('#availableAmountUnit').value;
  const availableVolume = Number($('#availableVolume').value);
  const maximumDose = Number($('#maximumDose').value);
  const maximumUnit = $('#maximumDoseUnit').value;

  const prescribedDailyOrDoseMg = dosePerKg * unitToMg[doseUnit] * weight;
  const perDoseMg =
    regimen === 'per-day' ? prescribedDailyOrDoseMg / dosesPerDay : prescribedDailyOrDoseMg;
  const dailyMg = regimen === 'per-day' ? prescribedDailyOrDoseMg : perDoseMg * dosesPerDay;
  const availableMg = availableAmount * unitToMg[availableUnit];
  const concentrationMgMl = availableMg / availableVolume;
  const volumePerDose = perDoseMg / concentrationMgMl;
  const maximumMg = maximumDose > 0 ? maximumDose * unitToMg[maximumUnit] : null;
  const exceedsMaximum = maximumMg !== null && perDoseMg > maximumMg + Number.EPSILON;
  const measurableWarning =
    volumePerDose < 0.001
      ? 'O volume calculado é inferior a 0,001 mL e não é mensurável com dispositivos usuais. Interrompa e confirme concentração/diluição com farmácia e protocolo institucional.'
      : volumePerDose > 1000
        ? 'O volume calculado é excepcionalmente alto. Interrompa e confira todas as unidades e a concentração.'
        : '';
  const maximumWarning = exceedsMaximum
    ? `A dose teórica por tomada excede a dose máxima informada ` +
      `(${formatClinicalNumber(convertMgToUnit(maximumMg, maximumUnit))} ${maximumUnit}). ` +
      'Não administre nem arredonde para o limite sem nova validação da prescrição.'
    : '';
  const doseInSelectedUnit = convertMgToUnit(perDoseMg, doseUnit);
  const dailyInSelectedUnit = convertMgToUnit(dailyMg, doseUnit);
  const regimenText = regimen === 'per-day' ? 'dose/kg/dia ÷ tomadas/dia' : 'dose/kg/tomada';
  const weightDoseFormula =
    `${dosePerKg} ${doseUnit}/kg × ${weight} kg` +
    `${regimen === 'per-day' ? ` ÷ ${dosesPerDay} tomadas` : ''} = ` +
    `${formatClinicalNumber(doseInSelectedUnit)} ${doseUnit}/tomada; ` +
    `concentração = ${availableAmount} ${availableUnit} ÷ ${availableVolume} mL = ` +
    `${formatClinicalNumber(concentrationMgMl, 6)} mg/mL; volume = ` +
    `${formatClinicalNumber(perDoseMg, 6)} mg ÷ ` +
    `${formatClinicalNumber(concentrationMgMl, 6)} mg/mL = ` +
    `${formatClinicalNumber(volumePerDose)} mL. Regime: ${regimenText}.`;

  renderMedicationCalculation({
    title: 'Dose por peso',
    blocked: exceedsMaximum || Boolean(measurableWarning),
    values: [
      {
        label: 'Dose teórica por tomada',
        value: `${formatClinicalNumber(doseInSelectedUnit)} ${doseUnit}`,
      },
      { label: 'Volume teórico por tomada', value: `${formatClinicalNumber(volumePerDose)} mL` },
      {
        label: 'Total teórico em 24 h',
        value: `${formatClinicalNumber(dailyInSelectedUnit)} ${doseUnit}`,
      },
    ],
    formula: weightDoseFormula,
    alert:
      maximumWarning ||
      measurableWarning ||
      'Resultado matemático, não validação clínica. Faça novo cálculo independente antes do preparo ou administração.',
  });
}

function calculateDoseVolume(event) {
  event.preventDefault();
  if (!event.currentTarget.checkValidity()) {
    event.currentTarget.reportValidity();
    return;
  }
  const prescribed = Number($('#directDose').value);
  const prescribedUnit = $('#directDoseUnit').value;
  const available = Number($('#directAvailable').value);
  const availableUnit = $('#directAvailableUnit').value;
  const availableVolume = Number($('#directVolume').value);
  const prescribedMg = prescribed * unitToMg[prescribedUnit];
  const availableMg = available * unitToMg[availableUnit];
  const concentration = availableMg / availableVolume;
  const resultVolume = prescribedMg / concentration;
  const abnormalVolume = resultVolume < 0.001 || resultVolume > 1000;
  const doseVolumeFormula =
    `(${prescribed} ${prescribedUnit} × ${availableVolume} mL) ÷ ` +
    `${available} ${availableUnit}; após converter ambas as massas para mg: ` +
    `(${formatClinicalNumber(prescribedMg, 6)} mg × ${availableVolume} mL) ÷ ` +
    `${formatClinicalNumber(availableMg, 6)} mg = ${formatClinicalNumber(resultVolume)} mL.`;
  renderMedicationCalculation({
    title: 'Conversão de dose para volume',
    blocked: abnormalVolume,
    values: [
      { label: 'Dose prescrita convertida', value: `${formatClinicalNumber(prescribedMg, 6)} mg` },
      { label: 'Concentração calculada', value: `${formatClinicalNumber(concentration, 6)} mg/mL` },
      { label: 'Volume teórico a medir', value: `${formatClinicalNumber(resultVolume)} mL` },
    ],
    formula: doseVolumeFormula,
    alert: abnormalVolume
      ? 'Volume fora de faixa mensurável/plausível para esta ferramenta. Não utilize; confira unidade, apresentação e diluição.'
      : 'Confira se o volume pode ser medido com precisão no dispositivo disponível e realize cálculo independente.',
  });
}

function calculateInfusion(event) {
  event.preventDefault();
  if (!event.currentTarget.checkValidity()) {
    event.currentTarget.reportValidity();
    return;
  }
  const volume = Number($('#infusionVolume').value);
  const time = Number($('#infusionTime').value);
  const timeUnit = $('#infusionTimeUnit').value;
  const factor = Number($('#dripFactor').value) || null;
  const totalMinutes = timeUnit === 'hours' ? time * 60 : time;
  const hours = totalMinutes / 60;
  const rateMlHour = volume / hours;
  const exactDrops = factor ? (volume * factor) / totalMinutes : null;
  const roundedDrops = exactDrops === null ? null : Math.round(exactDrops);
  const implausible = rateMlHour > 5000 || rateMlHour < 0.01;
  const values = [
    { label: 'Velocidade em bomba', value: `${formatClinicalNumber(rateMlHour)} mL/h` },
    { label: 'Tempo total convertido', value: `${formatClinicalNumber(totalMinutes)} min` },
    {
      label: factor ? 'Gotejamento manual' : 'Gotejamento manual',
      value: factor ? `${roundedDrops} gotas/min` : 'Não calculado',
    },
  ];
  const infusionFormula =
    `bomba = ${volume} mL ÷ ${formatClinicalNumber(hours, 6)} h = ` +
    `${formatClinicalNumber(rateMlHour)} mL/h` +
    (factor
      ? `; gotejamento = (${volume} mL × ${factor} gotas/mL) ÷ ` +
        `${formatClinicalNumber(totalMinutes)} min = ` +
        `${formatClinicalNumber(exactDrops, 4)} gotas/min → ${roundedDrops} gotas/min.`
      : '.');
  renderMedicationCalculation({
    title: 'Velocidade de infusão',
    blocked: implausible,
    values,
    formula: infusionFormula,
    alert: implausible
      ? 'Velocidade fora da faixa de plausibilidade desta ferramenta. Não utilize; confira volume e tempo.'
      : factor
        ? 'O arredondamento de gotas foi mostrado separadamente. Confirme o fator impresso no equipo, a política institucional e a adequação da via.'
        : 'Resultado para bomba em mL/h. Confirme limites do dispositivo, via, diluição e protocolo institucional.',
  });
}

function switchMedicationCalculatorTab(tabName) {
  $$('.calc-tabs button').forEach((button) =>
    button.classList.toggle('is-active', button.dataset.calcTab === tabName),
  );
  $$('.calc-form').forEach((form) =>
    form.classList.toggle('is-visible', form.dataset.calcForm === tabName),
  );
  $('#medicationCalculationResult').innerHTML =
    '<div class="empty-state">Preencha a prescrição e confira todas as unidades.</div>';
}
