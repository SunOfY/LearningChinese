# Learning Language · TOCFL V3

Patch for LearningChinese Studio + TOCFL V2. Keep the repository name and GitHub Pages URL unchanged. Pull before copying; back up first. Copy contents into repository root. This replaces index.html, app.js, manifest.webmanifest, tocfl-exam.js, sw.js and data/tocfl-practice.json. Review diffs if your current versions have other edits. No Supabase changes, no storage key changes. Commit and push; refresh hard. PWA display name may require reinstalling the shortcut.

- Branding: Learning Language, multilingual home copy, browser title and PWA name.
- Personal exam library: import text-layer PDF (PDF.js CDN, needs network), optional answer-key PDF, pasted text or JSON. Numbered A/B/C/D text questions only; review the extracted questions and manually confirm answer keys. No OCR, images, official audio import or automatic AI translation. PDF remains in browser, personal sets stored locally. Export JSON for backup. AI prompt helper for detailed explanation JSON, manual use only.
- Two fixed 24-question practice sets per Band per skill, derived from existing V2 bank (not extra unique questions; same passages may be shared across skills). Timed mini-mock available; full mock still samples V2 bank. Imported personal sets can be full length if the source has enough questions.
- Beginner feedback: dictionary-based glossary, explicit explanation fields, 24 translated passages (96 associated questions), 11 manually annotated question translations/Pinyin. Remaining annotations depend on existing dictionary or manually imported explanation data. Unknown words explicitly marked. No guarantee of full contextual readings for every character.
- Official material links retained; no official PDF redistributed.

Tested in Chromium with simulated local fetch/storage: text import with answer key, save, answer questions, display glossary, 24-question fixed exam, mobile horizontal fit. JS syntax checked. Actual PDF extraction via external CDN, live GitHub Pages, real mobile/PWA and Supabase have not been tested.
