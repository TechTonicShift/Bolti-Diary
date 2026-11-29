# Bolti Diary

Bolti Diary is a mobile-friendly, voice-first visit register for ASHA and Anganwadi workers. A worker focuses the visit note, holds the device's Fn key to dictate with Wispr Flow, checks the extracted record, confirms it, and gets an immediate referral alert when a fixed safety rule is met.

## Run locally

```bash
docker compose up --build
```

Open [http://localhost:8080](http://localhost:8080).

Do not open `index.html` directly from Finder or with a `file://` URL. Gemini extraction runs through the local server at `http://localhost:8080`.

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to enable Gemini-based extraction. The key is read only by the local server and is never sent to the browser or committed to Git. Without a key, the app uses its deterministic extraction fallback. Records remain in browser storage for this demo.

## Demo flow

1. Open **Record**, focus the note area, then hold **Fn** to dictate with Wispr Flow. A text fallback is always available.
2. Try the supplied demo note, or say: `Sunita, seven months pregnant, BP 140 by 95, swelling in her feet, gave iron tablets.`
3. Review the visible **System interpretation** before saving the record.
4. Press **Confirm & save**. The BP and swelling rule creates a same-day PHC referral.
5. Open **Briefing** to hear the day's summary, **Ask** to query saved records, and **Supervisor** to review urgent follow-ups.

## Safety and prototype scope

This prototype documents information and surfaces fixed danger-sign rules. It does not diagnose, prescribe, or replace clinical judgement. Nothing is saved until the worker confirms the extracted record.

## Built-in languages

The interface supports English, Hindi, and Marathi voice-recognition locale selection. The deterministic extraction recognises both digit-based and common English phrasing. A production deployment would connect the same user journey to an approved transcription and language-understanding service, authenticated storage, and role-based access control.
