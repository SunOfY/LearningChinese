/* Account-scoped SC-TOP attempt synchronization; no question assets are sent. */
(() => {
  'use strict';
  const table='sctop_attempt_events', prefix='ll-sctop-pending-v1:';
  const config=()=>window.TOCFL_SUPABASE_CONFIG||{};
  async function session(expected) {
    const auth=window.TOCFLAuth;
    let s=auth?.getSession?.();
    if(s?.user && (!s.expires_at || s.expires_at<=Date.now()/1000+60))s=await auth.ensureSession?.();
    if(!s?.user?.id||!s.access_token||expected&&s.user.id!==expected)return null;
    return s;
  }
  function pending(uid){try{const data=JSON.parse(localStorage.getItem(prefix+uid)||'[]');return Array.isArray(data)?data:[];}catch{return [];}}
  function savePending(uid,events){try{localStorage.setItem(prefix+uid,JSON.stringify(events));return true;}catch{return false;}}
  async function request(s,query,options={}){
    const c=config();if(!c.url||!c.publishableKey)throw Error('Chưa cấu hình đồng bộ tài khoản.');
    const headers={apikey:c.publishableKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json',...(options.headers||{})};
    const response=await fetch(String(c.url).replace(/\/$/,'')+'/rest/v1/'+table+query,{...options,headers,cache:'no-store'});
    if(!response.ok)throw Error('Đồng bộ tiến độ chưa thành công (HTTP '+response.status+').');
    return response;
  }
  async function send(s,events){
    if(!events.length)return;
    await request(s,'?on_conflict=user_id,event_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify(events)});
  }
  async function flush(s){
    const uid=s.user.id, batch=pending(uid).slice(0,100);
    if(!batch.length)return;
    await send(s,batch);
    const done=new Set(batch.map(e=>e.event_id));
    // Re-read before removing so a separate question can enqueue while sending.
    savePending(uid,pending(uid).filter(e=>!done.has(e.event_id)));
  }
  function aggregate(events){
    const map=new Map(), seen=new Set();
    for(const e of events){
      if(!e?.event_id||seen.has(e.event_id))continue;seen.add(e.event_id);
      const t=Date.parse(e.attempted_at)||0, old=map.get(e.question_key);
      if(!old){map.set(e.question_key,{id:e.question_key,group:e.group_id,correct:e.correct,answer:e.selected_answer,attempts:1,at:t,event:e.event_id});continue;}
      const attempts=old.attempts+1;
      if(t>old.at||t===old.at&&String(e.event_id)>String(old.event))map.set(e.question_key,{id:e.question_key,group:e.group_id,correct:e.correct,answer:e.selected_answer,attempts,at:t,event:e.event_id});
      else old.attempts=attempts;
    }
    return map;
  }
  async function load(){
    const s=await session();if(!s)return {userId:null,progress:new Map(),offline:false};
    const uid=s.user.id, events=[];
    try{await flush(s);}catch{}
    let offline=false;
    try{
      for(let offset=0;;offset+=1000){
        const q='?select=event_id,question_key,group_id,selected_answer,correct,attempted_at&user_id=eq.'+encodeURIComponent(uid)+'&order=attempted_at.asc,event_id.asc&limit=1000&offset='+offset;
        const rows=await (await request(s,q)).json();if(!Array.isArray(rows))throw Error('Dữ liệu tiến độ không hợp lệ.');events.push(...rows);if(rows.length<1000)break;
      }
      try{localStorage.setItem(prefix+uid+':history',JSON.stringify(events));}catch{}
    }catch{offline=true;try{const saved=JSON.parse(localStorage.getItem(prefix+uid+':history')||'[]');if(Array.isArray(saved))events.splice(0,events.length,...saved);}catch{}}
    return {userId:uid,progress:aggregate([...events,...pending(uid)]),offline};
  }
  async function record(expected,record){
    const s=await session(expected);if(!s)return {synced:false,reason:'Đăng nhập cùng tài khoản Learning Language để đồng bộ tiến độ.'};
    const uid=s.user.id,event={user_id:uid,event_id:crypto.randomUUID(),question_key:record.id,group_id:record.group,selected_answer:record.answer,correct:Boolean(record.correct),attempted_at:new Date(record.at).toISOString()};
    const queue=pending(uid);queue.push(event);const saved=savePending(uid,queue);
    try{
      if(saved)await flush(s);else await send(s,[event]);
      // Cache the new attempt locally too, so a temporarily offline reopen does not lose it.
      try{const old=JSON.parse(localStorage.getItem(prefix+uid+':history')||'[]');if(Array.isArray(old))localStorage.setItem(prefix+uid+':history',JSON.stringify([...old,event]));}catch{}
      return {synced:!pending(uid).some(e=>e.event_id===event.event_id)};
    }catch(error){return {synced:false,reason:saved?'Tiến độ đã lưu chờ đồng bộ khi có mạng.':'Không thể lưu tiến độ, vui lòng kiểm tra kết nối.'};}
  }
  window.LLSCTOPProgress={load,record};
})();
