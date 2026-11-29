# Learning Language — TOCFL Import Engine V4

## Update from V3
1. GitHub Desktop: Fetch/Pull first. Back up or review local changes.
2. Copy only `tocfl-exam.js` and `sw.js` into the project root. If your service worker has changed since V3, preserve its other changes and update the cache identifier to `learning-language-tocfl-4` instead.
3. Commit and push; reload the published page. No Supabase or existing TOEIC data changes.
4. TOCFL → Đề chính thức → Tải tài liệu SC-TOP / Nhập đề gốc.

## Official files (not bundled)
SC-TOP lists 2,460 sample questions as of September 2026, for learning only, not commercial use. Source: https://tocfl.edu.tw/tocfl/index.php/exam/test/page/1?pressBtn=%28%E9%A1%8C%E5%BA%AB%29
The catalogue includes 22 question-type groups across Novice, A, B and C. The question archive URLs were checked against the source page; answer/audio/transcript names follow the verified naming pattern (some endpoints individually checked, not all). Network restrictions prevented downloading the binary content here. No official questions or recordings are included in this patch.
Download the appropriate files once and extract RAR using 7-Zip/WinRAR. Do not publish downloaded archives on GitHub. Optional `download-sc-top.py` runs locally using Python standard library: `python download-sc-top.py --band Novice --extract` (or `--band A`, B, C, all). 7-Zip is optional for extraction. The network download was not tested here. Output goes to Downloads/TOCFL-SCTOP unless --output is provided. Do not copy downloaded material into the public repository.

## Import and learn
- Select multiple PDF, XLSX answer key, audio, transcript and/or ZIP files. Assign roles and choose a single original question PDF per set. Split collections with several PDFs into multiple sets. RAR must be extracted first. ZIP extraction requires JSZip CDN. PDF.js and XLSX load from pinned CDN URLs at runtime.
- Click Read PDF + answer sheet. The engine proposes numbered questions and page references using text heuristics, extracts answer sheets to visible text, and applies recognized number/letter pairs. Review the question numbering, pages, choices and correct answer against the original. For complex layouts or scans, add question rows manually, with page numbers and choice count; no OCR is included. Preserve original page visuals. A single page can contain several questions and other content. The engine does not crop individual questions or handle all adaptive/ordering formats. No official score scaling.
- Assign audio files manually or use the filename-number suggestion, then verify. Whole-set audio can be played as a fallback, without synchronized timecodes. Transcript is imported as text and may be mapped manually. Do not use AI guesses as official answer keys.
- Save into private browser IndexedDB. Reopen from the same browser and origin. Existing V3 practice and personal library remain available. This new library has independent history and mistake review. Files are not synced or backed up across devices. Browser storage may be cleared or evicted. Leaving an active unfinished session can lose it.
- Optional AI: provide your own Groq chat API key in the masked field (in-memory only) and model ID. On explicit confirmation, question text/options/transcript and confirmed answer are sent to Groq; the PDF/audio files are not sent. Existing Supabase Groq speech endpoint is not changed. AI explanations are generated on demand and not saved automatically; verify them. CORS/model availability/quota may affect availability. Scanned or image-only questions require text transcription before AI explanation.

## Tests and limitations
Node syntax validation passed. Chromium using mocked storage and a generated non-official PDF fixture: answer parser, basic question parser, Band A catalogue, original PDF blob attachment, manual mapping, answer key, three-question timed exam (2/3), one missed question, reopen library all passed. Actual IndexedDB persistence across browser restarts, PDF rendering/Excel/ZIP CDN dependencies, audio files, Groq, SC-TOP download and full production deployment not verified because network and navigation were blocked. No official question count imported. No claim of a full official CAT simulation.
