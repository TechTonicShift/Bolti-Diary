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
      await setDoc(doc(database, 'risk_alerts', visit.id), {
        visitId: visit.id,
        patientName: visit.name,
        pregnancy: visit.pregnancy,
        bp: visit.bp,
        symptoms: visit.symptoms,
        reason: visit.urgentReason,
        status: 'open',
        createdAt: savedAt,
        updatedAt: new Date().toISOString(),
      }, { merge: true });
    }
  }

  window.boltiCloud = {
    saveVisit,
    updateAlertStatus: (alert, status) => setDoc(doc(database, 'risk_alerts', alert.id || alert.visitId), {
      visitId: alert.visitId || alert.id,
      patientName: alert.patientName || alert.name,
      pregnancy: alert.pregnancy,
      bp: alert.bp,
      symptoms: alert.symptoms,
      reason: alert.reason || alert.urgentReason,
      status,
      createdAt: alert.createdAt || alert.savedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }, { merge: true }),
    onAlerts: (callback) => onSnapshot(query(collection(database, 'risk_alerts'), orderBy('createdAt', 'desc')), (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))), (error) => console.warn('Could not read shared alerts:', error.message)),
  };
  window.dispatchEvent(new Event('bolti-cloud-ready'));
}

initialiseCloud().catch((error) => console.warn('Cloud sync is unavailable:', error.message));
