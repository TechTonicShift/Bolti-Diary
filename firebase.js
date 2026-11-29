import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.9.0/firebase-app.js';
import { doc, getFirestore, onSnapshot, collection, query, orderBy, setDoc } from 'https://www.gstatic.com/firebasejs/12.9.0/firebase-firestore.js';

async function initialiseCloud() {
  const response = await fetch('/api/firebase-config');
  if (!response.ok) throw new Error('Firebase configuration is unavailable.');
  const app = initializeApp(await response.json());
  const database = getFirestore(app);

  async function saveVisit(visit) {
    const savedAt = visit.savedAt || new Date().toISOString();
    await setDoc(doc(database, 'visits', visit.id), { ...visit, savedAt, synced: true, updatedAt: new Date().toISOString() }, { merge: true });
    if (visit.urgent) {
      await setDoc(doc(database, 'risk_alerts', visit.id), { visitId: visit.id, patientName: visit.name, reason: visit.urgentReason, status: 'open', createdAt: savedAt, updatedAt: new Date().toISOString() }, { merge: true });
    }
  }

  window.boltiCloud = {
    saveVisit,
    updateAlertStatus: (id, status) => setDoc(doc(database, 'risk_alerts', id), { status, updatedAt: new Date().toISOString() }, { merge: true }),
    onAlerts: (callback) => onSnapshot(query(collection(database, 'risk_alerts'), orderBy('createdAt', 'desc')), (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))),
  };
  window.dispatchEvent(new Event('bolti-cloud-ready'));
}

initialiseCloud().catch((error) => console.warn('Cloud sync is unavailable:', error.message));
