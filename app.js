/*
 * MedDoc Smart — gerador online de documentos clínicos com processamento local
 * Copyright (c) 2026 Carlos Antonio de Oliveira Piquet.
 * Todos os direitos reservados. Licença proprietária: consulte LICENSE.md.
 *
 * PRIVACIDADE: mantém somente um rascunho clínico no IndexedDB do navegador.
 * Não transmite o documento a um backend. O botão "Novo cliente" apaga o
 * rascunho local antes de iniciar outro atendimento.
 */

'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const setElementText = (targetOrSelector, value, root = document) => {
  const target =
    typeof targetOrSelector === 'string' ? root.querySelector(targetOrSelector) : targetOrSelector;
  if (target) target.textContent = String(value ?? '');
  return target;
};
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
const normalize = (value = '') =>
  String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const todayIso = () => new Date().toLocaleDateString('sv-SE');
const nowLocalInput = () => {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
};
const formatDate = (value) =>
  value ? new Intl.DateTimeFormat('pt-BR').format(new Date(`${value}T12:00:00`)) : '';
const formatLongDate = (value) =>
  value
    ? new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }).format(
        new Date(`${value}T12:00:00`),
      )
    : '____ de __________ de ______';

function makeDocumentId() {
  const random = globalThis.crypto?.getRandomValues
    ? [...globalThis.crypto.getRandomValues(new Uint8Array(4))]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('')
    : Math.random().toString(36).slice(2, 10);
  return `MD-${todayIso().replaceAll('-', '')}-${random.toUpperCase()}`;
}

let session = createEmptySession();
let printPending = false;
let therapeuticAbortController = null;
let medicationSearchResults = [];
let currentMedicationProduct = null;
let medicationSearchTimer = null;
let printedDocuments = new Set();
const medicationSearchCache = new Map();
const anvisaShardCache = new Map();
const draftDatabaseName = 'meddoc-smart-local-v1';
const draftStoreName = 'drafts';
const activeDraftKey = 'active-client';
let draftDatabasePromise = null;
let draftSaveTimer = null;
let draftSaveQueue = Promise.resolve();
let isRestoringDraft = false;
let draftStorageWarningShown = false;
let hasActiveDraft = false;

function createEmptySession() {
  return {
    selectedDocuments: new Set(['exams']),
    selectedExamIds: new Set(),
    customExams: [],
    medications: [createMedication()],
    logoDataUrl: '',
    logoFileName: '',
    previewMarkup: '',
  };
}

function createMedication(overrides = {}) {
  return {
    id: makeDocumentId(),
    name: '',
    dosageForm: '',
    presentation: '',
    quantity: '',
    dose: '',
    route: '',
    frequency: '',
    instructions: '',
    duration: '',
    startTime: '',
    endTime: '',
    doctorNotes: '',
    ...overrides,
  };
}

function setDraftStatus(message, state = 'saved') {
  const status = $('#draftSaveStatus');
  if (!status) return;
  setElementText(status, message);
  status.dataset.state = state;
}

function warnIfRunningFromFile() {
  if (location.protocol !== 'file:') return;
  setDraftStatus('Use a URL publicada do MedDoc Smart', 'error');
  showToast(
    'Abra o endereço online',
    'Este arquivo isolado não consegue carregar o catálogo. Use a URL HTTPS publicada no GitHub Pages.',
    'warning',
  );
}

function openDraftDatabase() {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('IndexedDB indisponível'));
  if (!draftDatabasePromise) {
    draftDatabasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(draftDatabaseName, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(draftStoreName))
          database.createObjectStore(draftStoreName);
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => database.close();
        resolve(database);
      };
      request.onerror = () => reject(request.error || new Error('Falha ao abrir IndexedDB'));
      request.onblocked = () => reject(new Error('IndexedDB bloqueado por outra aba'));
    });
  }
  return draftDatabasePromise;
}

async function readActiveDraft() {
  const database = await openDraftDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(draftStoreName, 'readonly');
    const request = transaction.objectStore(draftStoreName).get(activeDraftKey);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error('Falha ao ler rascunho'));
  });
}

async function writeActiveDraft(payload) {
  const database = await openDraftDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(draftStoreName, 'readwrite');
    transaction.objectStore(draftStoreName).put(payload, activeDraftKey);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Falha ao salvar rascunho'));
    transaction.onabort = () => reject(transaction.error || new Error('Salvamento cancelado'));
  });
}

async function clearDraftStorage() {
  window.clearTimeout(draftSaveTimer);
  draftSaveTimer = null;
  await draftSaveQueue.catch(() => {});
  if (!('indexedDB' in globalThis)) return;
  const database = await openDraftDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(draftStoreName, 'readwrite');
    transaction.objectStore(draftStoreName).clear();
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Falha ao apagar rascunho'));
    transaction.onabort = () => reject(transaction.error || new Error('Exclusão cancelada'));
  });
}

function captureDraft() {
  const fields = {};
  $$('input[id], select[id], textarea[id]', $('#generatorForm')).forEach((field) => {
    if (field.type === 'file') return;
    fields[field.id] = field.type === 'checkbox' ? field.checked : field.value;
  });
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    fields,
    session: {
      selectedDocuments: [...session.selectedDocuments],
      selectedExamIds: [...session.selectedExamIds],
      customExams: [...session.customExams],
      medications: session.medications.map((medication) => ({ ...medication })),
      logoDataUrl: session.logoDataUrl,
      logoFileName: session.logoFileName,
    },
  };
}

function reportDraftStorageError() {
  setDraftStatus('Falha no salvamento local', 'error');
  if (draftStorageWarningShown) return;
  draftStorageWarningShown = true;
  showToast(
    'Rascunho local indisponível',
    'Não feche a página até verificar as permissões e o armazenamento deste navegador.',
    'warning',
  );
}

function saveActiveDraft() {
  if (isRestoringDraft || !hasActiveDraft) return Promise.resolve();
  window.clearTimeout(draftSaveTimer);
  draftSaveTimer = null;
  const payload = captureDraft();
  draftSaveQueue = draftSaveQueue
    .catch(() => {})
    .then(async () => {
      try {
        await writeActiveDraft(payload);
        const time = new Intl.DateTimeFormat('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(payload.savedAt));
        setDraftStatus(`Salvo neste dispositivo às ${time}`, 'saved');
      } catch {
        reportDraftStorageError();
      }
    });
  return draftSaveQueue;
}

function scheduleDraftSave(delay = 350) {
  if (isRestoringDraft) return;
  hasActiveDraft = true;
  window.clearTimeout(draftSaveTimer);
  setDraftStatus('Salvando alterações…', 'pending');
  draftSaveTimer = window.setTimeout(() => void saveActiveDraft(), delay);
}

function applyStoredDraft(draft) {
  if (!draft?.fields || !draft?.session) return false;
  isRestoringDraft = true;
  Object.entries(draft.fields).forEach(([id, value]) => {
    const field = document.getElementById(id);
    if (!field || field.type === 'file') return;
    if (field.type === 'checkbox') field.checked = Boolean(value);
    else field.value = String(value ?? '');
  });
  const storedDocuments = Array.isArray(draft.session.selectedDocuments)
    ? draft.session.selectedDocuments.filter((type) => documentOrder.includes(type))
    : [];
  const storedExams = Array.isArray(draft.session.selectedExamIds)
    ? draft.session.selectedExamIds.filter((id) => examCatalog.some((exam) => exam.id === id))
    : [];
  const storedMedications = Array.isArray(draft.session.medications)
    ? draft.session.medications.filter((item) => item && typeof item === 'object')
    : [];
  const storedLogo =
    typeof draft.session.logoDataUrl === 'string' &&
    draft.session.logoDataUrl.startsWith('data:image/') &&
    draft.session.logoDataUrl.length <= 3 * 1024 * 1024
      ? draft.session.logoDataUrl
      : '';
  session = {
    selectedDocuments: new Set(storedDocuments.length ? storedDocuments : ['exams']),
    selectedExamIds: new Set(storedExams),
    customExams: Array.isArray(draft.session.customExams)
      ? draft.session.customExams.map(String)
      : [],
    medications: storedMedications.length
      ? storedMedications.map((item) =>
          createMedication({
            id: item.id || makeDocumentId(),
            name: String(item.name || ''),
            dosageForm: String(item.dosageForm || ''),
            presentation: String(item.presentation || ''),
            quantity: String(item.quantity || ''),
            dose: String(item.dose || ''),
            route: String(item.route || ''),
            frequency: String(item.frequency || ''),
            instructions: String(item.instructions || ''),
            duration: String(item.duration || ''),
            startTime: String(item.startTime || ''),
            endTime: String(item.endTime || ''),
            doctorNotes: String(item.doctorNotes || ''),
          }),
        )
      : [createMedication()],
    logoDataUrl: storedLogo,
    logoFileName: typeof draft.session.logoFileName === 'string' ? draft.session.logoFileName : '',
    previewMarkup: '',
  };
  $('#cidField').hidden = !$('#includeCid').checked;
  $('#cidConsentField').hidden = !$('#includeCid').checked;
  refreshCertificateFields();
  applyProfessionalRole();
  renderExamCatalog();
  renderSelectedExams();
  renderMedications();
  refreshDocumentSelection();
  setElementText(
    '#logoFileName',
    session.logoDataUrl
      ? `${session.logoFileName || 'Logotipo'} • restaurado do dispositivo`
      : 'PNG, JPG ou WebP • até 2 MB',
  );
  updateValidationSummary();
  hasActiveDraft = true;
  isRestoringDraft = false;
  return true;
}

async function restoreActiveDraft() {
  try {
    const draft = await readActiveDraft();
    if (!draft || !applyStoredDraft(draft)) {
      setDraftStatus('Novo rascunho • salvamento automático', 'ready');
      return false;
    }
    const savedTime = draft.savedAt
      ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(
          new Date(draft.savedAt),
        )
      : '';
    setDraftStatus(
      savedTime ? `Rascunho restaurado de ${savedTime}` : 'Rascunho restaurado',
      'saved',
    );
    showToast('Rascunho restaurado', 'O atendimento anterior foi recuperado deste dispositivo.');
    return true;
  } catch {
    reportDraftStorageError();
    return false;
  } finally {
    isRestoringDraft = false;
  }
}

function showToast(title, message, type = 'success') {
  const toast = document.createElement('article');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span>${icon(type === 'warning' ? 'alert' : 'check')}</span><div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(message)}</p></div>`;
  $('#toastRegion').append(toast);
  window.setTimeout(() => {
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 220);
  }, 4200);
}

function setInitialFieldValues() {
  $('#issueDate').value = todayIso();
  $('#certificateStart').value = todayIso();
  $('#nursingDateTime').value = nowLocalInput();
  $('#documentId').value = makeDocumentId();
}

function refreshCertificateFields() {
  const mode = $('#certificateType').value;
  $$('[data-certificate-modes]').forEach((field) => {
    field.hidden = !field.dataset.certificateModes.split(' ').includes(mode);
  });
}

function refreshDocumentSelection() {
  $$('.document-option').forEach((option) => {
    const selected = session.selectedDocuments.has(option.dataset.document);
    option.classList.toggle('is-active', selected);
    option.setAttribute('aria-pressed', String(selected));
  });
  $$('.document-fields').forEach((section) =>
    section.classList.toggle('is-visible', session.selectedDocuments.has(section.dataset.fields)),
  );
  const count = session.selectedDocuments.size;
  setElementText(
    '#sessionDocumentTitle',
    `${count} documento${count === 1 ? '' : 's'} selecionado${count === 1 ? '' : 's'}`,
  );
  if (session.selectedDocuments.has('prescription') && !session.medications.length) addMedication();
  updateValidationSummary();
}

function toggleDocument(documentType) {
  const button = $(`.document-option[data-document="${documentType}"]`);
  if (!button || button.disabled) return;
  if (session.selectedDocuments.has(documentType)) {
    if (session.selectedDocuments.size === 1) {
      showToast(
        'Mantenha ao menos um documento',
        'Selecione outro tipo antes de remover este.',
        'warning',
      );
      return;
    }
    session.selectedDocuments.delete(documentType);
  } else session.selectedDocuments.add(documentType);
  refreshDocumentSelection();
  scheduleDraftSave();
}

function applyProfessionalRole() {
  const role = $('#professionalRole').value;
  const isNursing = role === 'nurse' || role === 'technician';
  setElementText('#registryLabel', isNursing ? 'COREN *' : 'CRM *');
  $('#professionalSpecialty').placeholder =
    role === 'technician'
      ? 'Ex.: Técnico de enfermagem'
      : role === 'nurse'
        ? 'Ex.: Enfermagem domiciliar'
        : 'Ex.: Clínica Médica';
  $$('.document-option').forEach((button) => {
    const allowed = button.dataset.roles.split(',').includes(role);
    button.disabled = !allowed;
    button.title = allowed
      ? ''
      : 'Documento indisponível para a categoria profissional selecionada';
  });
  [...session.selectedDocuments].forEach((documentType) => {
    const option = $(`.document-option[data-document="${documentType}"]`);
    if (option?.disabled) session.selectedDocuments.delete(documentType);
  });
  if (!session.selectedDocuments.size)
    session.selectedDocuments.add(role === 'doctor' ? 'exams' : 'nursing');

  const evolutionOption = $('#nursingType option[value="evolution"]');
  evolutionOption.disabled = role !== 'nurse';
  if (role === 'technician' && $('#nursingType').value === 'evolution')
    $('#nursingType').value = 'annotation';
  $('#nursingPermission').innerHTML =
    role === 'technician'
      ? html`<strong>Perfil técnico:</strong> disponível para anotação de enfermagem e relatório do
          atendimento. Evolução, diagnóstico e prescrição de enfermagem permanecem bloqueados.`
      : html`<strong>Perfil enfermeiro:</strong> anotação, evolução e relatório estão disponíveis. O
          conteúdo deve refletir avaliação e competência profissional.`;
  refreshDocumentSelection();
}

function renderExamCatalog(query = '') {
  const needle = normalize(query);
  const exams = examCatalog.filter((exam) =>
    normalize(`${exam.name} ${exam.category}`).includes(needle),
  );
  $('#examCatalog').innerHTML =
    exams
      .map((exam) => {
        const selected = session.selectedExamIds.has(exam.id);
        return html`<button
          class="exam-chip ${selected ? 'is-selected' : ''}"
          data-exam-id="${exam.id}"
          type="button"
        >
          <span>${icon('check')}</span
          ><span
            ><strong>${escapeHtml(exam.name)}</strong
            ><small>${escapeHtml(exam.category)}</small></span
          >
        </button>`;
      })
      .join('') || '<div class="empty-state">Nenhum exame encontrado.</div>';
}

function renderSelectedExams() {
  const selected = examCatalog.filter((exam) => session.selectedExamIds.has(exam.id));
  const all = [
    ...selected.map((exam) => ({ key: exam.id, name: exam.name, custom: false })),
    ...session.customExams.map((name, index) => ({ key: String(index), name, custom: true })),
  ];
  $('#selectedExamList').innerHTML = all.length
    ? all
        .map(
          (item) =>
            html`<span class="selected-item"
              >${escapeHtml(item.name)}<button
                data-remove-exam="${item.key}"
                data-custom="${item.custom}"
                type="button"
                aria-label="Remover ${escapeHtml(item.name)}"
              >
                ${icon('x')}
              </button></span
            >`,
        )
        .join('')
    : '<span class="empty-inline">Nenhum exame selecionado.</span>';
  setElementText('#examCount', `${all.length} selecionado${all.length === 1 ? '' : 's'}`);
  renderExamCatalog($('#examSearch').value);
  updateValidationSummary();
}

function toggleExam(examId) {
  if (session.selectedExamIds.has(examId)) session.selectedExamIds.delete(examId);
  else session.selectedExamIds.add(examId);
  renderSelectedExams();
  scheduleDraftSave();
}

function applyExamPreset(presetId) {
  const preset = examPresets[presetId];
  if (!preset) return;
  preset.ids.forEach((id) => session.selectedExamIds.add(id));
  $('#examPresetNotice').hidden = false;
  $('#examPresetNotice').innerHTML =
    `<strong>${escapeHtml(preset.label)}:</strong> ${escapeHtml(preset.note)}`;
  renderSelectedExams();
  scheduleDraftSave();
  showToast(
    'Conjunto aplicado para revisão',
    `${preset.ids.length} exames foram incluídos. Remova ou acrescente conforme a indicação.`,
    'success',
  );
}

function addCustomExam() {
  const value = $('#customExamInput').value.trim();
  if (!value) return;
  if (!session.customExams.some((item) => normalize(item) === normalize(value)))
    session.customExams.push(value);
  $('#customExamInput').value = '';
  renderSelectedExams();
  scheduleDraftSave();
}

function addMedication(medication = {}) {
  session.medications.push(createMedication(medication));
  renderMedications();
  scheduleDraftSave();
}

function renderMedications() {
  const list = $('#medicationList');
  list.innerHTML = '';
  session.medications.forEach((medication, index) => {
    const fragment = $('#medicationTemplate').content.cloneNode(true);
    const card = $('.medication-card', fragment);
    card.dataset.medicationId = medication.id;
    setElementText($('.med-number', card), String(index + 1));
    $$('[data-med-field]', card).forEach((field) => {
      field.value = medication[field.dataset.medField] || '';
      field.addEventListener('input', () => {
        medication[field.dataset.medField] = field.value;
        updateValidationSummary();
      });
    });
    $('.remove-medication', card).addEventListener('click', () => {
      session.medications = session.medications.filter((item) => item.id !== medication.id);
      if (!session.medications.length) session.medications.push(createMedication());
      renderMedications();
      updateValidationSummary();
      scheduleDraftSave();
    });
    $('.med-info-button', card).addEventListener('click', () =>
      openProfessionalMedicationSearch(medication.name),
    );
    list.append(fragment);
  });
}

function validateDocument(markInvalid = false) {
  const common = [
    {
      label: 'Profissional identificado',
      ok: Boolean(
        $('#professionalName').value.trim() &&
          $('#professionalRegistry').value.trim() &&
          $('#professionalState').value,
      ),
      fields: ['#professionalName', '#professionalRegistry', '#professionalState'],
    },
    {
      label: 'Contato e endereço profissional',
      ok: Boolean($('#clinicContact').value.trim() && $('#professionalAddress').value.trim()),
      fields: ['#clinicContact', '#professionalAddress'],
    },
    {
      label: 'Paciente identificado',
      ok: Boolean($('#patientName').value.trim()),
      fields: ['#patientName'],
    },
    {
      label: 'Emissão preenchida',
      ok: Boolean($('#issueCity').value.trim() && $('#issueDate').value),
      fields: ['#issueCity', '#issueDate'],
    },
  ];
  const contentChecks = [];
  if (session.selectedDocuments.has('exams')) {
    contentChecks.push({
      label: 'Pedido: exames selecionados',
      ok: session.selectedExamIds.size + session.customExams.length > 0,
      fields: ['#examSearch'],
    });
    contentChecks.push({
      label: 'Pedido: indicação clínica',
      ok: $('#examIndication').value.trim().length >= 3,
      fields: ['#examIndication'],
    });
  }
  if (session.selectedDocuments.has('prescription')) {
    const filled = session.medications.filter(
      (med) =>
        med.name ||
        med.dosageForm ||
        med.presentation ||
        med.quantity ||
        med.dose ||
        med.route ||
        med.frequency ||
        med.instructions ||
        med.duration ||
        med.startTime ||
        med.endTime ||
        med.doctorNotes,
    );
    const complete =
      filled.length > 0 &&
      filled.every((med) => {
        const completeTimeRange =
          (!med.startTime && !med.endTime) || Boolean(med.startTime && med.endTime);
        return (
          med.name.trim() &&
          med.dosageForm.trim() &&
          med.presentation.trim() &&
          med.quantity.trim() &&
          med.dose.trim() &&
          med.route.trim() &&
          med.frequency.trim() &&
          med.instructions.trim() &&
          med.duration.trim() &&
          completeTimeRange
        );
      });
    contentChecks.push({
      label: 'Receita: medicamento, dose, via, frequência e duração completos',
      ok: complete,
      fields: ['#medicationList'],
    });
  }
  if (session.selectedDocuments.has('certificate')) {
    const certificateType = $('#certificateType').value;
    const hasRequiredPeriod =
      certificateType === 'fitness' ||
      Boolean(
        $('#certificateStart').value &&
          (certificateType !== 'leave' || Number($('#certificateDays').value) > 0),
      );
    const cidOk =
      !$('#includeCid').checked || ($('#certificateCid').value.trim() && $('#cidConsent').checked);
    contentChecks.push({
      label: 'Atestado: tipo e período',
      ok: Boolean(certificateType && hasRequiredPeriod),
      fields: ['#certificateStart', '#certificateDays'],
    });
    contentChecks.push({
      label: 'Atestado: CID autorizado',
      ok: Boolean(cidOk),
      fields: ['#certificateCid', '#cidConsent'],
    });
  }
  if (session.selectedDocuments.has('nursing')) {
    const typeAllowed = !(
      $('#professionalRole').value === 'technician' && $('#nursingType').value === 'evolution'
    );
    contentChecks.push({
      label: 'Enfermagem: registro completo',
      ok: $('#nursingText').value.trim().length >= 20 && typeAllowed,
      fields: ['#nursingText'],
    });
  }
  if (session.selectedDocuments.has('custom'))
    contentChecks.push({
      label: 'Documento livre: conteúdo completo',
      ok: $('#customTitle').value.trim().length >= 3 && $('#customBody').value.trim().length >= 20,
      fields: ['#customTitle', '#customBody'],
    });
  const roleAllowed = [...session.selectedDocuments].every((documentType) =>
    $(`.document-option[data-document="${documentType}"]`)
      ?.dataset.roles.split(',')
      .includes($('#professionalRole').value),
  );
  const checks = [
    ...common,
    ...contentChecks,
    {
      label: 'Categoria compatível com o pacote',
      ok: Boolean(roleAllowed),
      fields: ['#professionalRole'],
    },
  ];
  if (markInvalid) {
    $$('input, select, textarea, #medicationList').forEach((field) =>
      field.classList.remove('is-invalid'),
    );
    checks
      .filter((check) => !check.ok)
      .flatMap((check) => check.fields)
      .forEach((selector) => $(selector)?.classList.add('is-invalid'));
  }
  return checks;
}

function updateValidationSummary() {
  const checks = validateDocument(false);
  const complete = checks.filter((check) => check.ok).length;
  const percent = Math.round((complete / checks.length) * 100);
  setElementText('#completionPercent', `${percent}%`);
  $('#completionBar').style.width = `${percent}%`;
  $('#validationList').innerHTML = checks
    .map(
      (check) =>
        `<div class="validation-item ${check.ok ? 'is-complete' : ''}"><span>${icon(check.ok ? 'check' : 'clock')}</span>${escapeHtml(check.label)}</div>`,
    )
    .join('');
}

function professionalTitle() {
  const role = $('#professionalRole').value;
  return role === 'doctor' ? 'CRM' : 'COREN';
}

function buildPaperMarkup(documentType) {
  const professionalName = $('#professionalName').value.trim();
  const registry = `${professionalTitle()}-${$('#professionalState').value} ${$('#professionalRegistry').value.trim()}`;
  const specialty = $('#professionalSpecialty').value.trim();
  const rqe = $('#professionalRqe').value.trim();
  const clinic = $('#clinicName').value.trim();
  const clinicContact = $('#clinicContact').value.trim();
  const professionalAddress = $('#professionalAddress').value.trim();
  const patient = $('#patientName').value.trim();
  const patientDocument = $('#patientDocument').value.trim();
  const patientBirth = formatDate($('#patientBirth').value);
  const documentId = `${$('#documentId').value}-${documentSuffixes[documentType]}`;
  const certificateTitles = {
    leave: 'Atestado médico',
    attendance: 'Declaração de comparecimento',
    fitness: 'Atestado de aptidão',
  };
  const typeTitle =
    documentType === 'nursing'
      ? $('#nursingType').selectedOptions[0].textContent
      : documentType === 'custom'
        ? $('#customTitle').value.trim()
        : documentType === 'certificate'
          ? certificateTitles[$('#certificateType').value]
          : documentTitles[documentType];
  const hasLogo = Boolean(session.logoDataUrl);
  const logo = hasLogo
    ? `<div class="paper-logo"><img src="${session.logoDataUrl}" alt="Logotipo"></div>`
    : '';
  const identityLine = clinic ? `${professionalName} • ${registry}` : registry;
  const header = html`<header class="paper-header${hasLogo ? '' : ' without-logo'}">
    ${logo}
    <div class="paper-professional">
      <strong>${escapeHtml(clinic || professionalName)}</strong
      ><span
        >${escapeHtml(identityLine)}${specialty ? ` • ${escapeHtml(specialty)}` : ''}${rqe
          ? ` • RQE ${escapeHtml(rqe)}`
          : ''}</span
      >${clinicContact ? `<span>${escapeHtml(clinicContact)}</span>` : ''}${professionalAddress
        ? `<span>${escapeHtml(professionalAddress)}</span>`
        : ''}
    </div>
    <div class="paper-type">
      <strong>${escapeHtml(typeTitle)}</strong><span>${escapeHtml(documentId)}</span>
    </div>
  </header>`;
  const patientFields = [
    `<div><small>Paciente</small><strong>${escapeHtml(patient)}</strong></div>`,
    patientDocument
      ? `<div><small>Documento</small><strong>${escapeHtml(patientDocument)}</strong></div>`
      : '',
    patientBirth
      ? `<div><small>Nascimento</small><strong>${escapeHtml(patientBirth)}</strong></div>`
      : '',
  ].filter(Boolean);
  const patientStrip = `<section class="paper-patient" data-columns="${patientFields.length}">${patientFields.join('')}</section>`;
  let body = '';
  if (documentType === 'exams') {
    const selected = examCatalog
      .filter((exam) => session.selectedExamIds.has(exam.id))
      .map((exam) => exam.name)
      .concat(session.customExams)
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    body = html`${$('#examIndication').value.trim()
        ? `<div class="paper-note"><strong>Indicação clínica:</strong> ${escapeHtml($('#examIndication').value.trim())}</div>`
        : ''}
      <h2>Exames solicitados</h2>
      <ol class="paper-exam-list">
        ${selected.map((exam) => `<li>${escapeHtml(exam)}</li>`).join('')}
      </ol>
      ${$('#examNotes').value.trim()
        ? `<div class="paper-note"><strong>Orientações:</strong> ${escapeHtml($('#examNotes').value.trim())}</div>`
        : ''}`;
  }
  if (documentType === 'prescription') {
    const meds = session.medications.filter((med) => med.name.trim());
    const medicationMarkup = meds
      .map((med, index) => {
        const timeRange =
          med.startTime && med.endTime
            ? `<p><strong>Faixa de horário:</strong> das ${escapeHtml(med.startTime)} às ${escapeHtml(med.endTime)}</p>`
            : '';
        const medicalNote = med.doctorNotes.trim()
          ? `<p class="paper-medical-note"><strong>Observação do médico:</strong> ${escapeHtml(med.doctorNotes.trim())}</p>`
          : '';
        return html`<section class="paper-medication">
          <strong>${index + 1}. ${escapeHtml(med.name)} — ${escapeHtml(med.presentation)}</strong>
          <p>
            <strong>Forma:</strong> ${escapeHtml(med.dosageForm)} •
            <strong>Quantidade:</strong> ${escapeHtml(med.quantity)}
          </p>
          <p>
            <strong>Dose:</strong> ${escapeHtml(med.dose)} • <strong>Via:</strong> ${escapeHtml(
              med.route,
            )}
            • <strong>Frequência:</strong> ${escapeHtml(med.frequency)}
          </p>
          <p><strong>Duração:</strong> ${escapeHtml(med.duration)}</p>
          <p><strong>Orientações de uso:</strong> ${escapeHtml(med.instructions)}</p>
          ${timeRange}${medicalNote}
        </section>`;
      })
      .join('');
    body = html`<h2>${escapeHtml($('#prescriptionType').value)}</h2>
      ${medicationMarkup}${$('#prescriptionValidity').value.trim()
        ? `<div class="paper-note"><strong>Validade / uso:</strong> ${escapeHtml($('#prescriptionValidity').value.trim())}</div>`
        : ''}${$('#prescriptionNotes').value.trim()
        ? `<div class="paper-note"><strong>Orientações gerais:</strong> ${escapeHtml($('#prescriptionNotes').value.trim())}</div>`
        : ''}`;
  }
  if (documentType === 'certificate') body = buildCertificateBody(patient);
  if (documentType === 'nursing') {
    const dateTimeValue = $('#nursingDateTime').value;
    const dateTime = dateTimeValue
      ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(
          new Date(dateTimeValue),
        )
      : '';
    body = html`<h2>${escapeHtml($('#nursingType').selectedOptions[0].textContent)}</h2>
      <div class="paper-note">
        <strong>Atendimento:</strong> ${escapeHtml(dateTime)} •
        ${escapeHtml($('#nursingLocation').value)}
      </div>
      <div class="paper-nursing">${escapeHtml($('#nursingText').value.trim())}</div>`;
  }
  if (documentType === 'custom')
    body = `<h2>${escapeHtml($('#customTitle').value.trim())}</h2><div class="paper-nursing">${escapeHtml($('#customBody').value.trim())}</div>`;
  const issue = `<p style="margin-top:10mm;text-align:right">${escapeHtml($('#issueCity').value.trim())}, ${formatLongDate($('#issueDate').value)}.</p>`;
  const certificateDetails =
    documentType === 'certificate'
      ? html`${rqe ? `<span>RQE nº ${escapeHtml(rqe)}</span>` : ''}${clinicContact
            ? `<span>Telefone/e-mail: ${escapeHtml(clinicContact)}</span>`
            : ''}${professionalAddress
            ? `<span>Endereço: ${escapeHtml(professionalAddress)}</span>`
            : ''}<span>Assinatura e carimbo</span>`
      : '';
  const signature = html`<section class="paper-signature">
    <div>
      <small
        >Identificador: ${escapeHtml(documentId)}<br />Documento gerado localmente; valide a
        assinatura conforme o uso aplicável.</small
      >
    </div>
    <div>
      <strong
        >${escapeHtml(
          documentType === 'certificate' ? `Dr.(a) ${professionalName}` : professionalName,
        )}</strong
      ><span
        >${escapeHtml(registry)}${specialty && documentType !== 'certificate'
          ? ` • ${escapeHtml(specialty)}`
          : ''}</span
      >${certificateDetails}
    </div>
  </section>`;
  const footerNote = $('#footerNote').value.trim();
  const footer = `<footer class="paper-footer">MedDoc Smart • Desenvolvido por Carlos Antonio de Oliveira Piquet${footerNote ? ` • ${escapeHtml(footerNote)}` : ''}</footer>`;
  return html`<article class="document-paper" data-preview-document="${documentType}">
    ${header}${patientStrip}${body}${issue}${signature}${footer}
  </article>`;
}

const numberUnits = [
  'zero',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
];
const numberTeens = [
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];
const numberTens = [
  '',
  '',
  'vinte',
  'trinta',
  'quarenta',
  'cinquenta',
  'sessenta',
  'setenta',
  'oitenta',
  'noventa',
];
const numberHundreds = [
  '',
  'cento',
  'duzentos',
  'trezentos',
  'quatrocentos',
  'quinhentos',
  'seiscentos',
  'setecentos',
  'oitocentos',
  'novecentos',
];

function numberToPortuguese(value) {
  const number = Math.max(0, Math.min(999, Math.trunc(Number(value) || 0)));
  if (number < 10) return numberUnits[number];
  if (number < 20) return numberTeens[number - 10];
  if (number < 100)
    return `${numberTens[Math.floor(number / 10)]}${number % 10 ? ` e ${numberUnits[number % 10]}` : ''}`;
  if (number === 100) return 'cem';
  const remainder = number % 100;
  return `${numberHundreds[Math.floor(number / 100)]}${remainder ? ` e ${numberToPortuguese(remainder)}` : ''}`;
}

function buildCertificateBody(patient) {
  const type = $('#certificateType').value;
  const start = formatDate($('#certificateStart').value) || '____/____/______';
  const days = Math.max(1, Number($('#certificateDays').value) || 1);
  const daysInWords = numberToPortuguese(days);
  const activity = $('#certificateActivity').value;
  const cpf = $('#patientDocument').value.trim();
  const time = $('#certificateTime').value;
  const period = $('#certificatePeriod').value.trim();
  let text;
  const person = `o(a) Sr.(a) ${patient}${cpf ? `, CPF nº ${cpf},` : ','}`;
  if (type === 'attendance')
    text = `Declaro, para os devidos fins, que ${person} compareceu a avaliação médica em ${start}${period ? `, no período ${period}` : time ? `, às ${time}` : ''}.`;
  else if (type === 'fitness')
    text = `Atesto, para os devidos fins, que ${person} foi submetido(a) a avaliação médica nesta data, conforme finalidade e observações registradas neste documento.`;
  else
    text =
      `Atesto, para os devidos fins, que ${person} foi submetido(a) a avaliação médica ` +
      `nesta data e necessita permanecer afastado(a) de suas atividades ${activity} pelo ` +
      `período de ${days} (${daysInWords}) dia${days === 1 ? '' : 's'}, a contar de ` +
      `${start}, para recuperação de sua saúde.`;
  const hasAuthorizedCid =
    $('#includeCid').checked && $('#certificateCid').value.trim() && $('#cidConsent').checked;
  const cid = hasAuthorizedCid
    ? html`<p>
          <strong>Diagnóstico/CID:</strong>
          ${escapeHtml($('#certificateCid').value.trim())}
        </p>
        <p>
          Declaro que a inclusão do diagnóstico e/ou código CID foi expressamente autorizada pelo(a)
          paciente ou por seu representante legal.
        </p>`
    : '';
  const notes = $('#certificateNotes').value.trim()
    ? `<p>${escapeHtml($('#certificateNotes').value.trim())}</p>`
    : '';
  return `<div class="paper-certificate"><p>${escapeHtml(text)}</p>${notes}${cid}</div>`;
}

function openPreview() {
  const checks = validateDocument(true);
  const missing = checks.filter((check) => !check.ok);
  if (missing.length) {
    showToast(
      'Revise os campos destacados',
      missing.map((item) => item.label).join(' • '),
      'warning',
    );
    const firstInvalid = $('.is-invalid');
    firstInvalid?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    firstInvalid?.focus({ preventScroll: true });
    return;
  }
  const orderedDocuments = documentOrder.filter((documentType) =>
    session.selectedDocuments.has(documentType),
  );
  session.previewMarkup = orderedDocuments
    .map((documentType) => buildPaperMarkup(documentType))
    .join('');
  $('#documentPaper').innerHTML = session.previewMarkup;
  $('#previewChecks').innerHTML = [
    [
      'Identificação profissional',
      `${$('#professionalName').value.trim()} • ${professionalTitle()} conferido`,
      true,
    ],
    ['Paciente', $('#patientName').value.trim(), true],
    [
      'Pacote documental',
      `${orderedDocuments.length} documento${orderedDocuments.length === 1 ? '' : 's'} em páginas separadas`,
      true,
    ],
    ['Conteúdo clínico', 'Preenchido e pronto para revisão humana', true],
    ['Assinatura e validade', 'Confirme os requisitos antes do uso', false],
  ]
    .map(
      (item) =>
        html`<article class="preview-check">
          <span class="${item[2] ? '' : 'warning'}">${icon(item[2] ? 'check' : 'alert')}</span>
          <div>
            <strong>${escapeHtml(item[0])}</strong>
            <p>${escapeHtml(item[1])}</p>
          </div>
        </article>`,
    )
    .join('');
  $('#previewStatus').classList.remove('warning');
  $('#previewStatus').innerHTML = `${icon('check')}Pronto para exportar`;
  setElementText(
    '#previewRetentionNotice',
    session.selectedDocuments.has('prescription')
      ? 'Ao fechar a impressão, medicamentos e orientações da receita serão apagados; os demais dados serão mantidos.'
      : 'Os dados permanecem disponíveis até iniciar um novo cliente.',
  );
  $('#previewModal').showModal();
}

async function exportPdf() {
  if (!session.previewMarkup) return;
  await saveActiveDraft();
  $('#printArea').innerHTML = session.previewMarkup;
  document.body.classList.add('is-printing');
  printedDocuments = new Set(session.selectedDocuments);
  printPending = true;
  window.setTimeout(() => window.print(), 80);
}

async function clearPrescriptionAfterExport() {
  session.medications = [createMedication()];
  $('#prescriptionValidity').value = '';
  $('#prescriptionNotes').value = '';
  session.previewMarkup = '';
  $('#documentPaper').replaceChildren();
  if ($('#previewModal').open) $('#previewModal').close();
  renderMedications();
  clearMedicationLookupState({ closeDialogs: true });
  updateValidationSummary();
  hasActiveDraft = true;
  await saveActiveDraft();
}

async function purgeSession({ notify = false, closeDialogs = true } = {}) {
  try {
    await clearDraftStorage();
  } catch {
    reportDraftStorageError();
    showToast(
      'Não foi possível iniciar outro cliente',
      'O rascunho local não foi apagado. Verifique o navegador e tente novamente.',
      'warning',
    );
    return false;
  }
  clearMedicationLookupState({ closeDialogs: true });
  session.logoDataUrl = '';
  session.logoFileName = '';
  session.selectedExamIds.clear();
  session.customExams.length = 0;
  session.medications.length = 0;
  session.previewMarkup = '';
  $('#generatorForm').reset();
  $('#logoInput').value = '';
  setElementText('#logoFileName', 'PNG, JPG ou WebP • até 2 MB');
  $('#cidField').hidden = true;
  $('#cidConsentField').hidden = true;
  $('#documentPaper').replaceChildren();
  $('#printArea').replaceChildren();
  $('#calculatorResults').innerHTML =
    '<div class="empty-state">Informe ao menos peso e altura.</div>';
  $('#bodyCalculatorForm').reset();
  $('#weightDoseForm').reset();
  $('#doseVolumeForm').reset();
  $('#infusionForm').reset();
  $('#medCalcName').value = '';
  $('#medCalcReference').value = '';
  $('#medicationCalculationResult').innerHTML =
    '<div class="empty-state">Selecione o cálculo, preencha a prescrição e confira todas as unidades.</div>';
  switchMedicationCalculatorTab('weight');
  $('#examPresetNotice').hidden = true;
  session = createEmptySession();
  setInitialFieldValues();
  refreshCertificateFields();
  applyProfessionalRole();
  refreshDocumentSelection();
  renderExamCatalog();
  renderSelectedExams();
  renderMedications();
  document.body.classList.remove('is-printing');
  printPending = false;
  printedDocuments.clear();
  draftStorageWarningShown = false;
  hasActiveDraft = false;
  setDraftStatus('Novo rascunho • salvamento automático', 'ready');
  if (closeDialogs) $$('dialog[open]').forEach((dialog) => dialog.close());
  if (notify)
    showToast(
      'Novo cliente iniciado',
      'O atendimento anterior e o rascunho local foram apagados definitivamente.',
    );
  return true;
}

function handleLogo(file) {
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) {
    $('#logoInput').value = '';
    showToast('Arquivo não aceito', 'Use PNG, JPG ou WebP com até 2 MB.', 'warning');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    session.logoDataUrl = String(reader.result);
    session.logoFileName = file.name;
    setElementText('#logoFileName', `${file.name} • salvo no rascunho local`);
    scheduleDraftSave();
  };
  reader.readAsDataURL(file);
}

function structureClinicalText(text) {
  let value = text.trim().replace(/\s+/g, ' ');
  if (!value) return '';
  value = value
    .replace(/press[aã]o\s+(\d{2,3})\s+(?:por|x|\/)\s*(\d{2,3})/gi, 'PA $1×$2 mmHg')
    .replace(/temperatura\s+(\d{2}[,.]\d)/gi, 'temperatura $1 °C')
    .replace(/satura[cç][aã]o\s+(?:de\s+)?(\d{2,3})\s*%?/gi, 'SpO₂ $1%')
    .replace(/frequ[eê]ncia\s+card[ií]aca\s+(\d{2,3})/gi, 'FC $1 bpm')
    .replace(/caminhou\s+com\s+aux[ií]lio/gi, 'deambulação realizada com auxílio');
  const clauses = value
    .split(/[,;]|\s+e\s+(?=[a-záàâãéêíóôõúç])/i)
    .map((part) => part.trim())
    .filter(Boolean);
  return (
    clauses
      .map((clause) => `${clause.charAt(0).toUpperCase()}${clause.slice(1).replace(/[.!?]+$/, '')}`)
      .join('. ') + '.'
  );
}

function startDictation(target, button) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast(
      'Ditado indisponível',
      'Este navegador não oferece reconhecimento de voz.',
      'warning',
    );
    return;
  }
  const recognition = new SpeechRecognition();
  recognition.lang = 'pt-BR';
  recognition.interimResults = false;
  const original = button.innerHTML;
  button.innerHTML = `${icon('mic')}Ouvindo…`;
  recognition.onresult = (event) => {
    target.value += `${target.value ? ' ' : ''}${event.results[0][0].transcript}`;
    updateValidationSummary();
  };
  recognition.onerror = () =>
    showToast('Não foi possível ouvir', 'Confira a permissão do microfone.', 'warning');
  recognition.onend = () => {
    button.innerHTML = original;
  };
  recognition.start();
}

function showLegalSection(section) {
  $$('.legal-tabs button').forEach((button) =>
    button.classList.toggle('is-active', button.dataset.legalTab === section),
  );
  $('#legalText').innerHTML = legalSections[section] || legalSections.license;
}

function bindEvents() {
  $$('.document-option').forEach((button) =>
    button.addEventListener('click', () => toggleDocument(button.dataset.document)),
  );
  $('#professionalRole').addEventListener('change', applyProfessionalRole);
  $('#generatorForm').addEventListener('input', () => {
    updateValidationSummary();
    scheduleDraftSave();
  });
  $('#generatorForm').addEventListener('change', () => scheduleDraftSave(100));
  $('#examSearch').addEventListener('input', (event) => renderExamCatalog(event.target.value));
  $('#examCatalog').addEventListener('click', (event) => {
    const button = event.target.closest('[data-exam-id]');
    if (button) toggleExam(button.dataset.examId);
  });
  $('#selectedExamList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-exam]');
    if (!button) return;
    if (button.dataset.custom === 'true')
      session.customExams.splice(Number(button.dataset.removeExam), 1);
    else session.selectedExamIds.delete(button.dataset.removeExam);
    renderSelectedExams();
    scheduleDraftSave();
  });
  $('#examPresetButtons').addEventListener('click', (event) => {
    const button = event.target.closest('[data-exam-preset]');
    if (button) applyExamPreset(button.dataset.examPreset);
  });
  $('#addCustomExamButton').addEventListener('click', addCustomExam);
  $('#customExamInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addCustomExam();
    }
  });
  $('#addMedicationButton').addEventListener('click', () => addMedication());
  $('#includeCid').addEventListener('change', (event) => {
    $('#cidField').hidden = !event.target.checked;
    $('#cidConsentField').hidden = !event.target.checked;
    if (!event.target.checked) {
      $('#certificateCid').value = '';
      $('#cidConsent').checked = false;
    }
    updateValidationSummary();
  });
  $('#certificateType').addEventListener('change', () => {
    refreshCertificateFields();
    updateValidationSummary();
  });
  $('#logoInput').addEventListener('change', (event) => handleLogo(event.target.files?.[0]));
  $('#previewButton').addEventListener('click', openPreview);
  $$('[data-close-preview]').forEach((button) =>
    button.addEventListener('click', () => $('#previewModal').close()),
  );
  $('#exportPdfButton').addEventListener('click', exportPdf);
  const openNewClientConfirmation = () => $('#confirmClearModal').showModal();
  $('#clearButton').addEventListener('click', openNewClientConfirmation);
  $('#newClientButton').addEventListener('click', openNewClientConfirmation);
  $$('[data-close-clear]').forEach((button) =>
    button.addEventListener('click', () => $('#confirmClearModal').close()),
  );
  $('#confirmClearButton').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const original = button.textContent;
    button.disabled = true;
    setElementText(button, 'Apagando…');
    await purgeSession({ notify: true });
    button.disabled = false;
    setElementText(button, original);
  });

  $('#nursingDictationButton').addEventListener('click', () =>
    startDictation($('#nursingText'), $('#nursingDictationButton')),
  );
  $('#structureNursingButton').addEventListener('click', () => {
    const structured = structureClinicalText($('#nursingText').value);
    if (!structured)
      showToast(
        'Informe as observações',
        'A ferramenta só organiza o conteúdo digitado ou ditado.',
        'warning',
      );
    else {
      $('#nursingText').value = structured;
      updateValidationSummary();
      scheduleDraftSave();
    }
  });

  $$('[data-close-med-info]').forEach((button) =>
    button.addEventListener('click', () => $('#medicationInfoModal').close()),
  );
  $('#medicationInfoContent').addEventListener('click', (event) => {
    if (event.target.closest('[data-add-product]')) addCurrentProductToPrescription();
  });

  $('#therapeuticSearchButton').addEventListener('click', () => openProfessionalMedicationSearch());
  $('#runProfessionalMedicationSearch').addEventListener(
    'click',
    () => void searchProfessionalMedication(),
  );
  $('#professionalMedicationSearch').addEventListener('input', (event) => {
    window.clearTimeout(medicationSearchTimer);
    if (event.target.value.trim().length < 3) {
      medicationSearchResults = [];
      $('#professionalMedicationResults').innerHTML =
        '<div class="empty-state">Digite pelo menos três letras do nome comercial ou princípio ativo.</div>';
      return;
    }
    medicationSearchTimer = window.setTimeout(() => void searchProfessionalMedication(), 700);
  });
  $('#professionalMedicationSearch').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    window.clearTimeout(medicationSearchTimer);
    void searchProfessionalMedication();
  });
  $$('[data-close-therapeutic]').forEach((button) =>
    button.addEventListener('click', () => {
      therapeuticAbortController?.abort();
      window.clearTimeout(medicationSearchTimer);
      $('#therapeuticModal').close();
    }),
  );
  $('#professionalMedicationResults').addEventListener('click', (event) => {
    const button = event.target.closest('[data-product-index]');
    if (!button) return;
    openMedicationProduct(medicationSearchResults[Number(button.dataset.productIndex)]);
  });
  $('#bodyCalculatorButton').addEventListener('click', () => $('#bodyCalculatorModal').showModal());
  $('#bodyCalculatorForm').addEventListener('submit', calculateBodyMetrics);
  $$('[data-close-calculator]').forEach((button) =>
    button.addEventListener('click', () => $('#bodyCalculatorModal').close()),
  );

  $('#medicationCalculatorButton').addEventListener('click', () =>
    $('#medicationCalculatorModal').showModal(),
  );
  $$('.calc-tabs button').forEach((button) =>
    button.addEventListener('click', () => switchMedicationCalculatorTab(button.dataset.calcTab)),
  );
  $('#weightDoseForm').addEventListener('submit', calculateWeightDose);
  $('#doseVolumeForm').addEventListener('submit', calculateDoseVolume);
  $('#infusionForm').addEventListener('submit', calculateInfusion);
  $$('[data-close-med-calculator]').forEach((button) =>
    button.addEventListener('click', () => $('#medicationCalculatorModal').close()),
  );

  const openLegal = () => {
    showLegalSection('license');
    $('#legalModal').showModal();
  };
  $('#legalButton').addEventListener('click', openLegal);
  $('#footerLegalButton').addEventListener('click', openLegal);
  $$('.legal-tabs button').forEach((button) =>
    button.addEventListener('click', () => showLegalSection(button.dataset.legalTab)),
  );
  $$('[data-close-legal]').forEach((button) =>
    button.addEventListener('click', () => $('#legalModal').close()),
  );
  $('#privacyDetailsButton').addEventListener('click', () => $('#privacyModal').showModal());
  $$('[data-close-privacy]').forEach((button) =>
    button.addEventListener('click', () => $('#privacyModal').close()),
  );

  window.addEventListener('afterprint', async () => {
    if (!printPending) return;
    $('#printArea').replaceChildren();
    document.body.classList.remove('is-printing');
    printPending = false;
    const exportedPrescription = printedDocuments.has('prescription');
    printedDocuments.clear();
    if (exportedPrescription) {
      await clearPrescriptionAfterExport();
      showToast(
        'Receita concluída e limpa',
        'Medicamentos, dose, via, frequência, duração, orientações e consultas temporárias foram apagados. Os demais dados do cliente foram mantidos.',
        'success',
      );
    } else
      showToast(
        'Janela de impressão fechada',
        'O rascunho do cliente foi mantido neste dispositivo.',
      );
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void saveActiveDraft();
  });
  window.addEventListener('pagehide', () => void saveActiveDraft());
}

async function initialize() {
  $('#medicationNames').innerHTML = medicationCatalog
    .map((med) => `<option value="${escapeHtml(med.name)}"></option>`)
    .join('');
  setInitialFieldValues();
  bindEvents();
  refreshCertificateFields();
  applyProfessionalRole();
  renderExamCatalog();
  renderSelectedExams();
  renderMedications();
  refreshDocumentSelection();
  updateValidationSummary();
  await restoreActiveDraft();
  void checkMedicationProvider();
  warnIfRunningFromFile();
}

void initialize();
