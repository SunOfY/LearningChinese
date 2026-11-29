(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SCTOPModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PARTS = Object.freeze({
    Novice: ['L_Part One','L_Part Two','L_Part Three','R_Part Four','R_Part Five'],
    A: ['L_Picture Description','L_Single-round Dialogue','L_Multiple-round Dialogue',
      'L_Dialogue','R_Sentence Comprehension','R_Picture Description','R_Gap Filling',
      'R_Paragraph Completion','R_Reading Comprehension'],
    B: ['L_Dialogue','L_Monologue','R_Gap Filling','R_Reading Comprehension'],
    C: ['L_Dialogue','L_Monologue','R_Gap Filling','R_Reading Comprehension']
  });

  function pathOf(file) {
    return String(file.webkitRelativePath || file.relativePath || file.path || file.name || '')
      .replace(/\\/g, '/').split('/').filter(Boolean);
  }
  function nameKey(name) {
    return String(name == null ? '' : name).trim().toUpperCase();
  }
  function normalizeId(value) {
    const v = nameKey(value).replace(/\.(?:PDF|MP3)$/i, '');
    return /^[A-Z0-9][A-Z0-9_.-]*$/.test(v) ? v : '';
  }
  function stem(name) {
    return normalizeId(String(name).replace(/\.[^.]+$/, ''));
  }
  function getPart(path) {
    for (let i = 0; i + 2 < path.length; i += 1) {
      const band = Object.keys(PARTS).find(key => nameKey(key) === nameKey(path[i]));
      if (!band) continue;
      const part = PARTS[band].find(key => nameKey(key) === nameKey(path[i + 1]));
      if (part) return {band, part, rest: path.slice(i + 2)};
    }
    return null;
  }
  function partChoiceCount(band, part, answer) {
    const base = band === 'Novice' ? 3
      : band === 'A' ? (part === 'R_Paragraph Completion' ? 6
        : ['L_Dialogue','R_Reading Comprehension'].includes(part) ? 4 : 3)
      : 4;
    return Math.max(base, answer.charCodeAt(0) - 'A'.charCodeAt(0) + 1);
  }
  function filenameOf(file) {
    return pathOf(file).slice(-1)[0] || '';
  }
  function parseRows(rows, warn) {
    if (!Array.isArray(rows)) throw new TypeError('workbook rows must be an array');
    const items = [];
    const ids = new Set();
    let current = null;
    let audioColumn = false;
    rows.forEach((row, index) => {
      if (!Array.isArray(row)) return;
      const [, rawId, rawAnswer, rawAudio] = row;
      const id = normalizeId(rawId);
      const rawAnswerText = nameKey(rawAnswer);
      if (nameKey(rawId) === '檔案名稱' || nameKey(rawAnswer) === '答案' ||
          (/^(FILE\s*NAME|FILENAME)$/i.test(String(rawId || '').trim()) && /ANSWER/i.test(rawAnswerText))) {
        audioColumn = audioColumn || !!String(rawAudio || '').trim();
        return;
      }
      if (String(rawId || '').trim()) {
        if (!id) {
          warn('Invalid PDF ID in answer sheet row ' + (index + 1) + '; skipped this item.');
          current = null;
          return;
        }
        if (ids.has(id)) {
          warn('Duplicate PDF ID ' + id + '; duplicate answer rows skipped.');
          current = null;
          return;
        }
        current = {id, rows: []};
        items.push(current);
        ids.add(id);
      }
      const audio = normalizeId(rawAudio);
      if (String(rawAudio || '').trim()) {
        audioColumn = true;
        if (!audio) warn('Invalid audio ID in answer sheet row ' + (index + 1) + '.');
      }
      if (!current) return;
      if (rawAnswerText && !/^[A-F]$/.test(rawAnswerText)) {
        warn('Unsupported answer in sheet row ' + (index + 1) + '; skipped this row.');
        return;
      }
      if (rawAnswerText || audio) current.rows.push({answer: rawAnswerText, audio});
    });
    return {items, audioColumn};
  }

  /**
   * Build an import plan with original descriptors (not loaded media).
   * Input: iterable of File-like descriptors with relativePath/webkitRelativePath;
   * readWorkbook(descriptor): async rows ([item type, PDF ID, answer, audio ID]).
   * Output: groups/items/questions; warnings; counts of imported and missing assets.
   */
  async function planLibrary(files, readWorkbook) {
    if (typeof readWorkbook !== 'function') throw new TypeError('readWorkbook must be a function');
    const buckets = new Map();
    const warnings = [];
    const stats = {groups: 0, items: 0, questions: 0, missingPdf: 0, missingAudio: 0,
      missingTranscript: 0, assetCount: 0, assetBytes: 0};
    let unrecognized = 0;
    const usedAssets = new Set();
    const usedItemIds = new Set();
    function addAsset(file) {
      if (!file || usedAssets.has(file)) return;
      usedAssets.add(file);
      stats.assetCount += 1;
      const bytes = Number(file.size);
      stats.assetBytes += Number.isFinite(bytes) && bytes >= 0 ? bytes : 0;
    }

    for (const file of files || []) {
      const path = pathOf(file);
      const name = path[path.length - 1] || '';
      if (!/\.(PDF|MP3|XLSX)$/i.test(name)) continue; // ignore archives and sidecar files
      const location = getPart(path);
      if (!location) { unrecognized += 1; continue; }
      const {band, part, rest} = location;
      const id = band + '/' + part;
      if (!buckets.has(id)) buckets.set(id, {id, band, part, pdf: new Map(),
        transcript: new Map(), audio: new Map(), workbook: null});
      const bucket = buckets.get(id);
      if (/\.XLSX$/i.test(name) && rest.length === 1 && /_Answer\.xlsx$/i.test(name)) {
        if (bucket.workbook) warnings.push(id + ': duplicate answer sheet ignored.');
        else bucket.workbook = file;
        continue;
      }
      const folder = nameKey(rest[0]);
      let role = '';
      if (folder === 'T' && /\.PDF$/i.test(name)) role = 'pdf';
      if (folder === 'LISTENING SCRIPT' && /\.PDF$/i.test(name)) role = 'transcript';
      if (folder === 'MP3' && /\.MP3$/i.test(name)) role = 'audio';
      if (!role || rest.length < 2) { unrecognized += 1; continue; }
      const itemId = stem(name);
      if (!itemId) { unrecognized += 1; continue; }
      if (bucket[role].has(itemId)) warnings.push(id + ': duplicate ' + role + ' ID ' + itemId + ' ignored.');
      else bucket[role].set(itemId, file);
    }
    if (unrecognized) warnings.push(unrecognized + ' PDF/MP3/XLSX files are outside recognized SC-TOP paths or do not match a supported role.');
    const groups = [];
    for (const [band, parts] of Object.entries(PARTS)) {
      for (const part of parts) {
        const id = band + '/' + part;
        const bucket = buckets.get(id);
        if (!bucket) continue;
        const warn = message => warnings.push(id + ': ' + message);
        if (!bucket.workbook) {
          warn('Answer workbook missing; this group cannot be matched safely.');
          continue;
        }
        let parsed;
        try {
          parsed = parseRows(await readWorkbook(bucket.workbook), warn);
        } catch (error) {
          warn('Could not read answer workbook ' + filenameOf(bucket.workbook) + ': ' + (error && error.message || error));
          continue;
        }
        if (!parsed.items.length) {
          warn('No valid workbook item IDs found.');
          continue;
        }
        const items = [];
        const missingPdfs = [];
        const missingScripts = [];
        const missingAudios = new Set();
        const skippedNoAnswer = [];
        const matchedPdfIds = new Set();
        const skill = part[0];
        for (const item of parsed.items) {
          const pdf = bucket.pdf.get(item.id);
          if (!pdf) {
            missingPdfs.push(item.id);
            continue;
          }
          matchedPdfIds.add(item.id);
          const answerRows = item.rows.filter(row => row.answer);
          if (!answerRows.length) {
            skippedNoAnswer.push(item.id);
            continue;
          }
          if (usedItemIds.has(item.id)) {
            warn('PDF ID ' + item.id + ' already used by another group; duplicate item skipped.');
            continue;
          }
          usedItemIds.add(item.id);
          let transcript = null;
          let sharedAudio = null;
          const findAudio = audioId => {
            if (!audioId) return null;
            const audio = bucket.audio.get(audioId);
            if (!audio) missingAudios.add(audioId);
            else addAsset(audio);
            return audio || null;
          };
          addAsset(pdf);
          if (skill === 'L') {
            transcript = bucket.transcript.get(item.id) || null;
            if (!transcript) missingScripts.push(item.id);
            else addAsset(transcript);
            if (parsed.audioColumn) {
              const commonAudio = item.rows.find(row => !row.answer && row.audio);
              // Real B/C rows have at most one shared recording. Preserve explicit
              // per-question audio independently; never infer it from a filename suffix.
              if (commonAudio) sharedAudio = findAudio(commonAudio.audio);
              if (item.rows.filter(row => !row.answer && row.audio).length > 1)
                warn('Multiple shared audio rows for ' + item.id + '; only the first was selected.');
            } else if (answerRows.length > 1) {
              sharedAudio = findAudio(item.id);
            }
          }
          const questions = answerRows.map((row, index) => {
            let audio = null;
            if (skill === 'L') {
              if (parsed.audioColumn) {
                audio = row.audio ? findAudio(row.audio) : null;
                if (!row.audio && !sharedAudio) {
                  if (answerRows.length === 1) audio = findAudio(item.id);
                  else {
                    missingAudios.add(item.id + '#' + (index + 1));
                    warn('No audio ID for ' + item.id + ' question ' + (index + 1) + '.');
                  }
                }
              } else if (answerRows.length === 1) {
                audio = findAudio(item.id);
              }
            }
            return {number: index + 1, answer: row.answer, audio,
              choiceCount: partChoiceCount(band, part, row.answer)};
          });
          items.push({id: item.id, pdf, transcript, sharedAudio, questions});
          stats.items += 1;
          stats.questions += questions.length;
        }
        stats.missingPdf += missingPdfs.length;
        stats.missingTranscript += missingScripts.length;
        stats.missingAudio += missingAudios.size;
        const sample = ids => ids.slice(0, 5).join(', ') + (ids.length > 5 ? ', …' : '');
        if (missingPdfs.length) warn(missingPdfs.length + ' PDFs listed in the answer sheet are missing and were skipped (' + sample(missingPdfs) + ').');
        if (missingScripts.length) warn(missingScripts.length + ' listening scripts missing (' + sample(missingScripts) + ').');
        if (missingAudios.size) warn(missingAudios.size + ' audio files missing (' + sample(Array.from(missingAudios)) + ').');
        if (skippedNoAnswer.length) warn(skippedNoAnswer.length + ' PDFs have no valid answers and were skipped (' + sample(skippedNoAnswer) + ').');
        const extraPdfs = Array.from(bucket.pdf.keys()).filter(itemId => !matchedPdfIds.has(itemId));
        if (extraPdfs.length) warn(extraPdfs.length + ' PDFs have no matching workbook ID and were skipped (' + sample(extraPdfs) + ').');
        if (items.length) groups.push({id, band, skill, part, items});
      }
    }
    stats.groups = groups.length;
    return {groups, warnings, stats};
  }
  return {PARTS, planLibrary};
});
