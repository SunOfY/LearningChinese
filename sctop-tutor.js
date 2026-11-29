/* SC-TOP after-answer learning aid. Local text analysis first; Groq is opt-in. */
(() => {
  'use strict';
  const sourceUrl = document.currentScript?.src || document.baseURI;
  const HAN = /\p{Script=Han}/u;
  const seeds = [
    ['這','zhè','đây, này'],['那','nà','đó, kia'],['這個','zhè ge','cái này'],['那個','nà ge','cái đó'],['是','shì','là'],['不是','bú shì','không phải là'],['我','wǒ','tôi'],['你','nǐ','bạn'],['他','tā','anh ấy'],['她','tā','cô ấy'],['我們','wǒ men','chúng tôi'],['你們','nǐ men','các bạn'],['他們','tā men','họ'],['她們','tā men','họ'],['的','de','trợ từ chỉ sở hữu'],['我的','wǒ de','của tôi'],['你的','nǐ de','của bạn'],['書','shū','quyển sách'],['筆','bǐ','cây bút'],['眼鏡','yǎn jìng','kính mắt'],['鉛筆','qiān bǐ','bút chì'],['原子筆','yuán zǐ bǐ','bút bi'],['手機','shǒu jī','điện thoại di động'],['杯子','bēi zi','cái cốc'],['水','shuǐ','nước'],['茶','chá','trà'],['喝','hē','uống'],['吃','chī','ăn'],['要','yào','muốn, cần'],['想','xiǎng','muốn, nghĩ'],['喜歡','xǐ huān','thích'],['有','yǒu','có'],['沒有','méi yǒu','không có'],['在','zài','ở, tại'],['哪裡','nǎ lǐ','đâu'],['什麼','shén me','cái gì'],['誰','shéi','ai'],['嗎','ma','trợ từ nghi vấn'],['不','bù','không'],['也','yě','cũng'],['都','dōu','đều'],['很','hěn','rất'],['好','hǎo','tốt'],['今天','jīn tiān','hôm nay'],['明天','míng tiān','ngày mai'],['昨天','zuó tiān','hôm qua'],['去','qù','đi'],['來','lái','đến'],['買','mǎi','mua'],['看','kàn','xem, nhìn'],['聽','tīng','nghe'],['說','shuō','nói'],['學生','xué shēng','học sinh, sinh viên'],['老師','lǎo shī','giáo viên'],['學校','xué xiào','trường học'],['朋友','péng yǒu','bạn bè'],['電腦','diàn nǎo','máy tính'],['桌子','zhuō zi','cái bàn'],['椅子','yǐ zi','cái ghế'],['雨傘','yǔ sǎn','ô, dù'],['衣服','yī fu','quần áo'],['咖啡','kā fēi','cà phê'],['牛奶','niú nǎi','sữa bò'],['飯','fàn','cơm'],['水果','shuǐ guǒ','trái cây'],['蘋果','píng guǒ','quả táo']
  ];
  const local = new Map(seeds.map(([word,pinyin,meaning])=>[word,{word,pinyin,meaning}]));
  const people = {'我':'tôi','你':'bạn','他':'anh ấy','她':'cô ấy','我們':'chúng tôi','你們':'các bạn','他們':'họ','她們':'họ'};
  const simpleNouns = new Map(['書','筆','眼鏡','鉛筆','原子筆','手機','杯子','電腦','桌子','椅子','雨傘','衣服','咖啡','牛奶','水','茶','飯','水果','蘋果','學生','老師','學校','朋友'].map(word=>[word,local.get(word).meaning]));
  const MAX_TEXT = 7000;
  let dictionaryPromise;
  const aiCache = new Map();

  function clean(raw) {
    return String(raw || '').replace(/\u0000/g,'').replace(/\r/g,'').split('\n')
      .map(line=>line.trim().replace(/([\p{Script=Han}])[\t \u00a0]+(?=[\p{Script=Han}])/gu,'$1'))
      .filter(Boolean).join('\n').trim().slice(0,MAX_TEXT);
  }
  function hanText(raw) { return clean(raw).split('\n').filter(line=>HAN.test(line)).join('\n'); }
  function sentenceCore(raw) {
    return raw.trim().replace(/^\s*(?:第\s*)?\d{1,4}\s*[.、．。:：)）\-]?\s*/u,'').replace(/[。！？!?，,.\s]+$/u,'').trim();
  }
  function capitalise(text) { return text.charAt(0).toLocaleUpperCase('vi')+text.slice(1); }

  async function loadDictionary() {
    if (!dictionaryPromise) dictionaryPromise = Promise.allSettled(['a1','a2','tocfl-practice'].map(async name=>{
      const response = await fetch(new URL('data/'+name+'.json',sourceUrl),{cache:'force-cache'});
      if(!response.ok) throw Error('dictionary unavailable');
      const data=await response.json();
      return data.vocabulary || data.words || [];
    })).then(results=>{
      for (const result of results) if(result.status==='fulfilled') for(const entry of result.value) {
        const word=String(entry.traditional || entry.word || '').trim();
        const pinyin=String(entry.pinyin || '').trim();
        const meaning=String(entry.meaning_vi || entry.meaning || '').trim();
        if(word&&pinyin&&meaning&&!local.has(word)) local.set(word,{word,pinyin,meaning});
      }
      return local;
    });
    return dictionaryPromise;
  }
  function tokens(raw) {
    const output=[];
    for(const chunk of clean(raw).match(/[\p{Script=Han}]+|[^\p{Script=Han}]+/gu)||[]) {
      if(!HAN.test(chunk)) { output.push({word:chunk,nonChinese:true}); continue; }
      const chars=Array.from(chunk);
      for(let i=0;i<chars.length;) {
        let match=null;
        for(let n=Math.min(12,chars.length-i);n>=1;n--) if(local.has(chars.slice(i,i+n).join(''))) {match=local.get(chars.slice(i,i+n).join(''));break;}
        if(match) {output.push(match);i+=Array.from(match.word).length;}
        else {output.push({word:chars[i],unknown:true});i++;}
      }
    }
    return output;
  }
  function pinyinFor(raw) {
    const text=hanText(raw);
    if(!text)return {text:'',complete:false,method:'none'};
    if(typeof window.pinyinPro?.pinyin==='function') {
      try {
        const result=text.split('\n').map(line=>window.pinyinPro.pinyin(line,{toneType:'symbol',traditional:true,type:'string'})).join('\n');
        if(result&&result!==text)return {text:result,complete:!HAN.test(result),method:'auto'};
      } catch(_){}
    }
    const values=tokens(text);
    return {text:values.map(v=>v.nonChinese?v.word:v.pinyin||`[${v.word}]`).join(' ').replace(/ +([。！？、，,.!?：:])/gu,'$1').replace(/[ \t]+\n[ \t]+/g,'\n').trim(),complete:!values.some(v=>v.unknown),method:'dictionary'};
  }
  function glossary(raw) {
    const seen=new Set();return tokens(raw).filter(x=>x.meaning&&!seen.has(x.word)&&seen.add(x.word)).slice(0,36);
  }

  // Only translate tightly constrained beginner patterns with known lexemes.
  // Never join arbitrary dictionary meanings into a supposed full translation.
  function knownSentence(raw,officialAnswer,skill) {
    const line=sentenceCore(raw);
    let m=/^(這個|那個|這|那)(是|不是)(我|你|他|她|我們|你們|他們|她們)的(.+)$/u.exec(line);
    if(m&&simpleNouns.has(m[4])) {
      const demonstrative=/^這/u.test(m[1])?'Đây':'Đó', negative=m[2]==='不是';
      return {
        meaning:`${demonstrative} ${negative?'không phải là':'là'} ${simpleNouns.get(m[4])} của ${people[m[3]]}.`,
        grammar:`${m[1]} (${demonstrative.toLocaleLowerCase('vi')}) + ${m[2]} (${negative?'không phải là':'là'}) + ${m[3]}的 (của ${people[m[3]]}) + ${m[4]} (${simpleNouns.get(m[4])}). 的 đứng trước danh từ để biểu thị sở hữu.`,
        note:skill==='L'?`Từ khóa ${m[4]} nghĩa là ${simpleNouns.get(m[4])}. Nghe và đối chiếu hình/đáp án ${officialAnswer} trong đề gốc; không tự suy đoán những hình còn lại.`:''
      };
    }
    m=/^(這個|那個|這|那)(是|不是)(.+)$/u.exec(line);
    if(m&&simpleNouns.has(m[3]))return {meaning:`${/^這/u.test(m[1])?'Đây':'Đó'} ${m[2]==='不是'?'không phải là':'là'} ${simpleNouns.get(m[3])}.`,grammar:'這/那 + 是/不是 + danh từ: xác định hoặc phủ định sự vật.',note:skill==='L'?`Từ khóa: ${m[3]} — ${simpleNouns.get(m[3])}. Đối chiếu với đáp án chính thức ${officialAnswer}.`:''};
    m=/^(我|你|他|她|我們|你們|他們|她們)(要|想|喜歡)(喝|吃|買|看)(.+)$/u.exec(line);
    if(m&&simpleNouns.has(m[4]))return {meaning:`${capitalise(people[m[1]])} ${m[2]==='喜歡'?'thích':'muốn'} ${local.get(m[3]).meaning.split(',')[0]} ${simpleNouns.get(m[4])}.`,grammar:'Chủ ngữ + 要/想/喜歡 + động từ + tân ngữ.',note:skill==='L'?`Từ khóa ${m[4]} — ${simpleNouns.get(m[4])}. Đối chiếu đáp án chính thức ${officialAnswer}.`:''};
    m=/^(我|你|他|她|我們|你們|他們|她們)(有|沒有)(.+)$/u.exec(line);
    if(m&&simpleNouns.has(m[3]))return {meaning:`${capitalise(people[m[1]])} ${m[2]==='沒有'?'không có':'có'} ${simpleNouns.get(m[3])}.`,grammar:'Chủ ngữ + 有/沒有 + danh từ: có hoặc không có.',note:''};
    return null;
  }
  function grammarHints(raw) {
    const hints=[];
    if(/(?:我|你|他|她|我們|你們|他們|她們)的/u.test(raw))hints.push('Đại từ + 的 + danh từ: chỉ quan hệ sở hữu (我的書 = sách của tôi).');
    if(/(?:這|那)(?:個)?(?:是|不是)/u.test(raw))hints.push('這/那 + 是/不是 + danh từ: đây/đó là hoặc không phải là…');
    if(/嗎[？?]?/u.test(raw))hints.push('嗎 ở cuối câu thường biến câu trần thuật thành câu hỏi có/không.');
    if(/(?:要|想)(?:吃|喝|去|買|看|學)/u.test(raw))hints.push('要/想 + động từ: muốn hoặc dự định làm gì.');
    return hints;
  }

  function elem(tag,text,cls) {const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
  function append(parent,tag,text,cls) {const e=elem(tag,text,cls);parent.append(e);return e;}
  function style() {
    if(document.getElementById('sctop-tutor-style'))return;
    const sheet=elem('style');sheet.id='sctop-tutor-style';sheet.textContent=`
      .sctop-tutor{margin:16px 0 10px;padding:14px;border:1px solid rgba(35,143,127,.34);border-radius:14px;display:grid;gap:12px;min-width:0;line-height:1.55;color:inherit;background:rgba(35,143,127,.035)}
      .sctop-tutor h4,.sctop-tutor h5,.sctop-tutor p{margin:0}.sctop-tutor h4{font-size:1.08rem}.sctop-tutor h5{font-size:.9rem;color:#168476}.sctop-tutor .tutor-card{display:grid;gap:6px;padding:12px;border:1px solid rgba(120,135,160,.25);border-radius:10px;background:var(--card,transparent);min-width:0}
      .sctop-tutor .tutor-zh{white-space:pre-wrap;overflow-wrap:anywhere;font-size:1.2rem;font-weight:600;line-height:1.65}.sctop-tutor .tutor-pinyin{white-space:pre-wrap;overflow-wrap:anywhere;color:#167c70;font-size:1rem}.sctop-tutor .tutor-muted{font-size:.85rem;opacity:.76}.sctop-tutor .tutor-glossary{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,138px),1fr));gap:6px}.sctop-tutor .tutor-word{padding:7px 8px;border:1px solid rgba(120,135,160,.24);border-radius:8px;overflow-wrap:anywhere}.sctop-tutor .tutor-ai-text{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:0}.sctop-tutor .tutor-ai-button{width:max-content;max-width:100%;white-space:normal}.sctop-tutor .tutor-meaning{font-size:1rem;font-weight:600}.sctop-tutor .tutor-status{font-size:.86rem;line-height:1.4}.sctop-tutor .tutor-grammar{margin:0;padding-left:18px}.sctop-tutor .tutor-grammar li{margin:2px 0}`;document.head.append(sheet);
  }
  function sourceCard(root,title,raw,officialAnswer,skill) {
    const text=hanText(raw);if(!text)return;
    const card=append(root,'section',null,'tutor-card');append(card,'h5',title);
    const zh=append(card,'div',text,'tutor-zh');zh.lang='zh-Hant';
    const py=pinyinFor(text);
    if(py.text){append(card,'div',py.text,'tutor-pinyin');if(!py.complete)append(card,'p','Pinyin tra từ điển chưa đầy đủ; ký tự trong ngoặc vuông chưa nhận dạng được.','tutor-muted');}
    const lines=text.split('\n').map(x=>knownSentence(x,officialAnswer,skill));
    if(lines.length&&lines.every(Boolean)) {
      append(card,'div',lines.map(x=>x.meaning).join('\n'),'tutor-meaning');
      append(card,'p',lines.map(x=>x.grammar).join('\n'));
      const notes=lines.map(x=>x.note).filter(Boolean);if(notes.length)append(card,'p',notes.join('\n'),'tutor-muted');
    } else {
      const known=lines.filter(Boolean);
      if(known.length)append(card,'p','Một số câu nhận dạng được: '+known.map(x=>x.meaning).join(' '),'tutor-meaning');
      append(card,'p','Bản dịch đầy đủ theo ngữ cảnh cần phần gia sư AI bên dưới. Không ghép nghĩa từ điển thành bản dịch rồi coi đó là nghĩa của cả câu.','tutor-muted');
      const hints=grammarHints(text);if(hints.length){const list=append(card,'ul',null,'tutor-grammar');for(const hint of hints)append(list,'li',hint);}
    }
  }
  function renderLocal(root,data) {
    root.replaceChildren();
    const transcript=hanText(data.transcriptText), question=hanText(data.questionText);
    if(!transcript&&!question){append(root,'p','Tệp gốc chỉ chứa ảnh hoặc không trích được văn bản. Hãy nghe audio và xem ảnh gốc; không tạo lời giải bịa đặt từ một đáp án đơn lẻ.','tutor-muted');return;}
    if(question&&question!==transcript)sourceCard(root,'Nội dung đề trích xuất từ tệp gốc',question,data.officialAnswer,data.skill);
    if(transcript)sourceCard(root,'Lời thoại gốc · Tiếng Trung & Pinyin',transcript,data.officialAnswer,data.skill);
    const words=glossary([transcript,question].filter(Boolean).join('\n'));
    if(words.length){const card=append(root,'section',null,'tutor-card');append(card,'h5','Từ vựng nhận dạng được');const grid=append(card,'div',null,'tutor-glossary');for(const w of words){const item=append(grid,'div',null,'tutor-word');const title=append(item,'b',w.word);title.lang='zh-Hant';append(item,'div',w.pinyin,'tutor-pinyin');append(item,'small',w.meaning);}}
  }
  async function requestExplanation(data,session) {
    const cfg=window.TOCFL_SUPABASE_CONFIG||{};
    const url=String(cfg.url||'').replace(/\/$/,'');
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!cfg.publishableKey)throw Error('Tài khoản đám mây chưa được cấu hình.');
    const payload={action:'explain',questionText:clean(data.questionText),transcriptText:clean(data.transcriptText),officialAnswer:String(data.officialAnswer||''),selectedAnswer:String(data.selectedAnswer||''),band:String(data.band||''),skill:String(data.skill||''),part:String(data.part||''),questionNumber:Number(data.questionNumber)||0,questionCount:Number(data.questionCount)||0};
    const key=session.user.id+'|'+JSON.stringify(payload);
    if(aiCache.has(key))return aiCache.get(key);
    const response=await fetch(url+'/functions/v1/groq-tocfl-tutor',{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
    let result={};try{result=await response.json();}catch(_){}
    if(!response.ok||result.error){const error=new Error(result.message||'Không tạo được lời giải (HTTP '+response.status+').');error.code=result.code;throw error;}
    const text=String(result.explanation||'').trim();if(!text)throw Error('AI không gửi lời giải.');
    aiCache.set(key,text);while(aiCache.size>36)aiCache.delete(aiCache.keys().next().value);
    return text;
  }
  function mount(container,input) {
    if(!container)return;
    const data={...input,questionText:clean(input?.questionText),transcriptText:clean(input?.transcriptText)};
    style();container.replaceChildren();
    const panel=append(container,'section',null,'sctop-tutor');append(panel,'h4','Hiểu đề · Hướng dẫn tiếng Việt');
    const localPane=append(panel,'div');renderLocal(localPane,data);
    void loadDictionary().then(()=>{if(panel.isConnected&&container.contains(panel))renderLocal(localPane,data);});
    if(!HAN.test(data.questionText)&&!HAN.test(data.transcriptText))return;
    const card=append(panel,'section',null,'tutor-card');append(card,'h5','Gia sư AI · Dịch toàn bộ và giải thích đáp án');
    append(card,'p','Chỉ khi bạn yêu cầu, website gửi văn bản trích từ câu hiện tại và đáp án chính thức đến Groq. Không gửi ảnh PDF, audio, cả bộ đề hay API Key của bạn.','tutor-muted');
    const button=append(card,'button','Tạo lời giải AI (đồng ý gửi văn bản)','primary tutor-ai-button');button.type='button';
    const status=append(card,'p','','tutor-status');status.setAttribute('aria-live','polite');
    const output=append(card,'div',null,'tutor-ai-text');
    button.onclick=async()=>{
      if(button.disabled)return;button.disabled=true;status.textContent='Đang kiểm tra tài khoản cá nhân…';
      try {
        const session=await window.TOCFLAuth?.ensureSession?.();
        if(!session?.user?.id||!session.access_token){status.textContent='Hãy đăng nhập Learning Language trước, rồi bấm lại nút này.';window.TOCFLAuth?.openAuth?.('signin');return;}
        if(!panel.isConnected||!container.contains(panel))return;
        status.textContent='Đang tạo lời giải tiếng Việt bằng Groq…';
        const answer=await requestExplanation(data,session);
        if(!panel.isConnected||!container.contains(panel)||window.TOCFLAuth?.getSession?.()?.user?.id!==session.user.id)return;
        status.textContent='Lời giải AI hỗ trợ học tập, cần đối chiếu nội dung gốc.';output.textContent=answer;
      } catch(error) {
        if(!panel.isConnected||!container.contains(panel))return;
        status.textContent=error?.code==='NOT_CONNECTED'?'Tài khoản chưa kết nối Groq API Key. Vào Tài khoản → Groq AI Speech cá nhân → Lưu & kiểm tra, rồi thử lại.':error?.message||String(error);
      } finally {button.disabled=false;}
    };
  }
  window.LLSCTOPTutor=Object.freeze({mount,clean,pinyinFor,glossary,knownSentence});
})();
