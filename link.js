// The website can exchange data only through a directory the visitor explicitly selects.
// The game, token, saves and PowerShell code are never read from that directory.
const phases=['idle','starting','running','updating','password','stopping','stopped','partial','failed','closed'];
const notices={
 version:'未检测到游戏或专用服版本，请确认两者均已安装并更新。',
 client:'请先在 Steam 更新游戏客户端，再开服。',
 mismatch:'更新后版本仍不一致，请核对游戏和专用服的测试分支。',
 signature:'无法验证 SteamCMD 的 Valve 签名，已取消开服。',
 timeout:'更新超时，请检查 Steam 下载和磁盘空间后重试。',
 update:'SteamCMD 更新未成功，请检查网络和安装目录后重试。',
 downloading:'Steam 正在下载或校验，请稍后重试。',
 console:'这个存档未开启控制台，无法安全关服。请先在 cluster.ini 的 [MISC] 下设置 console_enabled = true，再重新检测。',
 missing:'存档已移动或不存在。请重新检测本机。',
 install:'未检测到官方专用服务器。请先从 Steam 安装，再结束连接并重新运行脚本。',
 busy:'已有官方专用服务器在运行。请先在原来的面板或控制台保存关服。',
 invalid:'连接拒绝了无效或过期的操作。请核对方案，刷新后重试。',
 occupied:'存档位置已有其他文件，为避免覆盖，请新建一个方案。',
 local:'无法操作本地文件或进程。请查看 PowerShell 窗口的提示并检查 Steam 安装目录。',
 password:'房间密码为空或不符合要求。请重新开服。'
};
const cache='dst-camp-folder-v1:'+location.pathname;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const code=/^(?:Camp_[a-f0-9]{12}|Local_[a-f0-9]{24})$/;
const guid=/^[a-f0-9]{32}$/;
const noConnection='请先在 Windows 上运行连接脚本，再选择它创建的 DST-Camp 文件夹。';
export const supported=window.top===window && window.isSecureContext &&
 typeof window.showDirectoryPicker==='function' && /Win/i.test(navigator.userAgentData?.platform||navigator.platform);
export const active=s=>['starting','running','partial','stopping'].includes(s.phase);
export const linkState=()=>state;
let index={servers:[]};
export const inventory=()=>index;
let folder=null, state={phase:'offline',shards:{}}, timer, pending=false, failures=0;
function announce(data,notice=''){
 const changed=['phase','session','id','ack','error'].some(k=>data[k]!==state[k])||
    JSON.stringify(data.shards)!==JSON.stringify(state.shards);
 state=data;
 if(changed||notice)dispatchEvent(new CustomEvent('camp-link',{detail:notice}));
}
function forget(notice=''){
 index={servers:[]};
 folder=null;
 clearInterval(timer);
 announce({phase:'offline',shards:{}},notice);
}
async function savedFolder(value){
 // Only store the directory handle if the visitor chooses to remember it.
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open(cache,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('link');
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
 });
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction('link',value===undefined?'readonly':'readwrite');
   const store=tx.objectStore('link');
   const op=value===undefined?store.get('dir'):value?store.put(value,'dir'):store.delete('dir');
   tx.oncomplete=()=>resolve(op.result);
   tx.onabort=()=>reject(tx.error);
  });
 }finally{db.close()}
}
async function read(dir,session){
 if(dir?.name!=='DST-Camp')throw Error('请选择名为 DST-Camp 的专用连接目录，请勿选择游戏、存档或用户主目录。');
 let value;
 for(let i=0;i<3;i++){
  try{
   const file=await (await dir.getFileHandle('camp-status.json')).getFile();
   if(file.size>4096)throw Error(noConnection);
   value=JSON.parse(await file.text());break;
  }catch{
   if(i===2)throw Error(noConnection);
   await wait(85);
  }
 }
 if(!value||value.version!==1||!guid.test(value.session)||!phases.includes(value.phase)||
    (value.id!==''&&!code.test(value.id))||(!value.id&&active(value))||
    typeof value.shards!=='object'||!value.shards||
    !Object.entries(value.shards).every(([k,v])=>['Master','Caves'].includes(k)&&['starting','running','stopping','off','error'].includes(v)))throw Error(noConnection);
 if(session&&session!==value.session)throw Error('PowerShell 已重新启动，请重新连接。');
 if(!Number.isSafeInteger(value.time)||Math.abs(Date.now()-value.time)>(value.phase==='password'?300000:value.phase==='updating'?180000:12500))
   throw Error('连接已过期。请检查 PowerShell 窗口，重新运行脚本后再连接。');
 if(value.phase!=='closed'&&value.index!==index.revision){
  if(!guid.test(value.index))throw Error('请先结束旧版连接，再运行本页的新脚本。');
  const file=await (await dir.getFileHandle('camp-index.json')).getFile();
  if(file.size>2097152)throw Error('存档列表过大，请使用完整本机版。');
  const data=JSON.parse(await file.text());
  if(data.session!==value.session||data.revision!==value.index||!Array.isArray(data.servers)||
    !data.servers.every(x=>code.test(x.id)&&typeof x.name==='string'&&typeof x.folder==='string'&&
    ['web','klei'].includes(x.origin)&&Number.isInteger(x.limit)&&Array.isArray(x.mods)&&
    x.mods.every(k=>typeof k==='string'&&/^[1-9]\d{4,11}$/.test(k))&&Number.isInteger(x.ports?.Master)&&
    (!x.caves||Number.isInteger(x.ports?.Caves))))throw Error('无法确认存档列表，请再次检测。');
  index=data;
 }
 return value;
}
async function refresh(){
 const dir=folder;
 if(!dir||pending||document.hidden)return;
 const before=state;
 try{
  const data=await read(dir,state.session);
  if(dir!==folder||pending||state!==before)return;
  failures=0;
  if(data.phase==='closed')return forget('本次电脑连接已结束。');
  announce(data,data.error&&data.error!==before.error?notices[data.error]:'');
 }catch(e){
  if(dir===folder&&!pending&&++failures>=2)forget(e.message);
 }
}
function watch(dir,data){
 if(data.phase==='closed')throw Error(noConnection);
 folder=dir;failures=0;
 clearInterval(timer);
 timer=setInterval(refresh,1400);
 announce(data);
}
export async function chooseFolder(remember){
 if(!supported)throw Error('请在安装了官方专用服务器的 Windows 电脑上使用新版 Chrome 或 Edge。');
 let dir;
 try{
  dir=await showDirectoryPicker({id:'dst-camp',mode:'readwrite'});
 }catch(err){
  if(err.name==='AbortError')throw Error('已取消选择，未连接电脑。');
  throw Error('无法选择文件夹。请在独立的 Chrome 或 Edge 标签页打开本站，并允许读写连接目录。');
 }
 const data=await read(dir);
 if(await dir.queryPermission({mode:'readwrite'})!=='granted')throw Error('需要允许读写专用连接目录。');
 watch(dir,data);
 await savedFolder(remember?dir:null).catch(()=>{});
 return data;
}
export async function resume(){
 if(!supported)return;
 try{
  const dir=await savedFolder();
  if(!folder && dir&&await dir.queryPermission({mode:'readwrite'})==='granted'){
   const data=await read(dir);
   if(!folder)watch(dir,data);
  }
 }catch{/* Explicit reconnect is available if permission has expired. */}
}
export async function send(action,id='',plan){
 if(!folder||pending||!supported)throw Error('连接不可用，请重新连接电脑。');
 const dir=folder;
 const submit=async lock=>{
  if(!lock)throw Error('另一标签页正在操作这台电脑，请稍后再试。');
  pending=true;
  try{
   const before=await read(dir,state.session);
   if(before.phase==='closed')throw Error(noConnection);
   if(before.phase==='updating')throw Error('正在更新专用服，请稍候。');
   if(before.phase==='password')throw Error('请先到 PowerShell 窗口完成密码输入。');
   if(action==='stop'&&(!active(before)||before.id!==id))throw Error('当前运行的世界已变更，请刷新后核对。');
   if(action!=='stop'&&active(before))throw Error('已有世界在运行，请先保存关服。');
   const request=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
   const file=await dir.getFileHandle('camp-request.json',{create:true});
   const out=await file.createWritable();
   try{
    await out.write(JSON.stringify({session:before.session,issued:Date.now(),request,action,id,plan}));
    await out.close();
   }catch(e){await out.abort().catch(()=>{});throw e}
   for(let i=0;i<54;i++){
    await wait(240);
    const data=await read(dir,before.session);
    if(data.ack!==request)continue;
    if(data.phase==='closed'||action==='disconnect'&&!data.error){
     await savedFolder(null).catch(()=>{});
     forget();return data;
    }
    announce(data);
    if(data.error){
     const err=Error(notices[data.error]||'操作未完成，请查看 PowerShell 窗口。');
     if(data.error==='token')err.needsToken=true;
     throw err;
    }
    return data;
   }
   throw Error('尚未收到回复。请在 PowerShell 核对状态，避免重复开服。');
  }catch(e){
   if(e.name==='NotAllowedError'||e.name==='SecurityError')throw Error('文件夹授权已失效，请重新连接。');
   throw e;
  }finally{pending=false}
 };
 return navigator.locks?navigator.locks.request('dst-camp-link',{ifAvailable:true},submit):submit(true);
}
document.addEventListener('visibilitychange',refresh);
