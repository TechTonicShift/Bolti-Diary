# Bolti Diary

Bolti Diary is a mobile-friendly, voice-first visit register for ASHA and Anganwadi workers. A worker focuses the visit note, holds the device's Fn key to dictate with Wispr Flow, checks the extracted record, confirms it, and gets an immediate referral alert when a fixed safety rule is met.

## Run locally

```bash
docker compose up --build
```

Open [http://localhost:8080](http://localhost:8080).

Do not open `index.html` directly from Finder or with a `file://` URL. Gemini extraction runs through the local server at `http://localhost:8080`.

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to enable Gemini-based extraction. The key is read only by the local server and is never sent to the browser or committed to Git. Without a key, the app uses its deterministic extraction fallback.

For shared storage, fill in the six `FIREBASE_*` values from the Firebase web-app configuration. On save, the app assigns a client-generated visit ID, immediately writes the visit to IndexedDB, and synchronises it to Firestore when it is online. This prevents a retry from creating a duplicate visit. Urgent visits create a matching `risk_alerts/{visitId}` record, which the supervisor view reads live and can mark `open`, `contacted`, or `resolved`.

## Demo flow

1. Open **Record**, hold **Fn**, and speak the visit naturally with Wispr Flow. There is no visible dictation editor.
2. After you release **Fn**, Bolti automatically turns the voice operation into a structured record.
3. Review the visible **System interpretation** before saving the record.
4. Press **Confirm & save**. The BP and swelling rule creates a same-day PHC referral.
5. In **Ask**, hold **Fn** and speak a question such as “Give me only names of people who need follow-up.” Gemini follows the requested answer format. **Supervisor** shows urgent follow-ups; mark an item **Contacted** or **Resolved** to share its status through Firestore.

## Safety and prototype scope

This prototype documents information and surfaces fixed danger-sign rules. It does not diagnose, prescribe, or replace clinical judgement. Nothing is saved until the worker confirms the extracted record.

The connected Firebase project is currently in Firebase's 30-day **test mode** to make the hackathon demo work without account sign-in. Do not place real patient data in it. Before any real-world use, add Firebase Authentication, role-based Firestore rules, audit logging, and a clinical/privacy review.

## Built-in languages

The interface supports English, Hindi, and Marathi voice-recognition locale selection. The deterministic extraction recognises both digit-based and common English phrasing. A production deployment would connect the same user journey to an approved transcription and language-understanding service, authenticated storage, and role-based access control.
