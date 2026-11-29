const state = {
  language: localStorage.getItem('bolti-language') || 'en-IN',
  records: JSON.parse(localStorage.getItem('bolti-records') || '[]'),
  current: null,
  alerts: [],
  alertsLoaded: false,
};

const $ = (selector) => document.querySelector(selector);
const queueDatabaseName = 'bolti-diary';
const queueStoreName = 'pending-visits';
let visitCaptureTimer;
let questionCaptureTimer;

function todayLabel() { return new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()); }
function navigate(view) {
  document.querySelectorAll('.view').forEach((item) => item.classList.remove('active'));
  $(`#${view}View`).classList.add('active');
  document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.navigate === view));
  if (view === 'home') renderHome();
  if (view === 'briefing') renderBriefing();
  if (view === 'supervisor') renderSupervisor();
  if (view === 'record') setTimeout(startVisitCapture, 100);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function saveRecords() { localStorage.setItem('bolti-records', JSON.stringify(state.records)); }
function openQueueDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(queueDatabaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(queueStoreName, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function queueVisit(visit) {
  const database = await openQueueDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(queueStoreName, 'readwrite');
    transaction.objectStore(queueStoreName).put(visit);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}
async function getQueuedVisits() {
  const database = await openQueueDatabase();
  const visits = await new Promise((resolve, reject) => {
    const request = database.transaction(queueStoreName, 'readonly').objectStore(queueStoreName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return visits;
}
async function removeQueuedVisit(id) {
  const database = await openQueueDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(queueStoreName, 'readwrite');
    transaction.objectStore(queueStoreName).delete(id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}
async function hydrateQueue() {
  try {
    const queuedVisits = await getQueuedVisits();
    queuedVisits.forEach((visit) => {
      if (!state.records.some((record) => record.id === visit.id)) state.records.push(visit);
    });
    saveRecords();
    renderHome();
  } catch {
    showToast('Offline storage is unavailable in this browser.');
  }
}
async function syncPendingVisits() {
  if (!navigator.onLine || !window.boltiCloud?.saveVisit) return;
  const queuedVisits = await getQueuedVisits();
  for (const visit of queuedVisits) {
    await window.boltiCloud.saveVisit(visit);
    await removeQueuedVisit(visit.id);
    const record = state.records.find((item) => item.id === visit.id);
    if (record) record.synced = true;
  }
  saveRecords();
  renderHome();
}
function showToast(message) { const toast = $('#toast'); toast.textContent = message; toast.classList.remove('hidden'); setTimeout(() => toast.classList.add('hidden'), 2800); }
function normalise(text) { return text.toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim(); }
function createVisit(note, extracted = {}) {
  const lower = normalise(note);
  const nameMatch = note.match(/^\s*([A-Za-zÀ-ÿ]+|सुनीता|सीमा|रेखा)/i);
  const monthWords = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const months = lower.match(/(\d+)\s*(?:months?|mahine|महीने)/);
  const wordMonth = lower.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+months?\b/);
  const bp = lower.match(/(?:bp|blood pressure)\s*(?:is|was|of)?\s*(\d{2,3})\s*(?:by|\/|over)\s*(\d{2,3})/i);
  const fallbackSymptoms = [];
  if (/swelling|sujan|सूजन/.test(lower)) fallbackSymptoms.push('Swelling in feet');
  if (/headache|head pain|सिर दर्द/.test(lower)) fallbackSymptoms.push('Severe headache');
  if (/bleeding|bleed|खून/.test(lower)) fallbackSymptoms.push('Bleeding');
  if (/blurred|vision|धुंध/.test(lower)) fallbackSymptoms.push('Blurred vision');
  const fallbackMedicine = /iron|tablet|ifa|आयरन/.test(lower) ? 'Iron tablets' : /calcium|कैल्शियम/.test(lower) ? 'Calcium tablets' : 'Not recorded';
  const systolic = Number.isInteger(extracted.systolic) ? extracted.systolic : bp ? Number(bp[1]) : null;
  const diastolic = Number.isInteger(extracted.diastolic) ? extracted.diastolic : bp ? Number(bp[2]) : null;
  const symptoms = Array.isArray(extracted.symptoms) && extracted.symptoms.length ? extracted.symptoms : fallbackSymptoms;
  const medicines = Array.isArray(extracted.medicines) && extracted.medicines.length ? extracted.medicines.join(', ') : fallbackMedicine;
  const urgentReasons = [];
  if (systolic >= 140 || diastolic >= 90) urgentReasons.push(`blood pressure ${systolic}/${diastolic}`);
  if (symptoms.some((item) => /swelling|headache|bleeding|vision/i.test(item))) urgentReasons.push(symptoms.join(', ').toLowerCase());
  const fallbackMonths = months ? Number(months[1]) : wordMonth ? monthWords[wordMonth[1]] : null;
  const pregnancyMonths = Number.isInteger(extracted.pregnancyMonths) ? extracted.pregnancyMonths : fallbackMonths;
  const name = extracted.patientName?.trim() || (nameMatch ? nameMatch[1][0].toUpperCase() + nameMatch[1].slice(1) : 'New patient');
  return { id: crypto.randomUUID(), name, pregnancy: pregnancyMonths ? `${pregnancyMonths} months` : 'Not recorded', bp: systolic && diastolic ? `${systolic}/${diastolic} mmHg` : 'Not recorded', symptoms: symptoms.length ? symptoms.join(', ') : 'No danger symptoms recorded', medicine: medicines, note, urgent: urgentReasons.length > 0, urgentReason: urgentReasons.length ? `Refer to PHC today: ${urgentReasons.join(' and ')}.` : '', savedAt: new Date().toISOString(), synced: navigator.onLine };
}
function renderConfirm() {
  const item = state.current;
  $('#patientName').textContent = item.name;
  $('#patientMeta').textContent = item.pregnancy === 'Not recorded' ? 'Home visit' : `Antenatal visit · ${item.pregnancy}`;
  const fields = [['Pregnancy', item.pregnancy], ['Blood pressure', item.bp], ['Symptoms', item.symptoms], ['Medicine given', item.medicine]];
  $('#fieldsList').innerHTML = fields.map(([key, value]) => `<div class="field-row"><span>${key}</span><strong>${value}</strong></div>`).join('');
  $('#riskText').textContent = item.urgentReason;
  $('#riskBanner').classList.toggle('hidden', !item.urgent);
}
async function createRecord() {
  const note = $('#noteInput').value.trim();
  if (!note) { showToast('Hold Fn and describe the visit.'); return; }
  $('#recordCaptureStatus').textContent = 'Understanding the voice operation…';
  $('#startVisitButton').disabled = true;
  $('#startVisitButton').textContent = 'Creating record…';
  let extracted = {};
  try {
    const response = await fetch('/api/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }) });
    if (!response.ok) throw new Error('Gemini extraction is unavailable.');
    extracted = (await response.json()).extraction;
    showToast('Visit details extracted with Gemini.');
  } catch {
    showToast('Using the offline extraction fallback.');
  } finally {
    $('#startVisitButton').disabled = false;
    $('#startVisitButton').innerHTML = 'Hold Fn and speak <span>●</span>';
  }
  state.current = createVisit(note, extracted);
  renderConfirm();
  navigate('confirm');
}
function renderHome() {
  $('#visitCount').textContent = state.records.length;
  $('#followupCount').textContent = activeUrgentItems().length;
  $('#queueCount').textContent = state.records.filter((item) => !item.synced).length;
  const list = $('#agendaList');
  if (!state.records.length) list.innerHTML = '<div class="agenda-row"><span class="agenda-dot"></span><div><strong>No visits recorded yet</strong><span>Start by recording your first home visit.</span></div><span class="agenda-arrow">→</span></div>';
  else list.innerHTML = state.records.slice().reverse().map((item) => `<div class="agenda-row"><span class="agenda-dot ${item.urgent ? 'urgent' : ''}"></span><div><strong>${item.name}</strong><span>${item.urgent ? 'Same-day PHC referral' : 'Record confirmed'} · ${item.bp}</span></div><span class="agenda-arrow">›</span></div>`).join('');
  $('.section-heading h2').textContent = todayLabel();
}
function activeUrgentItems() {
  if (!state.alertsLoaded) return state.records.filter((item) => item.urgent);
  return state.alerts.filter((item) => item.status !== 'resolved').map((alert) => state.records.find((item) => item.id === alert.visitId) || alert);
}
function summaryText() {
  const urgent = activeUrgentItems();
  if (!state.records.length) return 'You have no visits saved yet. Start with your first home visit.';
  if (urgent.length) return `You have ${state.records.length} saved ${state.records.length === 1 ? 'visit' : 'visits'} today. ${urgent.length} ${urgent.length === 1 ? 'case needs' : 'cases need'} a same-day follow-up.`;
  return `You have ${state.records.length} saved ${state.records.length === 1 ? 'visit' : 'visits'} today, with no urgent follow-ups flagged.`;
}
function renderBriefing() {
  $('#briefingText').textContent = summaryText();
  const urgent = activeUrgentItems();
  $('#briefingUrgent').innerHTML = urgent.map((item) => `<div class="urgent-card"><strong>Urgent: ${item.name}</strong><p>${item.urgentReason}</p></div>`).join('');
  $('#savedRecordsList').innerHTML = state.records.length ? state.records.slice().reverse().map((item) => `<div class="agenda-row"><span class="agenda-dot ${item.urgent ? 'urgent' : ''}"></span><div><strong>${item.name}</strong><span>${item.bp} · ${item.symptoms}</span></div></div>`).join('') : '<div class="agenda-row"><span class="agenda-dot"></span><div><strong>No records yet</strong><span>Confirmed visits will appear here.</span></div></div>';
}
function renderSupervisor() {
  const alerts = state.alertsLoaded ? state.alerts : state.records.filter((item) => item.urgent).map((item) => ({ ...item, visitId: item.id, status: 'open', patientName: item.name, reason: item.urgentReason }));
  const activeAlerts = alerts.filter((item) => item.status !== 'resolved');
  $('#supervisorUrgent').textContent = activeAlerts.length;
  $('#supervisorSaved').textContent = state.records.length;
  $('#supervisorSync').textContent = state.records.filter((item) => !item.synced).length;
  $('#supervisorList').innerHTML = alerts.length ? alerts.map((alert) => {
    const record = state.records.find((item) => item.id === alert.visitId) || alert;
    const status = alert.status || 'open';
    return `<article class="supervisor-card urgent"><h3>${alert.patientName || record.name} <span class="tag urgent">${status.toUpperCase()}</span></h3><p>${record.pregnancy || 'Home visit'} · BP ${record.bp || 'Not recorded'} · ${record.symptoms || 'Follow-up needed'}</p><p>${alert.reason || record.urgentReason || ''}</p><div class="alert-actions"><button data-alert-status="open" data-alert-id="${alert.id || alert.visitId}">Open</button><button data-alert-status="contacted" data-alert-id="${alert.id || alert.visitId}">Contacted</button><button data-alert-status="resolved" data-alert-id="${alert.id || alert.visitId}">Resolved</button></div></article>`;
  }).join('') : '<div class="agenda-row"><span class="agenda-dot"></span><div><strong>No cases in the queue</strong><span>High-risk visits will appear here for a supervisor.</span></div></div>';
}
function speak(text) { if (!('speechSynthesis' in window)) { showToast('Speech playback is unavailable in this browser.'); return; } speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(text); utterance.lang = state.language; utterance.rate = .92; speechSynthesis.speak(utterance); }
function startVisitCapture() {
  $('#noteInput').value = '';
  $('#noteInput').focus();
  $('#recordCaptureStatus').textContent = 'Ready — hold Fn, speak the visit, then release.';
}
function startQuestionCapture() {
  $('#questionInput').value = '';
  $('#questionInput').focus();
  $('#askCaptureStatus').textContent = 'Ready — hold Fn, ask your question, then release.';
}
function localAnswer(question) {
  const urgent = activeUrgentItems();
  if (/only names|names only/i.test(question) && /follow|urgent|danger|referral/i.test(question)) return urgent.length ? urgent.map((item) => item.name).join(', ') : 'No one.';
  if (/follow|urgent|danger|referral/i.test(question)) return urgent.length ? urgent.map((item) => `${item.name} needs a same-day follow-up.`).join(' ') : 'No saved records currently need a same-day follow-up.';
  const person = state.records.find((item) => normalise(question).includes(item.name.toLowerCase()));
  if (person && /blood|bp|pressure/i.test(question)) return `${person.name}'s recorded blood pressure is ${person.bp}.`;
  return 'I could not answer that from the saved records.';
}
async function answerQuestion() {
  const question = $('#questionInput').value.trim();
  if (!question) { showToast('Hold Fn and ask your question.'); return; }
  const card = $('#answerCard');
  $('#askButton').disabled = true;
  $('#askButton').textContent = 'Finding the answer…';
  $('#askCaptureStatus').textContent = 'Following your question exactly…';
  let answer;
  try {
    const response = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, records: state.records }) });
    if (!response.ok) throw new Error('Gemini is unavailable.');
    answer = (await response.json()).answer;
  } catch {
    answer = localAnswer(question);
    showToast('Using the offline record-answer fallback.');
  } finally {
    $('#askButton').disabled = false;
    $('#askButton').innerHTML = 'Hold Fn and ask <span>●</span>';
  }
  card.innerHTML = `<strong>Bolti says</strong><p>${answer}</p>`;
  card.classList.remove('hidden');
  $('#askCaptureStatus').textContent = 'Ready for another voice question.';
}
function updateNetwork() { const online = navigator.onLine; $('#networkState').textContent = online ? '● Online' : '● Offline queue'; $('#networkState').classList.toggle('online', online); $('#networkState').classList.toggle('offline', !online); if (online) syncPendingVisits().catch(() => showToast('Saved locally. Sync will retry when the connection returns.')); }

document.addEventListener('click', (event) => {
  const target = event.target.closest('[data-navigate]');
  if (target) navigate(target.dataset.navigate);
  const action = event.target.closest('[data-alert-status]');
  if (!action) return;
  const { alertId, alertStatus } = action.dataset;
  const alert = state.alerts.find((item) => item.id === alertId || item.visitId === alertId) || state.records.find((item) => item.id === alertId);
  if (alert) alert.status = alertStatus;
  renderSupervisor();
  if (alert && window.boltiCloud?.updateAlertStatus) window.boltiCloud.updateAlertStatus({ ...alert, id: alertId, visitId: alert.visitId || alert.id }, alertStatus).catch(() => showToast('Status saved locally. It will update when online.'));
});
$('#startVisitButton').addEventListener('click', startVisitCapture);
$('#noteInput').addEventListener('input', () => { clearTimeout(visitCaptureTimer); visitCaptureTimer = setTimeout(createRecord, 900); });
$('#editRecordButton').addEventListener('click', () => { navigate('record'); setTimeout(() => { $('#noteInput').value = state.current.note; $('#recordCaptureStatus').textContent = 'Ready to capture the corrected voice operation.'; }, 120); });
$('#saveButton').addEventListener('click', async () => { state.current.synced = false; await queueVisit(state.current); state.records.push(state.current); saveRecords(); const urgent = state.current.urgent; state.current = null; $('#noteInput').value = ''; renderHome(); navigate('home'); syncPendingVisits().then(() => showToast(urgent ? 'Record saved and referral flagged.' : 'Record saved.')).catch(() => showToast('Record saved on this device. It will sync when online.')); });
$('#speakBriefingButton').addEventListener('click', () => speak(summaryText()));
$('#askButton').addEventListener('click', startQuestionCapture);
$('#questionInput').addEventListener('input', () => { clearTimeout(questionCaptureTimer); questionCaptureTimer = setTimeout(answerQuestion, 900); });
$('#languageButton').addEventListener('click', () => $('#languageMenu').classList.toggle('hidden'));
$('#languageMenu').addEventListener('click', (event) => { const choice = event.target.closest('[data-language]'); if (!choice) return; state.language = choice.dataset.language; localStorage.setItem('bolti-language', state.language); $('#languageButton').innerHTML = `${state.language.slice(0, 2).toUpperCase()} <span>⌄</span>`; $('#languageMenu').classList.add('hidden'); showToast(`Voice language set to ${choice.textContent}.`); });
window.addEventListener('online', updateNetwork); window.addEventListener('offline', updateNetwork);
window.addEventListener('bolti-cloud-ready', () => {
  syncPendingVisits().catch(() => {});
  window.boltiCloud.onAlerts((alerts) => {
    state.alerts = alerts;
    state.alertsLoaded = true;
    renderHome();
    if ($('#supervisorView').classList.contains('active')) renderSupervisor();
  });
});
$('#languageButton').innerHTML = `${state.language.slice(0, 2).toUpperCase()} <span>⌄</span>`;
updateNetwork(); renderHome();
hydrateQueue();
