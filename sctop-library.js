(() => {
  'use strict';
  const DB = 'learning-language-sctop-private';
  const BANDS = ['Novice', 'A', 'B', 'C'];
  const h = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const humanBytes = n => (Number(n || 0) / 1e9).toFixed(2) + ' GB';
  const pathOf = f => String(f?.relativePath || f?.webkitRelativePath || f?.name || '').replace(/\\/g, '/');
  const selectedExt = /\.(pdf|mp3|xlsx)$/i;
  let dbPromise, current;

  // The official answer sheets are small XLSX ZIP archives. Read only their first
  // worksheet and shared strings locally; no CDN script receives these files.
  function zipEntries(buffer) {
    const bytes = new Uint8Array(buffer), v = new DataView(buffer);
    const u16 = p => v.getUint16(p, true), u32 = p => v.getUint32(p, true);
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (u32(i) === 0x06054b50 && i + 22 + u16(i + 20) === bytes.length) { end = i; break; }
    }
    if (end < 0 || u16(end + 4) || u16(end + 6)) throw Error('XLSX không phải tệp ZIP hợp lệ.');
    const decoder = new TextDecoder('utf-8'), entries = new Map();
    let p = u32(end + 16), count = u16(end + 10);
    if (count === 65535 || p === 0xffffffff) throw Error('XLSX ZIP64 không được hỗ trợ.');
    for (let i = 0; i < count; i++) {
      if (p + 46 > end || u32(p) !== 0x02014b50) throw Error('Chỉ mục XLSX bị hỏng.');
      const nameLen = u16(p + 28), extra = u16(p + 30), comment = u16(p + 32);
      if (p + 46 + nameLen + extra + comment > end) throw Error('Chỉ mục XLSX không đầy đủ.');
      const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
      entries.set(name, {flag:u16(p + 8), method:u16(p + 10), compressed:u32(p + 20), size:u32(p + 24), offset:u32(p + 42)});
      p += 46 + nameLen + extra + comment;
    }
    async function text(name) {
      const e = entries.get(name);
      if (!e) return '';
      const o = e.offset;
      if ((e.flag & 1) || e.size > 24 * 1024 * 1024 || o + 30 > bytes.length || u32(o) !== 0x04034b50) throw Error('Thành phần XLSX không hợp lệ: ' + name);
      const start = o + 30 + u16(o + 26) + u16(o + 28);
      if (start + e.compressed > bytes.length) throw Error('XLSX thiếu dữ liệu: ' + name);
      const data = bytes.slice(start, start + e.compressed);
      if (e.method === 0) return decoder.decode(data);
      if (e.method !== 8 || typeof DecompressionStream !== 'function') throw Error('Trình duyệt không hỗ trợ giải nén XLSX. Hãy dùng Chrome hoặc Edge mới.');
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks = []; let size = 0;
      try {
        while (true) {
          const {done,value} = await reader.read(); if (done) break;
          size += value.length;
          if (size > e.size || size > 24 * 1024 * 1024) throw Error('XLSX giải nén vượt giới hạn.');
          chunks.push(value);
        }
      } finally { await reader.cancel().catch(() => {}); }
      if (size !== e.size) throw Error('Kích thước XLSX không hợp lệ.');
      return new Blob(chunks).text();
    }
    return {entries, text};
  }
  function xml(text) {
    const d = new DOMParser().parseFromString(text, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw Error('XML trong XLSX bị hỏng.');
    return d;
  }
  const elems = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
  const txt = (node, name) => elems(node, name)[0]?.textContent || '';
  const richText = node => elems(node, 't').filter(t => t.parentNode?.localName !== 'rPh').map(t => t.textContent).join('');
  async function readWorkbook(file) {
    if (file.size > 24 * 1024 * 1024) throw Error('Bảng đáp án quá lớn.');
    const z = zipEntries(await file.arrayBuffer());
    const shared = await z.text('xl/sharedStrings.xml');
    const strings = shared ? elems(xml(shared), 'si').map(richText) : [];
    let sheetName = 'xl/worksheets/sheet1.xml';
    const wb = await z.text('xl/workbook.xml'), rel = await z.text('xl/_rels/workbook.xml.rels');
    if (wb && rel) {
      const first = elems(xml(wb), 'sheet')[0];
      const id = first?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id') || first?.getAttribute('r:id');
      const target = elems(xml(rel), 'Relationship').find(r => r.getAttribute('Id') === id)?.getAttribute('Target');
      if (target) {
        const raw = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
        const parts = [];
        for (const part of raw.split('/')) { if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part); }
        sheetName = parts.join('/');
      }
    }
    if (!z.entries.has(sheetName)) sheetName = Array.from(z.entries.keys()).find(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n));
    if (!sheetName) throw Error('Không tìm thấy trang tính đáp án.');
    const doc = xml(await z.text(sheetName));
    return elems(doc,'row').map(row => {
      const values = ['', '', '', '']; let ci = 0;
      for (const cell of elems(row, 'c')) {
        const ref = cell.getAttribute('r') || '', letters = ref.match(/^[A-Z]+/i)?.[0]?.toUpperCase();
        if (letters) ci = [...letters].reduce((n,c) => n * 26 + c.charCodeAt(0)-64,0) - 1;
        if (ci < 4) {
          const type = cell.getAttribute('t'), value = txt(cell, 'v');
          values[ci] = type === 's' ? (strings[Number(value)] ?? '') : type === 'inlineStr' ? richText(cell) : value;
        }
        ci++;
      }
      return values;
    });
  }

  function db() {
    return dbPromise ||= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore('meta', {keyPath:'id'});
        for (const name of ['groups','assets']) d.createObjectStore(name,{keyPath:'id'}).createIndex('generation','generation');
        d.createObjectStore('progress', {keyPath:'id'});
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error || Error('Không mở được bộ nhớ thư viện.')); };
      req.onblocked = () => reject(Error('Thư viện đang được mở trong tab khác.'));
    });
  }
  async function transaction(stores, mode, fn) {
    const d = await db();
    return new Promise((resolve,reject) => {
      const tx = d.transaction(stores,mode);
      let req;
      try { req = fn(tx); }
      catch (error) { tx.abort(); reject(error); return; }
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error || Error('Không thể lưu thư viện.'));
      tx.onabort = () => reject(tx.error || Error('Đã dừng thao tác lưu thư viện.'));
    });
  }
  const get = (store,id) => transaction([store],'readonly',t => t.objectStore(store).get(id));
  const all = store => transaction([store],'readonly',t => t.objectStore(store).getAll());
  const put = (store,value) => transaction([store],'readwrite',t => t.objectStore(store).put(value));
  const byGeneration = (store,generation) => transaction([store],'readonly',t => t.objectStore(store).index('generation').getAll(generation));
  const assetKey = (generation,path) => generation + '|' + path;
  const progressKey = (group,item,q) => group + '|' + item + '|' + q;
  async function clearGeneration(generation) {
    if (!generation) return;
    await transaction(['groups','assets'],'readwrite',t => {
      for (const name of ['groups','assets']) {
        const store = t.objectStore(name), req = store.index('generation').openKeyCursor(IDBKeyRange.only(generation));
        req.onsuccess = () => { const cursor = req.result; if (cursor) { store.delete(cursor.primaryKey); cursor.continue(); } };
      }
    });
  }

  async function folderFiles(directory) {
    const files = [];
    async function walk(handle, prefix) {
      for await (const [name, child] of handle.entries()) {
        const path = prefix ? prefix + '/' + name : name;
        if (child.kind === 'directory') await walk(child,path);
        else if (selectedExt.test(name)) {
          const file = await child.getFile();
          files.push({name,relativePath:path,size:file.size,file});
        }
      }
    }
    await walk(directory,'');
    return files;
  }
  const fileDescriptors = files => Array.from(files).filter(f => selectedExt.test(f.name)).map(file => ({name:file.name,relativePath:pathOf(file),size:file.size,file}));
  function storedGroup(group,generation) {
    const asset = f => f ? pathOf(f) : null;
    return {id:assetKey(generation,group.id),generation,groupId:group.id,band:group.band,skill:group.skill,part:group.part,
      items:group.items.map(item => ({id:item.id,pdf:asset(item.pdf),transcript:asset(item.transcript),sharedAudio:asset(item.sharedAudio),
        questions:item.questions.map(q => ({number:q.number,answer:q.answer,choiceCount:q.choiceCount,audio:asset(q.audio)}))}))};
  }
  function groupAssets(group) {
    const assets = new Map();
    for (const item of group.items) for (const f of [item.pdf,item.transcript,item.sharedAudio,...item.questions.map(q => q.audio)]) if (f) assets.set(pathOf(f),f);
    return assets;
  }
  async function importBank(ctx,descriptors,handle) {
    if (!window.SCTOPModel) throw Error('Thiếu mô-đun SC-TOP. Hãy cập nhật website.');
    if (!descriptors.length) throw Error('Không có PDF, MP3 hoặc XLSX trong thư mục đã chọn.');
    const plan = await window.SCTOPModel.planLibrary(descriptors, f => readWorkbook(f.file));
    if (!plan.groups.length) throw Error('Không tìm thấy nhóm đề có PDF và đáp án khớp. Hãy chọn thư mục TOCFL-SCTOP. ' + (plan.warnings[0] || ''));
    const old = await get('meta','active');
    if (old?.stats && (plan.stats.groups < old.stats.groups || plan.stats.questions < old.stats.questions) &&
        !window.confirm(`Thư mục mới chỉ có ${plan.stats.questions} câu / ${plan.stats.groups} nhóm, ít hơn thư viện hiện tại. Thay thế thư viện bằng dữ liệu này?`)) {
      throw Error('Đã giữ nguyên thư viện hiện tại.');
    }
    if (!handle) {
      const estimate = await navigator.storage?.estimate?.().catch(() => null);
      if (estimate?.quota && estimate.quota - (estimate.usage || 0) < plan.stats.assetBytes * 1.06) {
        throw Error('Bộ nhớ trình duyệt không đủ để sao chép ' + humanBytes(plan.stats.assetBytes) + '. Dùng nút Chọn thư mục trong Chrome/Edge để đọc trực tiếp từ ổ đĩa.');
      }
    }
    await navigator.storage?.persist?.().catch(() => false);
    const generation = Date.now() + '-' + Math.random().toString(36).slice(2);
    try {
      for (const [i,group] of plan.groups.entries()) {
        message(ctx, `Đang ${handle ? 'lập chỉ mục' : 'lưu'} nhóm ${i+1}/${plan.groups.length}: ${group.band} · ${group.part}`);
        const value = storedGroup(group,generation), assets = handle ? [] : Array.from(groupAssets(group));
        await transaction(['groups','assets'],'readwrite',t => {
          t.objectStore('groups').put(value);
          const store = t.objectStore('assets');
          for (const [path,desc] of assets) store.put({id:assetKey(generation,path),generation,path,blob:desc.file});
        });
      }
      const meta = {id:'active',generation,mode:handle?'folder':'copy',handle:handle||null,stats:plan.stats,warnings:plan.warnings,createdAt:Date.now()};
      await put('meta',meta);
    } catch (error) {
      await clearGeneration(generation).catch(() => {});
      throw error;
    }
    if (old?.generation) await clearGeneration(old.generation).catch(() => {});
    await load(ctx);
    message(ctx, `Đã nhập ${plan.stats.questions.toLocaleString('vi-VN')} câu · ${plan.stats.groups} nhóm.`);
  }
  async function load(ctx) {
    ctx.meta = await get('meta','active');
    ctx.groups = ctx.meta ? await byGeneration('groups',ctx.meta.generation) : [];
    ctx.groups.sort((a,b) => BANDS.indexOf(a.band)-BANDS.indexOf(b.band) || Object.values(window.SCTOPModel?.PARTS || {}).flat().indexOf(a.part)-Object.values(window.SCTOPModel?.PARTS || {}).flat().indexOf(b.part));
    ctx.progress = new Map((await all('progress')).map(p=>[p.id,p]));
    ctx.permission = ctx.meta?.mode !== 'folder' ? 'granted' : await ctx.meta.handle.queryPermission({mode:'read'}).catch(()=> 'prompt');
  }
  async function authorize(ctx) {
    if (!ctx.meta || ctx.meta.mode !== 'folder') return true;
    if (ctx.permission === 'granted') return true;
    ctx.permission = await ctx.meta.handle.requestPermission({mode:'read'});
    return ctx.permission === 'granted';
  }
  async function readAsset(ctx,path) {
    if (!path) return null;
    if (ctx.meta.mode === 'copy') {
      const record = await get('assets',assetKey(ctx.meta.generation,path));
      if (!record?.blob) throw Error('Không tìm thấy tệp trong thư viện: ' + path);
      return record.blob;
    }
    let handle = ctx.meta.handle;
    const parts = path.split('/');
    for (const part of parts.slice(0,-1)) handle = await handle.getDirectoryHandle(part);
    return (await handle.getFileHandle(parts.at(-1))).getFile();
  }

  async function imagePages(ctx,path) {
    if (!path) return [];
    if (!window.LLSCTOPImages) throw Error('Thiếu bộ hiển thị ảnh. Hãy tải lại Learning Language.');
    const key = ctx.meta.generation + '|' + path;
    if (ctx.imageCache.has(key)) {
      const cached = ctx.imageCache.get(key); ctx.imageCache.delete(key); ctx.imageCache.set(key,cached); return cached;
    }
    const pending = readAsset(ctx,path).then(blob=>window.LLSCTOPImages.render(blob));
    ctx.imageCache.set(key,pending);
    // Keep only a few recently viewed PDFs as images. Existing file storage and
    // the official source PDFs are unchanged; temporary images stay on device.
    while (ctx.imageCache.size > 4) ctx.imageCache.delete(ctx.imageCache.keys().next().value);
    try { return await pending; }
    catch (error) { if(ctx.imageCache.get(key)===pending)ctx.imageCache.delete(key); throw error; }
  }
  function pageImages(ctx,pages,label) {
    return `<div class="sctop-page-stack">${pages.map(page=>{const u=url(ctx,page.blob), caption=`${label} · trang ${page.page}/${page.total}`;return `<figure class="sctop-page">${page.total>1?`<figcaption>${h(caption)}</figcaption>`:''}<a class="sctop-page-link" href="${u}" target="_blank" rel="noopener" aria-label="${h(caption+' — mở ảnh lớn')}"><img class="sctop-page-image" src="${u}" width="${page.width}" height="${page.height}" alt="${h(caption)}" decoding="async" draggable="false"></a></figure>`}).join('')}</div>`;
  }

  function style() {
    if (document.getElementById('sctop-style')) return;
    const css = document.createElement('style'); css.id='sctop-style'; css.textContent=`
      .sctop-ui{border:1px solid rgba(120,135,160,.38);border-radius:16px;padding:16px;margin:12px 0 20px;display:grid;grid-template-columns:minmax(0,1fr);gap:10px;min-width:0;max-width:100%;box-sizing:border-box}.sctop-ui>div{min-width:0}
      .sctop-ui h3,.sctop-ui h4,.sctop-ui p{margin:0}.sctop-ui h3{font-size:1.25rem}.sctop-muted{opacity:.76;font-size:.92rem;line-height:1.5}
      .sctop-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.sctop-ui button{cursor:pointer}.sctop-ui button:disabled{cursor:default;opacity:.65}
      .sctop-status{font-size:.94rem;line-height:1.45;min-height:1.3em}.sctop-error{color:#ef795e;font-weight:600}
      .sctop-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(235px,1fr));gap:9px}.sctop-group{display:grid;gap:8px;padding:12px;border:1px solid rgba(120,135,160,.32);border-radius:12px;min-width:0}
      .sctop-grid .sctop-group button{text-align:left}.sctop-pill{font-size:.78rem;letter-spacing:.03em;font-weight:700;opacity:.75}
      .sctop-page-stack{display:grid;gap:12px;min-width:0;margin:10px 0}.sctop-page{margin:0;min-width:0;max-width:100%;text-align:center}.sctop-page figcaption{font-size:.78rem;opacity:.75;margin:2px 0 6px}.sctop-page-link{display:block;max-width:100%;line-height:0;cursor:zoom-in}.sctop-page-image{display:block;max-width:min(100%,1000px);height:auto;width:auto;margin:0 auto;background:#fff;border-radius:8px;box-sizing:border-box}.sctop-material{min-width:0;max-width:100%}.sctop-audio{display:grid;gap:6px;margin:8px 0}
      .sctop-answers{display:flex;gap:8px;flex-wrap:wrap}.sctop-answers button{min-width:45px;min-height:42px;font-weight:700}.sctop-answers .sctop-correct{border:2px solid #28a66a}.sctop-answers .sctop-wrong{border:2px solid #e25959}
      .sctop-ui audio{width:100%;max-width:520px}.sctop-meter{height:6px;border-radius:8px;background:#8492ab40;overflow:hidden}.sctop-meter>div{height:100%;background:#3fbd9a}
      .sctop-ui details{font-size:.88rem;word-break:break-word}.sctop-ui li{margin:.25em 0}.sctop-ui select{max-width:100%}@media(max-width:600px){.sctop-ui{padding:10px;border-radius:12px}.sctop-page-stack{gap:8px}.sctop-page-image{max-width:100%}.sctop-answers button{min-width:48px;min-height:48px}}`; document.head.append(css);
  }
  const alive = ctx => current === ctx && ctx.root.isConnected;
  const $ = (ctx,id) => ctx.root.querySelector('#'+id);
  function message(ctx,text,error=false) {
    ctx.status = text; ctx.error = error;
    const el = $(ctx,'sctop-status');
    if (el) { el.textContent = text; el.classList.toggle('sctop-error',error); }
  }
  function clearUrls(ctx) { for (const u of ctx.urls) URL.revokeObjectURL(u); ctx.urls=[]; }
  function url(ctx,blob) { const u = URL.createObjectURL(blob); ctx.urls.push(u); return u; }
  function shell(ctx,body) {
    if (!alive(ctx)) return;
    clearUrls(ctx);
    ctx.root.innerHTML = `<section class="sctop-ui"><div>${body}</div><div id="sctop-status" class="sctop-status${ctx.error?' sctop-error':''}" role="status">${h(ctx.status)}</div></section>`;
  }
  function bind(ctx,id,fn) { const el=$(ctx,id); if(el) el.onclick = () => { try { Promise.resolve(fn()).catch(e=>message(ctx,e?.message||String(e),true)); } catch(e) { message(ctx,e?.message||String(e),true); } }; }
  const groupRows = g => g.items.flatMap(item => item.questions.map(q=>({item,q,id:progressKey(g.groupId,item.id,q.number)})));
  function renderHome(ctx) {
    ctx.session = null;
    const s = ctx.meta?.stats, groups = ctx.groups.filter(g=>ctx.filter==='all'||g.band===ctx.filter), folderMode = ctx.meta?.mode === 'folder';
    shell(ctx, `<div class="sctop-pill">SC-TOP · THƯ VIỆN GỐC RIÊNG TƯ</div><h3>Nhập tự động toàn bộ ngân hàng TOCFL</h3><p class="sctop-muted">Chọn thư mục <b>TOCFL-SCTOP</b> đã giải nén một lần. Hệ thống ghép PDF, đáp án Excel, audio và transcript theo mã chính thức; không tải tài liệu lên mạng.</p>
      <div class="sctop-bar" style="margin:12px 0"><button type="button" class="primary" id="sctop-pick">${s?'Cập nhật từ thư mục':'＋ Chọn thư mục TOCFL-SCTOP'}</button><button type="button" id="sctop-copy">Nhập bản sao vào trình duyệt</button><input hidden type="file" id="sctop-folder" webkitdirectory multiple></div>
      <p class="sctop-muted">Chrome/Edge trên máy tính đọc trực tiếp từ thư mục (không nhân đôi tệp); chế độ bản sao cần đủ dung lượng trình duyệt. Tệp và tiến độ không đồng bộ sang thiết bị khác.</p>
      ${s?`<p style="margin:10px 0"><b>${s.questions.toLocaleString('vi-VN')} câu</b> · ${s.groups}/22 nhóm · ${s.items.toLocaleString('vi-VN')} PDF đề · ${humanBytes(s.assetBytes)} · ${folderMode?'Đọc từ ổ đĩa':'Đã lưu bản sao'}</p>${folderMode&&ctx.permission!=='granted'?'<div class="sctop-bar"><button type="button" id="sctop-connect">Cho phép đọc lại thư mục</button><span class="sctop-muted">Trình duyệt yêu cầu quyền đọc lại; không cần nhập lại dữ liệu.</span></div>':''}
      ${ctx.meta.warnings?.length?`<details style="margin:8px 0"><summary>${s.missingPdf||0} PDF không tìm thấy · ${ctx.meta.warnings.length} cảnh báo ghép tệp</summary><ul>${ctx.meta.warnings.map(w=>`<li>${h(w)}</li>`).join('')}</ul></details>`:''}
      <div class="sctop-bar" style="margin:12px 0"><label>Trình độ <select id="sctop-filter">${[['all','Tất cả'],...BANDS.map(b=>[b,b==='Novice'?b:'Band '+b])].map(([id,label])=>`<option value="${id}" ${ctx.filter===id?'selected':''}>${label}</option>`).join('')}</select></label></div>
      <div class="sctop-grid">${groups.map(g=>{const rows=groupRows(g), attempted=rows.filter(r=>ctx.progress.has(r.id)).length, missed=rows.filter(r=>ctx.progress.get(r.id)?.correct===false).length;return `<article class="sctop-group"><span class="sctop-pill">${h(g.band)} · ${g.skill==='L'?'NGHE':'ĐỌC'}</span><h4>${h(g.part.replace(/^[LR]_/,''))}</h4><p class="sctop-muted">${rows.length} câu · ${attempted} đã làm · ${missed} câu sai</p><div class="sctop-meter"><div style="width:${rows.length?100*attempted/rows.length:0}%"></div></div><div class="sctop-bar"><button type="button" data-sctop-group="${h(g.groupId)}">Học nhóm này →</button>${missed?`<button type="button" data-sctop-mistakes="${h(g.groupId)}">Ôn câu sai</button>`:''}</div></article>`}).join('')||'<p>Chưa có nhóm đề ở trình độ này.</p>'}</div>`:'<p style="margin:14px 0" class="sctop-muted">Chưa nhập tài liệu chính thức. Không phải chọn từng tệp.</p>'}`);
    const input = $(ctx,'sctop-folder');
    const picker=$(ctx,'sctop-pick');
    if(picker) picker.onclick = async () => {
      if(ctx.busy)return;
      if(typeof window.showDirectoryPicker !== 'function'){ input?.click(); return; }
      try { const handle=await window.showDirectoryPicker({mode:'read',id:'ll-sctop'}); await runImport(ctx,()=>folderFiles(handle),handle); }
      catch(e){ if(e.name!=='AbortError')message(ctx,e.message||String(e),true); }
    };
    bind(ctx,'sctop-copy',()=>input?.click());
    if(input)input.onchange=()=>{const selected=Array.from(input.files||[]); if(selected.length)runImport(ctx,()=>fileDescriptors(selected),null).catch(e=>message(ctx,e.message||String(e),true)); input.value='';};
    bind(ctx,'sctop-connect',async()=>{if(!await authorize(ctx))throw Error('Chưa được phép đọc thư mục.');message(ctx,'Đã kết nối thư mục.');renderHome(ctx);});
    const filter=$(ctx,'sctop-filter');if(filter)filter.onchange=()=>{ctx.filter=filter.value;renderHome(ctx);};
    ctx.root.querySelectorAll('[data-sctop-group]').forEach(b=>b.onclick=()=>openGroup(ctx,b.dataset.sctopGroup,false).catch(e=>message(ctx,e.message||String(e),true)));
    ctx.root.querySelectorAll('[data-sctop-mistakes]').forEach(b=>b.onclick=()=>openGroup(ctx,b.dataset.sctopMistakes,true).catch(e=>message(ctx,e.message||String(e),true)));
  }
  async function runImport(ctx,produce,handle) {
    if(ctx.busy)return;ctx.busy=true;
    const controls=['sctop-pick','sctop-copy'].map(id=>$(ctx,id));controls.forEach(b=>{if(b)b.disabled=true;});
    try {message(ctx,'Đang kiểm tra thư mục và ghép bảng đáp án…');await importBank(ctx,await produce(),handle);}
    finally {ctx.busy=false;renderHome(ctx);}
  }
  async function openGroup(ctx,id,mistakes) {
    if(ctx.busy)return;
    if(!await authorize(ctx))throw Error('Chưa được phép đọc thư mục. Hãy cho phép truy cập hoặc chọn lại thư mục.');
    const group=ctx.groups.find(g=>g.groupId===id);if(!group)return;
    const rows=groupRows(group).filter(r=>!mistakes||ctx.progress.get(r.id)?.correct===false);
    if(!rows.length){message(ctx,'Không có câu để luyện.');return;}
    const first=mistakes?0:rows.findIndex(r=>!ctx.progress.has(r.id));
    ctx.session={group,rows,index:first<0?0:first,selected:null,mistakes};ctx.status='';ctx.error=false;
    await renderQuestion(ctx);
  }
  async function renderQuestion(ctx) {
    const s=ctx.session;if(!s||!alive(ctx))return;
    const row=s.rows[s.index], {item,q}=row, selected=s.selected, revealed=!!selected, ticket=++ctx.ticket;
    shell(ctx, `<div class="sctop-bar"><button type="button" id="sctop-back">← Thư viện</button><span class="sctop-pill">${h(s.group.band)} · ${s.group.skill==='L'?'NGHE':'ĐỌC'}</span></div><h3>${h(s.group.part.replace(/^[LR]_/,''))}</h3><p class="sctop-muted">Câu ${s.index+1}/${s.rows.length} · Mã đề ${h(item.id)} · Câu thứ ${q.number}/${item.questions.length} trong đề gốc</p><div class="sctop-meter" style="margin:8px 0"><div style="width:${100*(s.index+(revealed?1:0))/s.rows.length}%"></div></div>
      <div id="sctop-material" class="sctop-material" aria-live="polite"><p class="sctop-muted">Đang mở ảnh đề và audio gốc…</p></div><p style="margin:10px 0">Chọn đáp án đúng theo câu thứ ${q.number} hiển thị trong ảnh.</p><div class="sctop-answers">${'ABCDEF'.slice(0,q.choiceCount).split('').map(a=>`<button type="button" data-sctop-answer="${a}" disabled class="${revealed?(a===q.answer?'sctop-correct':a===selected?'sctop-wrong':''):''}">${a}</button>`).join('')}</div>
      ${revealed?`<p style="margin:10px 0"><b>${selected===q.answer?'✓ Chính xác':'✗ Chưa đúng'}</b> · Đáp án chính thức: <b>${h(q.answer)}</b></p><div id="sctop-transcript"></div>`:''}
      <div class="sctop-bar" style="margin-top:12px"><button type="button" id="sctop-prev" ${s.index===0?'disabled':''}>← Câu trước</button><button type="button" class="primary" id="sctop-next">${s.index+1===s.rows.length?'Về thư viện':revealed?'Câu tiếp →':'Bỏ qua →'}</button></div>`);
    bind(ctx,'sctop-back',()=>{ctx.status='';renderHome(ctx);});
    bind(ctx,'sctop-prev',()=>{if(s.index){s.index--;s.selected=null;ctx.status='';return renderQuestion(ctx);}});
    bind(ctx,'sctop-next',()=>{if(s.index+1===s.rows.length){ctx.status='Đã đến cuối danh sách.';renderHome(ctx);return;}s.index++;s.selected=null;ctx.status='';return renderQuestion(ctx);});
    ctx.root.querySelectorAll('[data-sctop-answer]').forEach(b=>b.onclick=async()=>{
      if(s.selected)return;s.selected=b.dataset.sctopAnswer;
      ctx.root.querySelectorAll('[data-sctop-answer]').forEach(x=>x.disabled=true);
      const old=ctx.progress.get(row.id), record={id:row.id,group:s.group.groupId,correct:s.selected===q.answer,answer:s.selected,attempts:(old?.attempts||0)+1,at:Date.now()};
      ctx.progress.set(row.id,record);
      try{await put('progress',record);}catch(e){message(ctx,'Không lưu được tiến độ: '+(e.message||e),true);}
      await renderQuestion(ctx);
    });
    try {
      const [pages,common,audio] = await Promise.all([imagePages(ctx,item.pdf),readAsset(ctx,item.sharedAudio),readAsset(ctx,q.audio)]);
      if(!alive(ctx)||ctx.session!==s||ctx.ticket!==ticket)return;
      const audioTags=[];
      if(common)audioTags.push(`<label>Audio đoạn chung<br><audio controls preload="none" src="${url(ctx,common)}"></audio></label>`);
      if(audio&&q.audio!==item.sharedAudio)audioTags.push(`<label>Audio câu hỏi gốc<br><audio controls preload="none" src="${url(ctx,audio)}"></audio></label>`);
      $(ctx,'sctop-material').innerHTML=`${audioTags.length?`<div class="sctop-audio">${audioTags.join('')}</div>`:''}${pageImages(ctx,pages,'Ảnh đề gốc')}`;
      if(!revealed)ctx.root.querySelectorAll('[data-sctop-answer]').forEach(b=>b.disabled=false);
      if(revealed&&item.transcript&&$(ctx,'sctop-transcript')) {
        $(ctx,'sctop-transcript').innerHTML='<details><summary>Xem transcript gốc</summary><p class="sctop-muted">Đang tạo ảnh transcript…</p><div id="sctop-transcript-images"></div></details>';
        try {
          const scriptPages=await imagePages(ctx,item.transcript);
          if(!alive(ctx)||ctx.session!==s||ctx.ticket!==ticket)return;
          const host=$(ctx,'sctop-transcript-images');if(host){host.previousElementSibling?.remove();host.innerHTML=pageImages(ctx,scriptPages,'Ảnh transcript gốc');}
        } catch(error) {if(alive(ctx)&&ctx.session===s&&ctx.ticket===ticket){const host=$(ctx,'sctop-transcript-images');if(host){host.previousElementSibling?.remove();host.textContent='Không mở được ảnh transcript: '+(error.message||error);}}}
      }
    } catch(e) {if(alive(ctx)&&ctx.ticket===ticket){message(ctx,'Không đọc được tệp gốc: '+(e.message||e)+'. Kiểm tra thư mục hoặc quyền đọc.',true); const el=$(ctx,'sctop-material');if(el)el.textContent='Không mở được tài liệu gốc.';}}
  }
  async function mount(root,band) {
    if(!root)return;
    if(current)clearUrls(current);
    const ctx={root,band,filter:'all',urls:[],groups:[],progress:new Map(),imageCache:new Map(),status:'Đang đọc thư viện…',error:false,busy:false,ticket:0};current=ctx;style();
    shell(ctx,'<h3>Thư viện chính thức SC-TOP</h3>');
    try {await load(ctx);ctx.status='';renderHome(ctx);} catch(e){message(ctx,e.message||String(e),true);}
  }
  window.LLSCTOP = {mount,readWorkbook,importFiles:files=>current?runImport(current,()=>fileDescriptors(files),null):Promise.reject(Error('Library is not mounted.'))};
})();
