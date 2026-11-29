# Bolti Diary

Bolti Diary is a mobile-friendly, voice-first visit register for ASHA and Anganwadi workers. A worker focuses the visit note, holds the device's Fn key to dictate with Wispr Flow, checks the extracted record, confirms it, and gets an immediate referral alert when a fixed safety rule is met.

## Run locally

```bash
docker compose up --build
```

Open [http://localhost:8080](http://localhost:8080).

The app has no required API keys or backend. It uses browser storage so the demo works immediately and preserves saved records, pending offline entries, and the selected language on the device.

## Demo flow

1. Open **Record**, focus the note area, then hold **Fn** to dictate with Wispr Flow. A text fallback is always available.
2. Try the supplied demo note, or say: `Sunita, seven months pregnant, BP 140 by 95, swelling in her feet, gave iron tablets.`
3. Review the extracted record and press **Hear read-back**.
4. Press **Confirm & save**. The BP and swelling rule creates a same-day PHC referral.
5. Open **Briefing** to hear the day's summary, **Ask** to query saved records, and **Supervisor** to review urgent follow-ups.

## Safety and prototype scope

This prototype documents information and surfaces fixed danger-sign rules. It does not diagnose, prescribe, or replace clinical judgement. Nothing is saved until the worker confirms the extracted record.

## Built-in languages

The interface supports English, Hindi, and Marathi voice-recognition locale selection. The deterministic extraction recognises both digit-based and common English phrasing. A production deployment would connect the same user journey to an approved transcription and language-understanding service, authenticated storage, and role-based access control.
