/* Private SC-TOP storage using Google Drive's narrowly scoped OAuth drive.file.
 * No Google client secret, refresh token, or media is stored by this helper.
 */
(() => {
  'use strict';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const GIS_URL = 'https://accounts.google.com/gsi/client';
  const BASE = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  const KEY = 'll-sctop-google-client-id';
  const SCHEMA = 'learning-language-sctop-drive/v1';
  const MARK = 'sctop-v1';
  const FOLDER = 'application/vnd.google-apps.folder';
  const ROOT_NAME = 'Learning Language — SC-TOP';
  const MANIFEST_NAME = 'SC-TOP-manifest-v1.json';
  const FIELDS = 'id,name,mimeType,size,md5Checksum,sha256Checksum,appProperties,modifiedTime,createdTime,parents,shared,trashed';
  const MAX_MANIFEST = 25 * 1024 * 1024;
  const SMALL = 5 * 1024 * 1024;
  let clientOverride = '', token = '', expiresAt = 0, account = null, gisPromise, connectPromise, uploadController, authEpoch = 0;

  function err(message,code='DRIVE_ERROR',status=0) { return Object.assign(new Error(message),{code,status}); }
  function aborted() { return new DOMException('Đã dừng thao tác Google Drive.','AbortError'); }
  function checkSignal(signal) { if(signal?.aborted)throw aborted(); }
  function configuredId() { return String(window.LLSCTOP_GOOGLE_CLIENT_ID || window.TOCFL_SUPABASE_CONFIG?.googleDriveClientId || '').trim(); }
  function getClientId() { let saved=''; try{saved=localStorage.getItem(KEY)||'';}catch{} return clientOverride || saved || configuredId(); }
  function validClientId(id) { return /^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id); }
  function setClientId(value) {
    const id = String(value||'').trim();
    if(id&&!validClientId(id))throw err('Client ID không hợp lệ. Cần mã có đuôi .apps.googleusercontent.com, không phải Client Secret.','BAD_CLIENT_ID');
    const old=getClientId(); clientOverride=id;
    try{if(id)localStorage.setItem(KEY,id);else localStorage.removeItem(KEY);}catch{}
    if(old!==getClientId())disconnect();
    if(id)prepare().catch(()=>{});
    return getClientId();
  }
  function prepare() {
    if(window.google?.accounts?.oauth2?.initTokenClient)return Promise.resolve(window.google.accounts.oauth2);
    if(gisPromise)return gisPromise;
    gisPromise=new Promise((resolve,reject)=>{
      let script=document.querySelector(`script[src="${GIS_URL}"]`);
      const timer=setTimeout(()=>fail(),15000);
      const fail=()=>{clearTimeout(timer);gisPromise=undefined;reject(err('Không tải được dịch vụ đăng nhập Google. Kiểm tra mạng rồi thử lại.','GIS_LOAD'));};
      const done=()=>{if(window.google?.accounts?.oauth2?.initTokenClient){clearTimeout(timer);resolve(window.google.accounts.oauth2);}else fail();};
      if(!script){script=document.createElement('script');script.src=GIS_URL;script.async=true;script.addEventListener('load',done,{once:true});script.addEventListener('error',()=>{script.remove();fail();},{once:true});document.head.append(script);}
      else{script.addEventListener('load',done,{once:true});script.addEventListener('error',fail,{once:true});}
    });
    return gisPromise;
  }
  function isConnected() { return !!token&&Date.now()+15000<expiresAt; }
  function requireToken() {
    if(!isConnected()){token='';expiresAt=0;account=null;throw err('Phiên Google Drive chưa kết nối hoặc đã hết hạn. Hãy bấm Kết nối Google Drive rồi tiếp tục.','AUTH_REQUIRED',401);}
    return token;
  }
  function disconnect() {
    authEpoch++;token='';expiresAt=0;account=null;connectPromise=null;cancelUpload();
  }
  function connect() {
    const id=getClientId();
    if(!validClientId(id))return Promise.reject(err('Chưa có Google OAuth Client ID. Hãy nhập Client ID dành cho ứng dụng web trước.','BAD_CLIENT_ID'));
    if(isConnected()&&account)return Promise.resolve(account);
    if(connectPromise)return connectPromise;
    // Never open an asynchronous popup after a script load: mobile Safari may
    // reject it. Preload the script and require another tap if it was not ready.
    if(!window.google?.accounts?.oauth2?.initTokenClient)return prepare().then(()=>{throw err('Dịch vụ Google đã sẵn sàng. Hãy bấm Kết nối Google Drive một lần nữa.','GIS_READY');});
    const epoch=++authEpoch;
    const promise=new Promise((resolve,reject)=>{
      const oauth=window.google.accounts.oauth2;
      const fail=e=>{if(epoch===authEpoch){token='';expiresAt=0;account=null;}reject(e);};
      const client=oauth.initTokenClient({client_id:id,scope:SCOPE,include_granted_scopes:false,prompt:'select_account',
        callback:async response=>{
          if(epoch!==authEpoch){reject(aborted());return;}
          if(response?.error||!response?.access_token){fail(err('Google không cấp quyền truy cập Drive. Bạn có thể thử kết nối lại.','AUTH_DENIED'));return;}
          const granted=oauth.hasGrantedAllScopes?oauth.hasGrantedAllScopes(response,SCOPE):String(response.scope||'').split(/\s+/).includes(SCOPE);
          if(!granted){fail(err('Bạn chưa cấp quyền vào các tệp của Learning Language trên Google Drive.','AUTH_SCOPE'));return;}
          token=String(response.access_token);expiresAt=Date.now()+Math.max(0,Number(response.expires_in||3600))*1000;
          try{const value=await getAccount(true);if(epoch!==authEpoch)throw aborted();resolve(value);}catch(e){fail(e);}
        },
        error_callback:()=>fail(err('Cửa sổ đăng nhập Google bị đóng hoặc bị trình duyệt chặn. Hãy thử lại.','AUTH_POPUP'))});
      try{client.requestAccessToken({prompt:'select_account'});}catch(e){fail(err('Không mở được cửa sổ kết nối Google Drive.','AUTH_POPUP'));}
    });
    connectPromise=promise;
    promise.then(()=>{if(connectPromise===promise)connectPromise=null;},()=>{if(connectPromise===promise)connectPromise=null;});
    return promise;
  }

  const wait=(ms,signal)=>new Promise((resolve,reject)=>{checkSignal(signal);const done=()=>{signal?.removeEventListener('abort',stop);resolve();};const stop=()=>{clearTimeout(timer);reject(aborted());};const timer=setTimeout(done,ms);signal?.addEventListener('abort',stop,{once:true});});
  function allowedUrl(url) { const u=new URL(url);return u.protocol==='https:'&&(u.hostname==='www.googleapis.com'||u.hostname==='upload.googleapis.com')&&(u.pathname.startsWith('/drive/v3/')||u.pathname.startsWith('/upload/drive/v3/')); }
  async function details(response){try{return await response.clone().json();}catch{return {};}}
  function retryable(status,body){return status===429||status>=500||(status===403&&body?.error?.errors?.some(x=>['rateLimitExceeded','userRateLimitExceeded','backendError'].includes(x.reason)));}
  function apiError(status,body) {
    const reasons=body?.error?.errors?.map(x=>x.reason)||[];
    if(status===403&&reasons.includes('storageQuotaExceeded'))return err('Google Drive đã hết dung lượng. Hãy giải phóng dung lượng hoặc nâng cấp rồi tiếp tục.','STORAGE_FULL',status);
    if(status===403)return err('Google Drive từ chối quyền truy cập tệp. Kiểm tra tài khoản và quyền Learning Language.','DRIVE_FORBIDDEN',status);
    if(status===404)return err('Không tìm thấy tệp trên Google Drive. Có thể tệp đã bị xóa hoặc bạn dùng tài khoản khác.','DRIVE_MISSING',status);
    return err('Google Drive trả về lỗi HTTP '+status+'. Vui lòng thử tiếp tục.','HTTP_'+status,status);
  }
  async function request(url,options={},policy={}) {
    if(!allowedUrl(url))throw err('Địa chỉ Google Drive không hợp lệ.','BAD_URL');
    const signal=options.signal;const allowed=policy.accept||[];const tries=policy.attempts??4;
    for(let i=0;i<tries;i++){
      checkSignal(signal);const thisToken=requireToken(),epoch=authEpoch;
      let response;
      try{response=await fetch(url,{...options,cache:'no-store',credentials:'omit',redirect:'error',headers:{...(options.headers||{}),Authorization:'Bearer '+thisToken}});}
      catch(e){if(signal?.aborted||epoch!==authEpoch)throw aborted();if(i+1===tries)throw err('Kết nối Google Drive bị gián đoạn. Có thể tiếp tục mà không tải lại tệp hoàn tất.','NETWORK');await wait(700*2**i,signal);continue;}
      checkSignal(signal);if(epoch!==authEpoch)throw aborted();
      if(response.status===401){token='';expiresAt=0;account=null;throw err('Phiên Google Drive đã hết hạn. Hãy kết nối lại rồi bấm tiếp tục.','AUTH_REQUIRED',401);}
      if(response.ok||allowed.includes(response.status))return response;
      const body=await details(response);
      if(i+1<tries&&retryable(response.status,body)){const retryAfter=Number(response.headers.get('Retry-After')||0)*1000;await wait(Math.max(700*2**i,Math.min(retryAfter,12000)),signal);continue;}
      throw apiError(response.status,body);
    }
    throw err('Không thể kết nối Google Drive.');
  }
  function api(path,params={}){let url=BASE+path;const qs=new URLSearchParams(params).toString();if(qs)url+='?'+qs;return url;}
  function uploadUrl(id,kind){return UPLOAD+'/files'+(id?'/'+encodeURIComponent(id):'')+'?'+new URLSearchParams({uploadType:kind,fields:FIELDS});}
  async function getAccount(refresh=false) {
    if(!isConnected())return null;
    if(account&&!refresh)return account;
    const epoch=authEpoch;
    const r=await request(api('/about',{fields:'user(displayName,emailAddress,permissionId),storageQuota(limit,usage,usageInDrive)'}));
    const d=await r.json();if(epoch!==authEpoch)throw aborted();account={displayName:String(d.user?.displayName||''),emailAddress:String(d.user?.emailAddress||''),permissionId:String(d.user?.permissionId||''),storageQuota:d.storageQuota||{}};return account;
  }
  function qQuote(s){return "'"+String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'")+"'";}
  function marker(kind){return `appProperties has { key='llBank' and value='${MARK}' } and appProperties has { key='llKind' and value='${kind}' }`;}
  function marked(file,kind){return file?.appProperties?.llBank===MARK&&file.appProperties.llKind===kind&&file.trashed!==true;}
  async function listFiles(q,signal) {
    const result=[];let pageToken='',pages=0;
    do{checkSignal(signal);if(++pages>250)throw err('Danh mục Google Drive vượt giới hạn dữ liệu hỗ trợ.');const params={q:'trashed = false and '+q,fields:`nextPageToken,files(${FIELDS})`,pageSize:'1000',spaces:'drive',orderBy:'modifiedTime desc'};if(pageToken)params.pageToken=pageToken;
      const r=await request(api('/files',params),{signal});const data=await r.json();result.push(...(data.files||[]));pageToken=data.nextPageToken||'';
    }while(pageToken);
    return result;
  }
  const privateFile=file=>file?.shared!==true&&file?.trashed!==true;
  async function roots(signal){return (await listFiles(`mimeType = '${FOLDER}' and ${marker('root')}`,signal)).filter(f=>marked(f,'root')&&privateFile(f));}
  async function metadata(id,signal){const r=await request(api('/files/'+encodeURIComponent(id),{fields:FIELDS}),{signal},{accept:[404]});return r.status===404?null:await r.json();}
  async function newIds(count,signal){const r=await request(api('/files/generateIds',{count:String(count),space:'drive',type:'files'}),{signal});const value=await r.json();if(!Array.isArray(value.ids)||value.ids.length<count)throw err('Google Drive không cấp đủ mã tệp.');return value.ids;}
  function validFileId(id){return typeof id==='string'&&/^[A-Za-z0-9_-]{5,300}$/.test(id);}
  async function createRoot(signal) {
    const [id]=await newIds(1,signal);const value={id,name:ROOT_NAME,mimeType:FOLDER,appProperties:{llBank:MARK,llKind:'root'}};
    const res=await request(api('/files',{fields:FIELDS}),{method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8'},body:JSON.stringify(value),signal},{accept:[409]});
    const folder=res.status===409?await metadata(id,signal):await res.json();
    if(!validFileId(folder?.id)||!marked(folder,'root')||!privateFile(folder))throw err('Không xác minh được thư mục Google Drive riêng tư.');return folder;
  }
  const enc=new TextEncoder();
  async function sha256(value) {const bytes=typeof value==='string'?enc.encode(value):await value.arrayBuffer();const digest=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}
  function safePath(value) {return typeof value==='string'&&value.length>0&&value.length<=1600&&!value.includes('\\')&&!value.split('/').some(p=>!p||p==='.'||p==='..')&&!/[\x00-\x1f]/.test(value);}
  function bankPaths(groups) {
    const paths=new Set();
    for(const g of groups||[])for(const item of g.items||[]){const files=[item.pdf,item.transcript,item.sharedAudio,...(item.questions||[]).map(q=>q.audio)];for(const p of files)if(p!=null&&p!==''){if(!safePath(p))throw err('Đường dẫn tài liệu không hợp lệ.');paths.add(p);}}
    return [...paths].sort();
  }
  function serializableGroups(groups) {
    return groups.map(g=>({id:g.id,generation:g.generation,groupId:g.groupId,band:g.band,skill:g.skill,part:g.part,items:(g.items||[]).map(item=>({id:item.id,pdf:item.pdf||null,transcript:item.transcript||null,sharedAudio:item.sharedAudio||null,questions:(item.questions||[]).map(q=>({number:q.number,answer:q.answer,choiceCount:q.choiceCount,audio:q.audio||null}))}))}));
  }
  function validateManifest(value,owner,rootId,manifestId) {
    if(!value||value.schema!==SCHEMA||!Array.isArray(value.groups)||!value.groups.length||value.groups.length>100||!value.stats||!value.assets||typeof value.assets!=='object')throw err('Danh mục SC-TOP trên Google Drive không hợp lệ.','BAD_MANIFEST');
    if(value.ownerPermissionId&&owner?.permissionId&&value.ownerPermissionId!==owner.permissionId)throw err('Danh mục thuộc tài khoản Google khác.','BAD_OWNER');
    if(Object.keys(value.assets).length>20000)throw err('Danh mục SC-TOP quá lớn.','BAD_MANIFEST');
    for(const g of value.groups){if(typeof g.groupId!=='string'||!Array.isArray(g.items)||!g.items.length)throw err('Danh mục chứa nhóm đề không hợp lệ.','BAD_MANIFEST');for(const item of g.items)if(typeof item.id!=='string'||!safePath(item.pdf)||!Array.isArray(item.questions)||!item.questions.length)throw err('Danh mục chứa câu hỏi không hợp lệ.','BAD_MANIFEST');}
    for(const path of bankPaths(value.groups)){
      if(!Object.prototype.hasOwnProperty.call(value.assets,path))throw err('Danh mục Google Drive thiếu tệp.','BAD_MANIFEST');
      const a=value.assets[path];if(!validFileId(a?.id)||!Number.isSafeInteger(a.size)||a.size<0||!/^[a-f0-9]{64}$/.test(String(a.sha256||'')))throw err('Danh mục chứa mã tệp không hợp lệ.','BAD_MANIFEST');
    }
    return {...value,rootId,manifestId};
  }
  async function manifestIn(root,owner,signal) {
    const files=(await listFiles(`${qQuote(root.id)} in parents and ${marker('manifest')}`,signal)).filter(f=>marked(f,'manifest')&&privateFile(f));
    for(const f of files){if(!validFileId(f.id)||Number(f.size)>MAX_MANIFEST)continue;try{const r=await request(api('/files/'+encodeURIComponent(f.id),{alt:'media'}),{signal});const blob=await r.blob();if(blob.size>MAX_MANIFEST)continue;return validateManifest(JSON.parse(await blob.text()),owner,root.id,f.id);}catch(e){if(e.name==='AbortError'||['AUTH_REQUIRED','NETWORK'].includes(e.code))throw e;}}
    if(files.length)throw err('Đã tìm thấy danh mục trên Google Drive nhưng không thể đọc. Có thể tải lại ngân hàng đề từ laptop để sửa.','BAD_MANIFEST');
    return null;
  }
  async function getManifest() {
    const epoch=authEpoch,owner=await getAccount();if(!owner)requireToken();const list=await roots();let invalid=null;
    for(const root of list){try{const value=await manifestIn(root,owner);if(epoch!==authEpoch)throw aborted();if(value)return value;}catch(e){if(e.code!=='BAD_MANIFEST')throw e;invalid=e;}}
    if(epoch!==authEpoch)throw aborted();
    if(invalid)throw invalid;return null;
  }
  function mimeFor(path,blob){const ext=path.split('.').pop().toLowerCase();return ({pdf:'application/pdf',mp3:'audio/mpeg',png:'image/png',webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg',json:'application/json'})[ext]||blob.type||'application/octet-stream';}
  function matchAsset(file,pathHash,contentHash,size) {
    return validFileId(file?.id)&&marked(file,'asset')&&privateFile(file)&&file.appProperties.llPath===pathHash&&file.appProperties.llSha===contentHash&&Number(file.size)===size&&(!file.sha256Checksum||String(file.sha256Checksum).toLowerCase()===contentHash);
  }
  function boundary(){return 'll_sctop_'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');}
  async function multipart(id,metadataValue,blob,mime,signal,update=false) {
    const b=boundary(),body=new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,JSON.stringify(metadataValue),`\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`,blob,`\r\n--${b}--\r\n`]);
    const r=await request(uploadUrl(update?id:null,'multipart'),{method:update?'PATCH':'POST',headers:{'Content-Type':`multipart/related; boundary=${b}`},body,signal},{accept:update?[]:[409]});
    return r.status===409?await metadata(id,signal):await r.json();
  }
  async function resumable(id,metadataValue,blob,mime,signal) {
    // The pre-generated id makes repeating the creation after an interrupted
    // request idempotent; a successful earlier request returns 409 then metadata.
    for(let attempt=0;attempt<3;attempt++){
      checkSignal(signal);
      const init=await request(uploadUrl(null,'resumable'),{method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':mime,'X-Upload-Content-Length':String(blob.size)},body:JSON.stringify(metadataValue),signal},{accept:[409]});
      if(init.status===409)return await metadata(id,signal);
      const location=init.headers.get('Location');if(!location||!allowedUrl(location))throw err('Google Drive không cung cấp phiên tải lên hợp lệ.','UPLOAD_SESSION');
      let offset=0;
      for(let retry=0;retry<4;retry++){
        checkSignal(signal);
        try{
          const put=await request(location,{method:'PUT',headers:{'Content-Type':mime,'Content-Range':`bytes ${offset}-${blob.size-1}/${blob.size}`},body:blob.slice(offset),signal},{accept:[308,404,410],attempts:1});
          if(put.ok)return await put.json();if([404,410].includes(put.status))break;
          const end=/bytes=0-(\d+)/i.exec(put.headers.get('Range')||'');offset=end?Number(end[1])+1:0;if(offset<blob.size)continue;
        }catch(e){if(e.name==='AbortError'||e.code==='AUTH_REQUIRED'||e.code==='DRIVE_FORBIDDEN'||e.code==='STORAGE_FULL')throw e;}
        const probe=await request(location,{method:'PUT',headers:{'Content-Range':`bytes */${blob.size}`},body:new Blob([]),signal},{accept:[308,404,410]});
        if(probe.ok)return await probe.json();if([404,410].includes(probe.status))break;
        const end=/bytes=0-(\d+)/i.exec(probe.headers.get('Range')||'');offset=end?Number(end[1])+1:0;
        if(offset>=blob.size){const found=await metadata(id,signal);if(found)return found;break;}
      }
      const found=await metadata(id,signal);if(found)return found;
    }
    throw err('Không thể hoàn tất tải tệp lớn. Hãy bấm tiếp tục.','UPLOAD_INCOMPLETE');
  }
  async function uploadBank(meta,groups,readAsset,onProgress) {
    if(uploadController)throw err('Một quá trình tải lên Google Drive đang chạy.','UPLOAD_BUSY');
    requireToken();if(typeof readAsset!=='function'||!Array.isArray(groups)||!groups.length)throw err('Chưa có ngân hàng đề trên laptop.');
    const controller=new AbortController(),signal=controller.signal;uploadController=controller;
    const progress=value=>{try{onProgress?.(value);}catch{}};
    try{
      const owner=await getAccount();const paths=bankPaths(groups);if(!paths.length)throw err('Không tìm thấy tài liệu để tải lên.');
      const stats=JSON.parse(JSON.stringify(meta?.stats||{})),warnings=JSON.parse(JSON.stringify(meta?.warnings||[]));
      const bytesTotal=Number(stats.assetBytes)||0;let done=0,bytesDone=0,uploaded=0,reused=0;
      progress({phase:'scan',done,total:paths.length,bytesDone,bytesTotal,uploaded,reused,path:''});
      const folderList=await roots(signal);let root=folderList[0]||null,previous=null;
      for(const candidate of folderList){try{const m=await manifestIn(candidate,owner,signal);if(m){root=candidate;previous=m;break;}}catch(e){if(e.code!=='BAD_MANIFEST')throw e;}}
      if(!root){const quota=owner?.storageQuota||{};if(quota.limit&&Number(quota.limit)-Number(quota.usage||0)<bytesTotal)throw err('Google Drive không còn đủ dung lượng trống để tải ngân hàng đề.','STORAGE_FULL');root=await createRoot(signal);}
      const allAssets=await listFiles(`${qQuote(root.id)} in parents and ${marker('asset')}`,signal);
      const existing=new Map();for(const file of allAssets){if(!marked(file,'asset')||!privateFile(file))continue;const k=file.appProperties.llPath+'|'+file.appProperties.llSha;const list=existing.get(k)||[];list.push(file);existing.set(k,list);}
      const assets=Object.create(null);let cursor=0,idPool=[],idTask=null,firstError=null;
      async function nextId(){if(!idPool.length){if(!idTask){idTask=newIds(Math.min(128,Math.max(1,paths.length-done+1)),signal).then(ids=>{idPool.push(...ids);}).finally(()=>{idTask=null;});}await idTask;}return idPool.shift()||nextId();}
      async function worker(){
        while(true){checkSignal(signal);const index=cursor++;if(index>=paths.length)return;const path=paths[index];
          try{
            const blob=await readAsset(path);checkSignal(signal);if(!(blob instanceof Blob)||blob.size<=0)throw err('Tệp nguồn trống hoặc không đọc được: '+path);
            const [pathHash,contentHash]=await Promise.all([sha256(path),sha256(blob)]);const mime=mimeFor(path,blob);let f=(existing.get(pathHash+'|'+contentHash)||[]).find(x=>matchAsset(x,pathHash,contentHash,blob.size));
            if(f)reused++;else{
              const id=await nextId(),value={id,name:path.split('/').pop(),mimeType:mime,parents:[root.id],appProperties:{llBank:MARK,llKind:'asset',llPath:pathHash,llSha:contentHash}};
              f=blob.size>SMALL?await resumable(id,value,blob,mime,signal):await multipart(id,value,blob,mime,signal);
              if(!matchAsset(f,pathHash,contentHash,blob.size)){const confirmed=await metadata(id,signal);if(!matchAsset(confirmed,pathHash,contentHash,blob.size))throw err('Không xác minh được tệp đã tải lên: '+path,'VERIFY_FAILED');f=confirmed;}
              uploaded++;
            }
            assets[path]={id:f.id,size:blob.size,sha256:contentHash,mimeType:mime};done++;bytesDone+=blob.size;
            progress({phase:'upload',done,total:paths.length,bytesDone,bytesTotal,uploaded,reused,path});
          }catch(e){if(!firstError)firstError=e;controller.abort();throw e;}
        }
      }
      await Promise.allSettled(Array.from({length:Math.min(4,paths.length)},()=>worker()));
      if(firstError)throw firstError;checkSignal(signal);if(done!==paths.length)throw err('Quá trình tải chưa hoàn tất.');
      const now=Date.now(), manifest={schema:SCHEMA,generation:String(meta?.generation||now),rootId:root.id,createdAt:previous?.createdAt||Number(meta?.createdAt)||now,updatedAt:now,ownerPermissionId:owner?.permissionId||'',stats,warnings,groups:serializableGroups(groups),assets};
      const blob=new Blob([JSON.stringify(manifest)],{type:'application/json'});if(blob.size>MAX_MANIFEST)throw err('Danh mục SC-TOP vượt kích thước tối đa.');
      progress({phase:'manifest',done,total:paths.length,bytesDone,bytesTotal,uploaded,reused,path:''});
      const manifestId=previous?.manifestId||await nextId();const value={name:MANIFEST_NAME,mimeType:'application/json',appProperties:{llBank:MARK,llKind:'manifest'}};
      if(!previous){value.id=manifestId;value.parents=[root.id];}
      const result=await multipart(manifestId,value,blob,'application/json',signal,!!previous);
      checkSignal(signal);
      if(!validFileId(result?.id)||!marked(result,'manifest')||!privateFile(result)||Number(result.size)!==blob.size)throw err('Chưa thể xác minh danh mục cuối. Bấm tiếp tục để thử lại.','VERIFY_FAILED');
      progress({phase:'done',done,total:paths.length,bytesDone,bytesTotal,uploaded,reused,path:''});
      return validateManifest(manifest,owner,root.id,result.id);
    }finally{if(uploadController===controller)uploadController=null;}
  }
  function cancelUpload(){if(uploadController)uploadController.abort();}
  async function readAsset(manifest,path) {
    const epoch=authEpoch;requireToken();if(!safePath(path)||!manifest?.assets||!Object.prototype.hasOwnProperty.call(manifest.assets,path))throw err('Không tìm thấy tệp trong danh mục Google Drive riêng tư.');
    const asset=manifest.assets[path];if(!validFileId(asset.id))throw err('Mã tệp Google Drive không hợp lệ.');
    const r=await request(api('/files/'+encodeURIComponent(asset.id),{alt:'media'}));const blob=await r.blob();
    if(blob.size!==asset.size||(asset.sha256&&await sha256(blob)!==asset.sha256))throw err('Nội dung tệp trên Google Drive không khớp thư viện. Hãy tải lại từ laptop.','VERIFY_FAILED');
    if(epoch!==authEpoch)throw aborted();
    return asset.mimeType&&blob.type!==asset.mimeType?new Blob([blob],{type:asset.mimeType}):blob;
  }

  window.LLSCTOPDrive=Object.freeze({getClientId,setClientId,prepare,connect,isConnected,getAccount,getManifest,uploadBank,readAsset,cancelUpload,disconnect});
  if(validClientId(getClientId()))prepare().catch(()=>{});
})();
