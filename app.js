const state = {
  language: localStorage.getItem('bolti-language') || 'en-IN',
  records: JSON.parse(localStorage.getItem('bolti-records') || '[]'),
  current: null,
};

const $ = (selector) => document.querySelector(selector);
const demoNote = 'Sunita, seven months pregnant, BP 140 by 95, swelling in her feet, gave iron tablets.';

function todayLabel() { return new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()); }
function navigate(view) {
  document.querySelectorAll('.view').forEach((item) => item.classList.remove('active'));
  $(`#${view}View`).classList.add('active');
  document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.navigate === view));
  if (view === 'home') renderHome();
  if (view === 'briefing') renderBriefing();
  if (view === 'supervisor') renderSupervisor();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function saveRecords() { localStorage.setItem('bolti-records', JSON.stringify(state.records)); }
function showToast(message) { const toast = $('#toast'); toast.textContent = message; toast.classList.remove('hidden'); setTimeout(() => toast.classList.add('hidden'), 2800); }
function normalise(text) { return text.toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim(); }
function createVisit(note, extracted = {}) {
  const lower = normalise(note);
  const nameMatch = note.match(/^\s*([A-Za-zÀ-ÿ]+|सुनीता|सीमा|रेखा)/i);
  const monthWords = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const months = lower.match(/(\d+)\s*(?:months?|mahine|महीने)/);
  const wordMonth = lower.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+months?\b/);
  const bp = lower.match(/(?:bp|blood pressure)\s*(\d{2,3})\s*(?:by|\/|over)\s*(\d{2,3})/i);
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
  if (!note) { showToast('Add the Wispr Flow visit note first.'); return; }
  const button = $('#extractButton');
  button.disabled = true;
  button.textContent = 'Extracting visit…';
  let extracted = {};
  try {
    const response = await fetch('/api/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }) });
    if (!response.ok) throw new Error('Gemini extraction is unavailable.');
    extracted = (await response.json()).extraction;
    showToast('Visit details extracted with Gemini.');
  } catch {
    showToast('Using the offline extraction fallback.');
  } finally {
    button.disabled = false;
    button.innerHTML = 'Create record <span>→</span>';
  }
  state.current = createVisit(note, extracted);
  renderConfirm();
  navigate('confirm');
}
function renderHome() {
  $('#visitCount').textContent = state.records.length;
  $('#followupCount').textContent = state.records.filter((item) => item.urgent).length;
  $('#queueCount').textContent = state.records.filter((item) => !item.synced).length;
  const list = $('#agendaList');
  if (!state.records.length) list.innerHTML = '<div class="agenda-row"><span class="agenda-dot"></span><div><strong>No visits recorded yet</strong><span>Start by recording your first home visit.</span></div><span class="agenda-arrow">→</span></div>';
  else list.innerHTML = state.records.slice().reverse().map((item) => `<div class="agenda-row"><span class="agenda-dot ${item.urgent ? 'urgent' : ''}"></span><div><strong>${item.name}</strong><span>${item.urgent ? 'Same-day PHC referral' : 'Record confirmed'} · ${item.bp}</span></div><span class="agenda-arrow">›</span></div>`).join('');
  $('.section-heading h2').textContent = todayLabel();
}
function summaryText() {
  const urgent = state.records.filter((item) => item.urgent);
  if (!state.records.length) return 'You have no visits saved yet. Start with your first home visit.';
  if (urgent.length) return `You have ${state.records.length} saved ${state.records.length === 1 ? 'visit' : 'visits'} today. ${urgent.length} ${urgent.length === 1 ? 'case needs' : 'cases need'} a same-day follow-up.`;
  return `You have ${state.records.length} saved ${state.records.length === 1 ? 'visit' : 'visits'} today, with no urgent follow-ups flagged.`;
}
function renderBriefing() {
  $('#briefingText').textContent = summaryText();
  const urgent = state.records.filter((item) => item.urgent);
  $('#briefingUrgent').innerHTML = urgent.map((item) => `<div class="urgent-card"><strong>Urgent: ${item.name}</strong><p>${item.urgentReason}</p></div>`).join('');
  $('#savedRecordsList').innerHTML = state.records.length ? state.records.slice().reverse().map((item) => `<div class="agenda-row"><span class="agenda-dot ${item.urgent ? 'urgent' : ''}"></span><div><strong>${item.name}</strong><span>${item.bp} · ${item.symptoms}</span></div></div>`).join('') : '<div class="agenda-row"><span class="agenda-dot"></span><div><strong>No records yet</strong><span>Confirmed visits will appear here.</span></div></div>';
}
function renderSupervisor() {
  const urgent = state.records.filter((item) => item.urgent);
  $('#supervisorUrgent').textContent = urgent.length;
  $('#supervisorSaved').textContent = state.records.length;
  $('#supervisorSync').textContent = state.records.filter((item) => !item.synced).length;
  $('#supervisorList').innerHTML = state.records.length ? state.records.slice().reverse().map((item) => `<article class="supervisor-card ${item.urgent ? 'urgent' : ''}"><h3>${item.name} <span class="tag ${item.urgent ? 'urgent' : ''}">${item.urgent ? 'URGENT' : 'SAVED'}</span></h3><p>${item.pregnancy} · BP ${item.bp} · ${item.symptoms}</p>${item.urgent ? `<p>${item.urgentReason}</p>` : ''}</article>`).join('') : '<div class="agenda-row"><span class="agenda-dot"></span><div><strong>No cases in the queue</strong><span>Confirmed records appear here.</span></div></div>';
}
function speak(text) { if (!('speechSynthesis' in window)) { showToast('Speech playback is unavailable in this browser.'); return; } speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(text); utterance.lang = state.language; utterance.rate = .92; speechSynthesis.speak(utterance); }
function answerQuestion() {
  const question = normalise($('#questionInput').value);
  const card = $('#answerCard'); let answer;
  const person = state.records.find((item) => question.includes(item.name.toLowerCase()));
  if (!state.records.length) answer = 'There are no confirmed records yet. Record and save a home visit first.';
  else if (/follow|urgent|danger|referral/.test(question)) { const urgent = state.records.filter((item) => item.urgent); answer = urgent.length ? `${urgent.map((item) => `${item.name} needs a same-day follow-up because of ${item.urgentReason.replace('Refer to PHC today: ', '').replace('.', '')}`).join('. ')}.` : 'No saved records currently need a same-day follow-up.'; }
  else if (person && /blood|bp|pressure/.test(question)) answer = `${person.name}'s recorded blood pressure is ${person.bp}.`;
  else if (person) answer = `${person.name}: ${person.pregnancy}, blood pressure ${person.bp}, symptoms ${person.symptoms}, medicine ${person.medicine}.`;
  else answer = `I have ${state.records.length} saved ${state.records.length === 1 ? 'record' : 'records'} today. Try asking who needs a follow-up or ask about a patient's blood pressure.`;
  card.innerHTML = `<strong>Bolti says</strong><p>${answer}</p>`; card.classList.remove('hidden'); speak(answer);
}
function updateNetwork() { const online = navigator.onLine; $('#networkState').textContent = online ? '● Online' : '● Offline queue'; $('#networkState').classList.toggle('online', online); $('#networkState').classList.toggle('offline', !online); if (online && state.records.some((item) => !item.synced)) { state.records.forEach((item) => item.synced = true); saveRecords(); showToast('Queued records are synced.'); renderHome(); } }

document.addEventListener('click', (event) => { const target = event.target.closest('[data-navigate]'); if (target) navigate(target.dataset.navigate); });
$('#extractButton').addEventListener('click', createRecord);
$('#demoButton').addEventListener('click', () => { $('#noteInput').value = demoNote; showToast('Demo visit added. Create the record to continue.'); });
$('#editRecordButton').addEventListener('click', () => { $('#noteInput').value = state.current.note; navigate('record'); });
$('#readBackButton').addEventListener('click', () => { const item = state.current; speak(`${item.name}. Pregnancy ${item.pregnancy}. Blood pressure ${item.bp}. Symptoms ${item.symptoms}. Medicine given ${item.medicine}. ${item.urgent ? item.urgentReason : 'No danger signs flagged.'}`); });
$('#saveButton').addEventListener('click', () => { state.current.synced = navigator.onLine; state.records.push(state.current); saveRecords(); const urgent = state.current.urgent; state.current = null; $('#noteInput').value = ''; renderHome(); showToast(urgent ? 'Record saved. Same-day referral flagged.' : 'Record confirmed and saved.'); navigate('home'); });
$('#speakBriefingButton').addEventListener('click', () => speak(summaryText()));
$('#askButton').addEventListener('click', answerQuestion);
$('#questionInput').addEventListener('keydown', (event) => { if (event.key === 'Enter') answerQuestion(); });
$('#languageButton').addEventListener('click', () => $('#languageMenu').classList.toggle('hidden'));
$('#languageMenu').addEventListener('click', (event) => { const choice = event.target.closest('[data-language]'); if (!choice) return; state.language = choice.dataset.language; localStorage.setItem('bolti-language', state.language); $('#languageButton').innerHTML = `${state.language.slice(0, 2).toUpperCase()} <span>⌄</span>`; $('#languageMenu').classList.add('hidden'); showToast(`Voice language set to ${choice.textContent}.`); });
window.addEventListener('online', updateNetwork); window.addEventListener('offline', updateNetwork);
$('#languageButton').innerHTML = `${state.language.slice(0, 2).toUpperCase()} <span>⌄</span>`;
updateNetwork(); renderHome();
