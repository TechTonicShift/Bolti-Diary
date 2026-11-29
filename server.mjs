import { createReadStream, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createServer } from 'node:http';

const port = Number(process.env.PORT || 8080);
const root = process.cwd();
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const extractionSchema = {
  type: 'OBJECT',
  properties: {
    patientName: { type: 'STRING' },
    pregnancyMonths: { type: 'INTEGER', nullable: true },
    systolic: { type: 'INTEGER', nullable: true },
    diastolic: { type: 'INTEGER', nullable: true },
    symptoms: { type: 'ARRAY', items: { type: 'STRING' } },
    medicines: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['patientName', 'pregnancyMonths', 'systolic', 'diastolic', 'symptoms', 'medicines'],
};

async function extractVisit(note) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Gemini is not configured. Add GEMINI_API_KEY to .env.');
  }

  const prompt = `Extract only the stated facts from this frontline health-worker visit note. Do not diagnose, infer missing values, or add medical advice. Preserve uncertainty with null or an empty array. Return the patient name, pregnancy months, blood-pressure numbers, symptoms, and medicines.\n\nVisit note: ${note}`;
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': process.env.GEMINI_API_KEY,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: extractionSchema,
        temperature: 0,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini extraction failed with status ${response.status}.`);
  }

  const payload = await response.json();
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned no extraction.');
  return JSON.parse(text);
}

async function answerRecordQuestion(question, records) {
  if (!process.env.GEMINI_API_KEY) throw new Error('Gemini is not configured.');
  const safeRecords = records.map(({ name, pregnancy, bp, symptoms, medicine, urgent, urgentReason, savedAt }) => ({ name, pregnancy, bp, symptoms, medicine, urgent, urgentReason, savedAt }));
  const prompt = `Answer the health worker's question using only the supplied visit records. Follow any requested response format exactly (for example, if they request only names, return only names). Do not diagnose, prescribe, infer missing facts, or add medical advice. If the records do not contain the answer, say that plainly. Keep the answer concise.\n\nQuestion: ${question}\n\nVisit records: ${JSON.stringify(safeRecords)}`;
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.1, maxOutputTokens: 180 } }),
  });
  if (!response.ok) throw new Error(`Gemini question answer failed with status ${response.status}.`);
  const payload = await response.json();
  const answer = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!answer) throw new Error('Gemini returned no answer.');
  return answer;
}

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function serveStatic(request, response) {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const requested = pathname === '/' ? '/index.html' : pathname;
  const filePath = normalize(join(root, requested));
  if (!filePath.startsWith(root) || !existsSync(filePath)) {
    response.writeHead(404);
    response.end('Not found');
    return;
  }
  response.writeHead(200, { 'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream' });
  createReadStream(filePath).pipe(response);
}

createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/api/firebase-config') {
    const config = { apiKey: process.env.FIREBASE_API_KEY, authDomain: process.env.FIREBASE_AUTH_DOMAIN, projectId: process.env.FIREBASE_PROJECT_ID, storageBucket: process.env.FIREBASE_STORAGE_BUCKET, messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID, appId: process.env.FIREBASE_APP_ID };
    if (!Object.values(config).every(Boolean)) return sendJson(response, 503, { error: 'Firebase is not configured.' });
    return sendJson(response, 200, config);
  }
  if (request.method === 'POST' && request.url === '/api/extract') {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', async () => {
      try {
        const { note } = JSON.parse(body);
        if (typeof note !== 'string' || !note.trim()) return sendJson(response, 400, { error: 'A visit note is required.' });
        const extraction = await extractVisit(note.trim());
        sendJson(response, 200, { extraction });
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
    });
    return;
  }
  if (request.method === 'POST' && request.url === '/api/ask') {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', async () => {
      try {
        const { question, records } = JSON.parse(body);
        if (typeof question !== 'string' || !question.trim()) return sendJson(response, 400, { error: 'A question is required.' });
        if (!Array.isArray(records)) return sendJson(response, 400, { error: 'Visit records are required.' });
        const answer = await answerRecordQuestion(question.trim(), records.slice(0, 100));
        sendJson(response, 200, { answer });
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
    });
    return;
  }
  serveStatic(request, response);
}).listen(port, () => console.log(`Bolti Diary listening on http://localhost:${port}`));
