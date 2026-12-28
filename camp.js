'use strict';
import {plan,download,startPlan} from './planner.js?v=3';
import {active,linkState,supported,chooseFolder,send,resume,inventory} from './link.js?v=6';
import {art} from './art.js';
import {mountScenes, clearScenes, toggleScenes} from './scenes.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const main=$('#main'), modal=$('#modal'), key=$('meta[name="camp-key"]').content;
const publicMode = !key;
const project='https://github.com/lvnie159357-afk/dst-camp';
const archive=project+'/archive/refs/heads/main.zip';
if(publicMode){
 document.documentElement.classList.add('web');
 $('.brand small').textContent='专用服务器管理';
 $('header [data-action=create]').innerHTML='<b>＋</b> 新建服务器';
 document.title='永恒营地 · 饥荒联机版开服面板';
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
 down:'M4 8l8 8 8-8',right:'M8 4l8 8-8 8',left:'M16 4l-8 8 8 8',
 sun:'M12 2v2m7 1-1.8 1.8M22 12h-2m-1 7-2-2m-5 5v-2m-7-1 2-2m-5-5h2m1-7 2 2 M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 people:'M15 20v-2q0-5-6-5t-7 5v2zm-2-13a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4q6 1 1 7m1 3q4 0 4 6h-3',
 link:'M9 8l-3 3q-7 7 1 10 3 1 8-5M15 16l3-3q7-7-1-10-3-1-8 5M8 16l8-8',
 flag:'M5 22V3m0 1Q10 1 14 4q4 2 7-1l-1 10q-4 3-9 0-3-1-6 1',
 play:'M5 2.5l16 9.7L5.4 22Z',stop:'M4 4h16v16H4z',
 close:'M4 4l16 16M20 4L4 20',expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 tick:'M3 12l6 7L21 5',lock:'M5 11h14v10H5zm3 0V7a4 4 0 1 1 8 0v4m-4 4v2',
 folder:'M2 6V4h8l2 3h9v4M2 6v14h18l2-10H5L2 20',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
 rollback:'M3 11a9 9 0 1 1 3 8M3 4v7h7m2-4v6l4 2',
 backup:'M4 6l8-3 8 3v12l-8 3-8-3zM4 6l8 4 8-4m-8 4v11M8 4.5l8 4V13',
};
const ico=n=>'<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><path d="'+icons[n]+'" '+(['play','stop'].includes(n)?'fill="currentColor" stroke-width=".8"':'')+'/></svg>';
const img=(file,css='')=>'<img class="'+css+'" alt="" src="'+esc(art(file.includes('.')?file:file+'.png'))+'">';
const corners=['nw','ne','sw','se'].map(k=>'<svg class="corner '+k+'" aria-hidden="true"><use href="#corner"/></svg>').join('');
const tag=(state,txt)=>'<span class="'+state+'"><i class="dot"></i>'+esc(txt)+'</span>';
const zh={Master:'地表',Caves:'洞穴'},seasons={spring:'春季',summer:'夏季',winter:'冬季',autumn:'秋季'};
const labels={off:'已停服',running:'运行中',starting:'启动中',stopping:'保存关服中',error:'异常',failed:'启动失败',external:'外部运行',linking:'等待互联',partial:'分区异常'};
let model,c,st,page='home',shard='Master',logShard='Master',logDialog=false,toastTimer,pending=false,dirty=false;
let modDraft={},worldDraft={},lib={},modFilter='all',q='',tab='settings';
const entries=Object.entries, keys=Object.keys;
const enabled=m=>keys(m).filter(k=>m[k]);
function packs(){
 try{return JSON.parse(localStorage.getItem('camp-mod-packs')||'[]').filter(p=>typeof p.name==='string'&&Array.isArray(p.ids)&&p.ids.every(k=>/^[1-9]\d{4,11}$/.test(k)))}
 catch{return []}
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const options=(values,sel)=>entries(values).map(([k,t])=>'<option value="'+esc(k)+'" '+(String(sel)===k?'selected':'')+'>'+esc(t)+'</option>').join('');
const btn=(name,text,cls='')=>'<button type="button" class="btn '+cls+'" data-action="'+name+'">'+text+'</button>';
const link=(name,text)=>'<button class="link" data-action="'+name+'">'+text+ico('right')+'</button>';
const wrap=(contents,cls='')=>'<section class="frame panel '+cls+'">'+corners+contents+'</section>';
const heading=(icon,title,extra='')=>'<div class="heading">'+img(icon)+'<h2>'+title+'</h2>'+extra+'</div>';
const tabs=(type,choices,current)=>'<div class="tabs">'+entries(choices).map(([v,t])=>'<button type="button" class="'+(v===current?'on':'')+'" data-'+type+'="'+v+'">'+esc(t)+'</button>').join('')+'</div>';
const empty=(txt,pic='Crow')=>'<div class="empty">'+img(pic)+esc(txt)+'</div>';
const check=(v)=>v?'checked':'';
const disabled=v=>v?'disabled':'';
const toggle=(name,label,on,desc='')=>'<label class="switchrow"><span>'+esc(label)+(desc?'<small>'+esc(desc)+'</small>':'')+'</span><input type="checkbox" role="switch" name="'+name+'" '+check(on)+'><i></i></label>';
const value=id=>document.getElementById(id)?.value;
async function api(name,d={}){
 if(publicMode)return plan(name,d);
 const res=await fetch('/api/'+name,{method:'POST',headers:{'Content-Type':'application/json','X-Camp':key},body:JSON.stringify(d)});
 const data=await res.json();
 if(!res.ok)throw Error(data.error||'连接失败，请刷新页面。');
 return data;
}
function toast(msg){
 clearTimeout(toastTimer);
 const el=$('#toast');el.textContent=msg;el.hidden=false;toastTimer=setTimeout(()=>el.hidden=true,4400);
}
function show(title,contents,wide=false){
 logDialog=false;
 modal.className='frame'+(wide?' wide':'');
 modal.innerHTML=corners+'<div class="modalbody"><div class="heading"><h2>'+title+'</h2><button class="end" type="button" data-action="close" aria-label="关闭">'+ico('close')+'</button></div>'+contents+'<div id="warn" role="alert" hidden></div></div>';
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
}
function closeDialog(){modal.close();logDialog=false;modal.innerHTML=''}
modal.addEventListener('cancel',e=>{e.preventDefault();if(!pending)closeDialog()});
modal.addEventListener('click',e=>{if(e.target===modal&&!pending){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog()}});
function foot(action,text,cancel='取消',cls='gold'){return '<div class="modalfoot">'+btn('close',cancel)+btn(action,text,cls)+'</div>'}
function warn(msg){if(modal.open&&$('#warn')){$('#warn').textContent=msg;$('#warn').hidden=false}else toast(msg)}
function apply(data){
 model=data;c=data.current;st=data.status;
 if(c)localStorage.setItem('camp-id',c.id);
 if(!c?.caves)shard=logShard='Master';
 dirty=false;
}
function guard(){return !dirty||confirm('还有未保存的修改。放弃这些修改？')}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
function go(to,force=false){
 if(publicMode&&c?.native&&to!=='home')return to==='mods'?inventoryAction():nativeInfo();
 if(!force&&!guard())return;
 closeDialog();
 page=c?to:'home';
 if(!['home','mods','rules','settings'].includes(page))page='home';
 dirty=false;
 if(page==='mods'){modDraft={...c.mods};lib={...model.mods};modFilter='all';q=''}
 if(page==='rules'){worldDraft=Object.fromEntries(entries(c.worlds).map(([s,w])=>[s,{...w.rules}]));tab='settings'}
 history.replaceState(null,'','#'+page);
 render();window.scrollTo(0,0);
}
function render(){
 clearScenes();
 $$('nav [data-go]').forEach(el=>{el.classList.toggle('active',el.dataset.go===page);el.disabled=!c&&!publicMode});
 if(!c&&publicMode)return welcome();
 if(!c){main.innerHTML=wrap(empty('还没有专用服务器。新建一个世界，点燃第一堆篝火。','Campfire')+'<div class="center">'+btn('create','新建服务器','gold')+btn('team-join','加入好友')+'</div>');return}
 if(page==='home'){if(publicMode)planHome();else home()}
 if(page==='mods')modPage();
 if(page==='rules')rulesPage();
 if(page==='settings')settingsPage();
 if(page!=='home')saveState();
}
function statusName(){
 const all=Object.values(st.worlds),states=all.map(v=>v.state);
 if(states.includes('stopping'))return 'stopping';
 if(states.includes('error'))return 'error';
 if(states.includes('failed'))return st.active?'partial':'failed';
 if(states.includes('starting'))return 'starting';
 if(states.includes('external'))return 'external';
 if(st.active&&states.includes('off'))return 'partial';
 if(st.active&&all.length>1&&all.some(s=>!s.linked))return 'linking';
 return states[0];
}
const editLocked=()=>st.active||Object.values(st.worlds).some(v=>v.state==='external');
// Landing and setup use the same frame, rules editor and workshop as the original panel.
const localPanel='http://127.0.0.1:17328/';
const localWeb='https://lvnie159357-afk.github.io';
const steamTool='Don’t Starve Together Dedicated Server';
const onDisk=id=>inventory().servers.find(x=>x.id===id);
const hasLink=()=>linkState().phase!=='offline';
const setupActions=['detect','steam','setupMods','setupReview','createDisk','createConfirm','nativeInfo','inventory','localPanel'];
let linkIntent='detect', probeResult='', setupId=sessionStorage.getItem('camp-setup')||'', probeEpoch=0;
const configPending=()=>publicMode&&c&&!c.native&&!onDisk(c.id)&&setupId===c.id;
function installSteps(){
 return '<ol class="howto"><li>打开 Steam 客户端，进入「库」。在左上角的类型筛选中勾选「工具」。</li>'+
 '<li>搜索 <strong>'+steamTool+'</strong>，点击「安装」，等待下载完成。</li>'+
 '<li>回到网页创建服务器，选择世界规则，并按需添加创意工坊模组。若安装前已运行连接脚本，请先结束连接再重新运行。</li></ol>';
}
function showInstall(){
 show('安装官方专用服务器',installSteps()+'<p class="sub">网页不会自动安装软件。已安装的玩家可跳过这一步。</p>'+foot('create','新建服务器','返回'),true);
}
async function checkDesktop(){
 if(window.top!==window||location.origin!==localWeb||!(/Win/i.test(navigator.userAgentData?.platform||navigator.platform)))return false;
 try{
  const r=await fetch('http://127.0.0.1:17329/camp-discovery',{mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});
  const data=r.ok&&await r.json();
  if(data?.app!=='dst-camp-v3')return false;
  probeResult=data.installed?'empty':'missing';
  return data.found===true&&data.installed===true;
 }catch{return false}
}
function checkAutomatic(){
 const generation=++probeEpoch;
 checkDesktop().then(found=>{
  if(generation!==probeEpoch||hasLink()||dirty||modal.open||page!=='home')return;
  if(found)location.replace(localPanel);
  else if(!c&&probeResult)welcome();
 });
}
async function publicBoot(){
 await resume();
 apply(plan('model',{id:localStorage.getItem('camp-id'),initial:true}));
 if(c?.native||onDisk(c?.id))setupId='';
 const shareRoute=location.hash==='#share';
 const guide=location.hash==='#guide', rollbackRoute=location.hash==='#rollback';
 go(c?.native?'home':location.hash.slice(1)||'home',true);
 if(shareRoute)webShare();
 else if(rollbackRoute)webRollback();
 else if(!hasLink()&&!guide&&!configPending())checkAutomatic();
}
function pickServer(prefer){
 const data=plan('model',{id:prefer||localStorage.getItem('camp-id'),initial:!prefer});
 apply(data);go('home',true);
}
function welcome(){
 clearScenes();
 const linked=hasLink(),missing=linked?linkState().installed===false:probeResult==='missing';
 const empty=linked||probeResult==='empty';
 const headline=missing?'安装专用服务器':empty?'建立第一座营地':'创建饥荒服务器';
 const hint=missing?'未找到 Steam 官方专用服务器，请先安装。':empty?
  (inventory().skipped?'部分目录无法读取，请检查存档权限。':'未找到可管理的专用服存档。可以新建服务器。'):
  '已有服务器？允许检测这台电脑，或从新建开始。';
 main.innerHTML='<section class="hero frame welcome">'+corners+'<div class="heroart" role="img" aria-label="旺达与时钟漩涡"></div><button type="button" data-action="motion" class="motion-switch"></button><div class="heroinfo">'+
 '<div class="eyebrow">'+ico('flag')+(linked?'已连接本机':'饥荒联机版 · 专用服务器')+'</div><div class="titlebar"><h1>'+headline+'</h1></div>'+
 '<p class="arrival-note" role="status">'+hint+'</p><div class="controls">'+
 (missing?btn('steam','安装指南','gold'):btn('create','＋ 新建服务器','gold'))+btn('detect',ico('search')+(linked?'重新检测':'检测本机'))+'</div></div></section>'+
 wrap(heading('Map_Scroll','开服指南',linked?link('link','电脑连接'):link('help','使用帮助'))+
 '<div class="quickstart first-steps"><div><h3>01　安装工具</h3><p>打开 Steam 库，勾选「工具」，搜索并安装 '+steamTool+'。</p>'+link('steam','查看安装步骤')+'</div>'+
 '<div><h3>02　设置世界</h3><p>起个房间名，设置人数和联机模式，再分别调整地表与洞穴的世界规则。</p>'+link('create','开始配置')+'</div>'+
 '<div><h3>03　添加模组</h3><p>在创意工坊找到模组，把详情页链接或 ID 粘贴到模组工坊，确认后创建服务器。</p><a class="link" href="https://steamcommunity.com/app/322330/workshop/" target="_blank" rel="noreferrer">打开 Steam 创意工坊</a></div></div>')+
 '<div class="arrival-foot">'+link('team','好友协同')+link('rollback','存档回档')+(model.clusters.length?link('switch','打开已保存的方案'):'')+
 (linked?link('link','管理连接'):'<button class="link" data-action="localPanel">已有本机面板</button>')+'</div>';
 mountScenes();
}
function showDetected(){
 const saved=inventory().servers;
 if(!saved.length){
  if(!c)welcome();
  return show('检测结果','<p>'+(linkState().installed?'已找到官方服务端。':'尚未找到官方服务端，请先从 Steam 安装。')+'</p>'+
   '<p>未发现可管理的专用服存档。已检查文档中的 Klei 专用服目录和网页创建的独立存档目录。</p>'+
   (inventory().skipped?'<p class="notice">部分目录不可读，请核对文件权限。</p>':'')+
   foot(linkState().installed?'create':'steam',linkState().installed?'新建服务器':'安装指南','返回'));
 }
 pickServer(active(linkState())?linkState().id:undefined);
 if(saved.length>1)switcher();
 else toast('已找到这台电脑的服务器。');
}
function nativeInfo(){
 const x=c;
 show('本机服务器','<p><strong>'+esc(x.name)+'</strong> · '+(x.caves?'地表与洞穴':'仅地表')+' · '+x.limit+' 人</p>'+
  '<p class="local-path">'+esc(savePath(x.id))+'</p>'+
  '<p>按原存档的密码、模组与世界规则启动。连接脚本不覆盖已有存档配置。修改已有世界规则或模组可使用完整本机版。</p>'+
  (!x.console?'<p class="notice">需要先在 cluster.ini 的 [MISC] 下开启 console_enabled = true，才能保存关服。</p>':'')+
  '<div class="modalfoot">'+btn('close','返回')+btn('desktop','本机版说明')+btn('create','另建服务器','gold')+'</div>',true);
}
function inventoryAction(){
 if(!c?.native)return;
 const items=enabled(c.mods);
 show('已启用模组','<p>根据存档内的模组配置识别。自定义脚本中的模组可能无法列出。</p>'+
  '<div class="picklist">'+items.map(id=>'<button data-inspect="'+id+'">'+img(model.mods[id]?.image||'Gears.png')+'<span>'+esc(model.mods[id]?.name||id)+'<small>'+id+'</small></span></button>').join('')+'</div>'+
  (!items.length?'<p>未识别到已启用的工坊模组。</p>':'')+foot('nativeInfo','存档详情','返回'));
}
function reviewSetup(){
 show('确认服务器配置','<p><strong>'+esc(c.name)+'</strong> · '+c.limit+' 人 · '+(c.offline?'离线局域网':'在线联机')+'</p>'+
  '<p>'+esc(model.presets[c.worlds.Master.preset])+'模式 · '+(c.caves?'地表和洞穴':'仅地表')+' · '+enabled(c.mods).length+' 个模组</p>'+
  '<p>在本机创建独立的服务器文件。确认创建不会立即启动游戏。'+(c.offline?'':'在线模式请在创建后添加 Klei 令牌。')+'</p>'+
  (!hasLink()?'<p class="notice">创建前需连接这台电脑。如只想下载配置，可选择导出。</p>':'')+
  '<div class="modalfoot">'+btn('close','返回')+btn('export','导出配置')+btn('createConfirm','创建服务器','gold')+'</div>',true);
}
async function setupAction(action){
 if(action==='steam')return showInstall();
 if(action==='localPanel')return location.assign(localPanel);
 if(action==='nativeInfo')return nativeInfo();
 if(action==='inventory')return inventoryAction();
 if(action==='detect'){
  if(!guard())return;
  if(hasLink()){
   if(active(linkState())||linkState().phase==='password')return linkDetails();
   await send('scan');return showDetected();
  }
  linkIntent='detect';
  if(await checkDesktop())return location.assign(localPanel);
  connectHelp();return;
 }
 if(action==='setupMods'||action==='setupReview'){
  if(dirty)apply(await api('save',setChanges()));
  if(action==='setupMods')return go('mods',true);
  go('home',true);return reviewSetup();
 }
 if(action==='createDisk')return reviewSetup();
 if(action==='createConfirm'){
  if(!hasLink()){linkIntent='create';return connectHelp()}
  if(!linkState().installed)return showInstall();
  await send('create',c.id,startPlan(c,false));
  setupId='';sessionStorage.removeItem('camp-setup');
  pickServer(c.id);
  show('服务器已创建','<p>'+esc(c.name)+' 已保存在这台电脑，尚未启动。</p><p class="local-path">'+esc(savePath(c.id))+'</p>'+
   (c.offline?'':'<p>在线模式请在上述目录中添加自己的 cluster_token.txt，再开服。</p>')+
   foot('launch','启动服务器','完成'));
 }
}
function setupBar(){
 if(!configPending()||!['rules','mods'].includes(page))return '';
 return page==='rules'?btn('setupMods','下一步 · 添加模组','gold'):btn('setupReview','确认配置','gold');
}


const linkLabels={offline:'未连接',idle:'已连接',starting:'启动中',running:'运行中',password:'等待密码',stopping:'保存关服中',stopped:'已停服',partial:'分区异常',failed:'启动失败'};
const webActions=['link','connect','copylink','copypath','launch','launchConfirm','webStop','stopConfirm','endLink','endConfirm'];
const folderPath='%USERPROFILE%\\DST-Camp';
const savePath=id=>{
 const x=onDisk(id)||model?.clusters.find(s=>s.id===id&&s.native);
 return x?.origin==='klei'?'文档\\Klei\\DoNotStarveTogether\\'+x.folder:'%LOCALAPPDATA%\\DST-Camp\\Worlds\\'+(x?.folder||id);
};
const activeName=s=>model.clusters.find(x=>x.id===s.id)?.name||s.id;
let viewedSession='',stopTarget='',scriptText='';
function refreshLink(){
 if(!publicMode||!c||page!=='home'||!$('#connection'))return;
 const s=linkState(), own=s.id===c.id, live=active(s);
 const badge=$('#connection');
 badge.className='badge '+s.phase;
 const title=live&&!own?'其他服运行中':linkLabels[s.phase];
 badge.innerHTML='<i class="dot"></i>'+esc(title)+ico('down');
 badge.title='管理电脑连接';
 const waiting=s.phase==='password'||s.phase==='stopping';
 const a=$('#webPrimary');
 const stopping=live&&s.phase!=='stopping';
 const create=configPending()&&!live&&!waiting;
 a.dataset.action=waiting?'link':live?'webStop':create?'createDisk':'launch';
 a.className='btn '+(stopping?'danger':'gold');
 a.innerHTML=ico(live?'stop':'play')+(waiting?'查看状态':live?'保存关服':create?'创建服务器':s.phase==='offline'?'连接并开服':'启动服务器');
 for(const sh of keys(c.worlds)){
  const label=$('#badge-'+sh);
  if(!label)continue;
  const phase=own&&s.shards[sh]||(onDisk(c.id)?'off':'draft');
  label.className=phase;
  label.innerHTML='<i class="dot"></i>'+(phase==='draft'?'已配置':labels[phase]);
 }
 const info=$('#connectionNote');
 info.textContent=s.phase==='password'?'请在 PowerShell 窗口输入本次房间密码。':
  live&&!own?'正在运行「'+activeName(s)+'」。关服按钮仅作用于这个世界。':
  s.phase==='partial'||s.phase==='failed'?'服务端未正常运行。请检查本机存档下的 server_log.txt。':'';
 if($('#linkLive'))$('#linkLive').textContent=title;
}
window.addEventListener('camp-link',e=>{
 if(!publicMode)return;
 refreshLink();
 if(e.detail)toast(e.detail);
});
function connectHelp(){
 if(!supported){
  show('请在 Windows 电脑上开服','<p>请在安装官方专用服务器的 Windows 电脑上，用新版 Chrome 或 Edge 单独打开本页。当前浏览器仍可以编辑方案、导出配置。</p>'+
   '<div class="modalfoot">'+btn('desktop','本机版说明')+btn('export','导出配置','gold')+'</div>');
  return;
 }
 show('连接这台电脑','<div class="connect-intro">每次开启连接时运行一次脚本。无需下载面板或安装 Python。仅在自己的电脑上操作。</div>'+
  '<div class="link-step"><b>1</b><div><h3>准备官方服务端</h3><p>在 Steam 库的「工具」中安装 Don’t Starve Together Dedicated Server。</p></div></div>'+
  '<div class="link-step"><b>2</b><div><h3>启动临时连接</h3><p>在开始菜单打开 <strong>Windows PowerShell ISE</strong>，新建空白脚本。展开下方源码，确认可信后复制到编辑区，按 Ctrl+A 全选，再按 F8 运行并保留窗口。无需管理员权限。已有连接时直接进入第 3 步。</p>'+
  '<details id="reviewLink"><summary>查看连接脚本</summary><p>脚本只接受开服、保存关服和结束连接。按方案更新独立存档配置，按需临时补充 Steam 模组下载列表，关服后恢复。只运行自己审阅并信任的代码。</p>'+
  '<textarea id="linkScript" rows="7" readonly spellcheck="false" aria-label="PowerShell 连接脚本">正在读取源码…</textarea>'+
  '<div class="row between"><a href="'+project+'/blob/main/camp-link.ps1" class="link" target="_blank" rel="noreferrer">在 GitHub 核对</a>'+btn('copylink','复制脚本')+'</div></details></div></div>'+
  '<div class="link-step"><b>3</b><div><h3>选择连接文件夹</h3><p>看到「连接已开启」后，点击下方按钮，在文件夹选择窗口的地址栏粘贴这段路径并回车，确认选择并允许读写。</p>'+
  '<div class="link-dir"><code>'+esc(folderPath)+'</code><button class="link" data-action="copypath">复制路径</button></div>'+
  '<label class="remember"><input type="checkbox" id="rememberDir" checked> 在本浏览器记住连接目录</label></div></div>'+
  '<div class="modalfoot">'+btn('close','取消')+btn('connect',ico('folder')+'选择连接文件夹','gold')+'</div>',true);
 const area=$('#linkScript'), copy=$('[data-action=copylink]');
 copy.disabled=true;
 fetch('./camp-link.ps1?v=6',{redirect:'error',cache:'no-cache',credentials:'omit'}).then(async res=>{
  if(!res.ok)throw Error();
  const src=(await res.text()).replace(/\r\n/g,'\n').trim();
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(src));
  if(Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')!=='96e261e6aef8a74207651d79365474bf65413d8060ef6bc2d87a36c36d1b3958')throw Error();
  if(area.isConnected){area.value=scriptText=src;copy.disabled=false}
 }).catch(()=>area.value='脚本未加载或版本校验未通过。请强制刷新网页后重试。');
}
function linkDetails(){
 const s=linkState();
 if(s.phase==='offline'){linkIntent='detect';return connectHelp()}
 const live=active(s),waiting=s.phase==='password';
 const name=live?activeName(s):c?.name||'尚未选择服务器';
 show('电脑连接','<p>当前状态　<strong id="linkLive">'+esc(linkLabels[s.phase])+'</strong></p><p>'+esc(name)+'</p>'+
   (waiting?'<p class="notice">请在 PowerShell 窗口输入房间密码并回车。密码不会经过网页。</p>':
   '<p class="sub">连接目录只传递方案和开关服请求。关闭网页不会关服。重新连接时请选择原来的目录，无需重复运行脚本。</p>')+
   (live||c?'<h3 class="divider">本机存档位置</h3><p class="local-path">'+esc(savePath(live?s.id:c.id))+'</p>':'')+
   (live?'<p>请等保存关服完成后再关闭 PowerShell 窗口。</p>':'')+
   (s.phase==='stopping'?'<p class="notice">正在等待官方服务端保存并退出。若长时间无响应，可再次发送保存关服指令。</p>':'')+
   (waiting?'<div class="modalfoot">'+btn('close','知道了')+'</div>':live?foot('webStop','保存关服','返回','danger'):foot('endLink','结束连接','返回')));
}
function confirmLaunch(){
 const s=linkState();
 if(s.phase==='offline'){linkIntent='launch';return connectHelp()}
 if(active(s)||s.phase==='password')return linkDetails();
 if(!s.installed)return showInstall();
 viewedSession=s.session;
 if(c.native)return show('启动已有服务器','<p>启动「'+esc(c.name)+'」的'+(c.caves?'地表和洞穴':'地表')+'。保留原有存档和配置，请确认存档和模组来源可信。</p>'+foot('launchConfirm','确认开服'));
 const mods=enabled(c.mods);
 show('启动服务器','<p><strong>'+esc(c.name)+'</strong> · '+(c.caves?'地表和洞穴':'仅地表')+' · '+c.limit+' 人 · '+(c.offline?'离线局域网':'在线联机')+'</p>'+
 (mods.length?'<details class="mod-summary"><summary>启用 '+mods.length+' 个模组，请确认来源可信</summary><p>'+mods.map(id=>esc(model.mods[id]?.name||id)).join('、')+'</p><p>官方服务端将运行所选模组。连接脚本会按需临时补充下载列表，正常关服后恢复。</p></details>':'<p>未启用模组。</p>')+
 '<p class="sub">首次开服会生成独立存档。再次启动此方案会保留进度，按当前方案更新配置。地图生成规则只在新世界生效。</p>'+
 (c.offline?'':'<p>在线联机需在存档目录放入自己的 cluster_token.txt。请勿把令牌填入网页。</p>')+
 toggle('askPassword','本次设置房间密码',false,'开启后在 PowerShell 中输入，关闭则本次不设密码。')+
 foot('launchConfirm','确认开服'));
}
async function linkAction(action){
 if(action==='link')return linkDetails();
 if(action==='copylink'||action==='copypath'){
  const text=action==='copylink'?scriptText:folderPath;
  if(!text)return;
  try{
   await navigator.clipboard.writeText(text);
   const b=$('[data-action="'+action+'"]');
   if(b){const label=b.textContent;b.textContent='已复制';setTimeout(()=>b.textContent=label,2000)}
  }catch{if(action==='copylink')$('#linkScript').select();warn('无法自动复制，请手动选中并复制。')}
  return;
 }
 if(action==='connect'){
  const data=await chooseFolder($('#rememberDir').checked);
  if(active(data)){pickServer(data.id);return linkDetails()}
  if(data.phase==='password')return linkDetails();
  if(linkIntent==='detect'||!c)return showDetected();
  if(!data.installed)return showInstall();
  if(linkIntent==='create')return reviewSetup();
  if(c.native&&!onDisk(c.id))return showDetected();
  return confirmLaunch();
 }
 if(action==='launch')return confirmLaunch();
 if(action==='launchConfirm'){
  if(viewedSession!==linkState().session)throw Error('连接已变更，请重新确认。');
  const packet=c.native?undefined:startPlan(c,$('[name=askPassword]').checked);
  try{
   const data=await send(c.native?'open':'start',c.id,packet);
   closeDialog();
   toast(data.phase==='password'?'请到 PowerShell 窗口输入房间密码。':'已提交开服，正在等待服务端就绪。');
  }catch(e){
   if(!e.needsToken)throw e;
   show('还需要 Klei 令牌','<p>已在本机准备好存档文件夹。请在文件资源管理器中打开下方路径。</p><p class="local-path">'+esc(savePath(c.id))+'</p><p>在此处新建 <code>cluster_token.txt</code>，使用记事本写入你自己的服务端令牌后保存。请勿放入连接文件夹。</p>'+foot('launch','重新开服','返回'));
  }
  return;
 }
 if(action==='webStop'){
  const s=linkState();
  if(!active(s))return linkDetails();
  stopTarget=s.id;viewedSession=s.session;
  return show('保存关服','<p>即将通知「'+esc(activeName(s))+'」的所有运行分区保存进度并退出。请保持 PowerShell 窗口开启，等待状态变为「已停服」。</p>'+foot('stopConfirm','保存关服','取消','danger'));
 }
 if(action==='stopConfirm'){
  if(viewedSession!==linkState().session)throw Error('连接已变更，请重新确认。');
  await send('stop',stopTarget);closeDialog();toast('已发送保存关服指令。');return;
 }
 if(action==='endLink')return show('结束连接','<p>本次 PowerShell 连接将退出，浏览器会忘记目录。已保存的方案和游戏进度会保留。</p>'+foot('endConfirm','结束连接'));
 if(action==='endConfirm'){
  await send('disconnect');pickServer();toast('已结束连接，可以关闭 PowerShell 窗口。');
 }
}


function planHome(){
 const preset=model.presets[c.worlds.Master.preset]||({survival:'生存',endless:'无尽',wilderness:'荒野'})[c.mode]||'自定义';
 const active=enabled(c.mods);
 main.innerHTML='<section class="hero frame">'+corners+'<div class="heroart" role="img" aria-label="旺达与时钟漩涡"></div><button type="button" data-action="motion" class="motion-switch"></button><div class="heroinfo">'+
 '<button class="eyebrow" data-action="switch">'+(onDisk(c.id)?'本机服务器':'配置草稿')+' '+ico('down')+'</button>'+
 '<div class="titlebar"><h1 title="'+esc(c.name)+'">'+esc(c.name)+'</h1><button class="badge" data-action="link" id="connection" aria-live="polite"></button></div>'+
 '<div class="statline"><span>'+ico('flag')+esc(preset)+'模式</span><i></i><span>'+ico('people')+c.limit+' 人上限</span><i></i><span>'+ico('link')+(c.offline?'离线局域网':'在线联机')+'</span></div>'+
 '<div class="controls"><button type="button" class="btn gold" id="webPrimary" data-action="launch">网页开服</button>'+btn('rollback',ico('rollback')+'回档')+(c.native?btn('nativeInfo','存档详情'):btn('export',ico('backup')+'导出配置'))+'</div><p id="connectionNote" role="status"></p></div></section>'+
 '<div class="overview">'+wrap(heading('Map_Scroll','世界分区',c.native?link('nativeInfo','存档详情'):link('world','调整规则'))+'<div class="regions '+(c.caves?'':'single')+'">'+keys(c.worlds).map(region).join('')+'</div>')+
 wrap(heading('Backpack','已选模组','<span class="count">'+active.length+'</span>'+(c.native?link('inventory','查看模组'):link('library','管理模组')))+'<div class="shelf">'+shelf()+'</div>')+
 '</div><div class="arrival-foot">'+link('detect',hasLink()?'重新检测':'检测本机')+link('steam','安装指南')+link('team','好友协同')+link('desktop','完整本机版')+'</div>';
 refreshLink();mountScenes();
}
function webForm(f){
 return '<div class="formgrid"><label>服务器名称<input name="name" maxlength="60" value="'+esc(f.name)+'" placeholder="给营地取个名字" required></label>'+
 '<label>人数上限<input name="limit" type="number" value="'+f.limit+'" min="1" max="64" required></label>'+
 '<label class="full">服务器描述<input name="desc" maxlength="240" value="'+esc(f.desc)+'" placeholder="可选"></label>'+
 toggle('pause','无人时暂停',f.pause)+toggle('pvp','玩家对战',f.pvp)+toggle('offline','离线局域网',f.offline)+'</div>';
}
function newPlan(){
 if(!guard())return;
 show('新建服务器','<form id="create">'+webForm({name:'',desc:'',limit:6,pause:true,pvp:false,offline:true})+
 '<h3 class="divider">世界与模组</h3><div class="formgrid"><label>地表预设<select name="preset">'+options(model.presets,'SURVIVAL_TOGETHER')+'</select></label>'+
 '<label>模组组合<select name="copyMods"><option value="">从空白开始</option>'+options(Object.fromEntries(model.clusters.map(k=>[k.id,'沿用 '+k.name])),'')+'</select></label>'+
 toggle('caves','开启洞穴',true)+'</div><p class="sub">下一步设置世界规则和模组。取消离线局域网即为在线模式，需在本机添加 Klei 令牌。</p></form>'+foot('build','下一步 · 世界规则'),true);
}
function webValues(el){
 const f=el.elements;
 const data={name:f.namedItem('name').value.trim(),desc:f.desc.value.trim(),limit:Number(f.limit.value),pause:f.pause.checked,pvp:f.pvp.checked,offline:f.offline.checked};
 if(!el.reportValidity()||!data.name)throw Error('请填写有效的名称和人数。');
 if(f.caves)Object.assign(data,{preset:f.preset.value,caves:f.caves.checked,copyMods:f.copyMods.value});
 return data;
}
function planSettings(){
 main.innerHTML=top('Gears','服务器设置',esc(c.name))+'<div class="settingsbox">'+wrap(heading('Tent','房间设置')+
 '<form id="settings">'+webForm(c)+'</form><p class="notice">房间密码可在开服或导出时设置。联机令牌只需在本机添加。</p>')+
 wrap(heading('Chest','方案详情')+'<div class="infolist"><p>地表预设<span>'+esc(model.presets[c.worlds.Master.preset])+'</span></p><p>洞穴<span>'+(c.caves?'已启用':'已关闭')+'</span></p><p>已选模组<span>'+enabled(c.mods).length+'</span></p><p>游戏端口<span>'+(c.caves?'11000 / 11001':'11000')+'</span></p></div><p class="sub">预设和洞穴在新建方案时选择。点击当前方案名称可切换方案。</p><div class="dirs row">'+link('create','新建方案')+link('switch','切换方案')+'</div>')+'</div>'+savebar();
}
function webHelp(){
 show('使用帮助','<p>方案保存在当前浏览器，清除站点数据前请先导出。游戏进度独立保存在开服电脑上。</p><p>在 Windows 的 Chrome 或 Edge 打开首页，点击「检测本机」。连接脚本运行期间可直接从网页开关服。关闭网页后，可以重新选择原连接目录继续管理。</p><p>请仅授权自己的 DST-Camp 连接目录。不要分享或同步它。点击方案名旁的连接状态可查看存档路径与结束连接。</p><p>手机和不支持目录授权的浏览器仍可配置、导出。流量有限时可关闭首页动效。</p><a class="link" href="'+project+'" target="_blank" rel="noreferrer">GitHub 项目与使用说明</a>'+foot('desktop','完整本机版','返回'));
}
function webAction(action){
 if(!c&&action==='export')return newPlan();
 if(action==='settings')return go('settings');
 if(action==='export'){
  show('导出服务器配置','<p>'+esc(c.name)+' · '+(c.caves?'地表和洞穴':'仅地表')+' · '+enabled(c.mods).length+' 个模组</p>'+
  '<label>房间密码（可选）<input id="exportPass" type="password" autocomplete="new-password" maxlength="64" placeholder="留空即不设密码"></label>'+
  '<p class="sub">密码仅写入本次下载的 cluster.ini，不在浏览器中保存。请保管好下载文件。</p>'+
  (c.offline?'':'<p class="notice">在线模式请在解压后自行添加 cluster_token.txt。切勿将令牌提交到 GitHub。</p>')+foot('zip','下载 ZIP'));
 }
 if(action==='zip'){
  download(c,value('exportPass'));closeDialog();toast('已生成配置包，解压后可查看使用说明。');
 }
 if(action==='desktop'){
  show('完整本机版（可选）','<p>只需开关服时可直接使用首页的「检测本机」。需要管理原有存档、查看完整日志、备份或回档时可选择 Windows 本机版。两种方式的存档目录独立。</p>'+
  '<ol class="howto"><li>在 Steam 工具中安装 Don’t Starve Together Dedicated Server。安装 Python 3.12 或更高版本，并运行 <code>python -m pip install psutil</code>。</li>'+
  '<li>本机版自动识别「文档 → Klei → DoNotStarveTogether」下的专用服存档。如要导入，请将配置包内的 Camp_… 文件夹放入该目录，不要覆盖原有存档。在线联机请在本地添加 cluster_token.txt。</li>'+
  '<li>下载并解压本机版，双击 <code>start.cmd</code>。选中对应的服务器后，可以在停服状态下点击「回档」。</li></ol>'+
  '<div class="modalfoot">'+(c&&!c.native?btn('export','导出配置'):btn('close','返回'))+'<a class="btn gold" href="'+archive+'" rel="noreferrer">下载本机版</a></div>',true);
 }
}


function controls(){
 const state=statusName(),other=st.busy&&!st.active;
 const busy=state==='stopping';
 const ctl=st.active?btn('stop',ico('stop')+(busy?'正在关服':'保存关服'),'danger'):btn('start',ico('play')+'启动服务器','gold');
 return ctl.replace('<button','<button '+disabled(busy||other||!model.installed))+
 btn('rollback',ico('rollback')+'回档').replace('<button','<button '+(editLocked()?'disabled title="请先保存关服"':''))+
 btn('backup',ico('backup')+'备份存档').replace('<button','<button '+disabled(editLocked()));
}
function note(){
 if(!model.installed)return '未检测到官方专用服务器，请检查安装目录。';
 if(st.external&&!st.active)return '检测到外部开服进程，请在原控制台关服后再使用面板。';
 if(st.busy&&!st.active)return '另一组世界正在运行，请先关闭它再启动此服。';
 if(st.active){
  const missing=enabled(c.mods).filter(i=>Object.values(st.worlds).some(w=>w.ready&&!w.loaded.includes(i)));
  if(missing.length)return '未完全加载的模组：'+missing.map(k=>model.mods[k]?.name||k).join('、');
  if(statusName()==='linking')return '两个分区正在建立连接，请稍候。';
  if(statusName()==='running')return (c.caves?'地表与洞穴已互联 · ':'')+'已加载 '+enabled(c.mods).length+' 个模组';
  if(statusName()==='starting')return '正在加载世界和模组，请查看下方运行日志。';
 }
 if(statusName()==='failed')return '启动未完成，请查看下方运行日志。';
 return '';
}
function stats(){
 const clock=st.clock;
 return '<span>'+ico('sun')+(clock.day?'第 '+clock.day+' 天 · '+(seasons[clock.season]||'未知季节'):'尚未生成')+'</span><i></i><span>'+ico('people')+st.players+' / '+c.limit+' 人</span><i></i><span>'+ico('flag')+esc(model.presets[c.worlds.Master.preset]||'自定义')+'模式</span>';
}
function region(s){
 let state=st.worlds[s].state;
 return '<button class="region '+s+'" data-region="'+s+'"><strong>'+zh[s]+'</strong><em>'+s+'</em><span class="row"><span id="badge-'+s+'" class="'+state+'"><i class="dot"></i>'+(state==='draft'?'已配置':state==='off'?'未运行':labels[state])+'</span><span class="end">端口 '+c.worlds[s].port+'</span></span></button>';
}
function shelf(){
 const active=enabled(c.mods);
 return Array.from({length:10},(_,i)=>{
  let id=active[i],m=model.mods[id];
  if(i===9&&active.length>10)return '<button class="slot" data-go="mods"><span class="plus">+'+(active.length-9)+'</span></button>';
  return m?'<button class="slot" data-inspect="'+id+'" title="'+esc(m.name)+'" aria-label="'+esc(m.name)+'">'+img(m.image)+'</button>':'<button aria-label="添加模组" data-go="mods" class="slot off"><span class="plus">+</span></button>';
 }).join('');
}
function logBody(tall=false){
 return '<div class="heading">'+(tall?'':img('Feather_Pencil')+'<h2>运行日志</h2>')+tabs('log',c.caves?zh:{Master:'地表'},logShard)+(tall?'<button class="link" data-action="copy">复制日志</button>':'<button class="link" data-action="logs">展开日志 '+ico('expand')+'</button>')+'</div><div class="loglines '+(tall?'tall':'')+'" tabindex="0"></div>';
}
function fillLogs(force=false){
 const rows=st.worlds[logShard]?.logs||[];
 const html=rows.map(row=>{
  const parts=row.match(/^\[([\d:]+)\]:?\s*(.*)$/);
  return '<div class="'+(/error|failed|timeout|timed out|LUA ERROR/i.test(row)?'bad':/now connected|finished successfully|server started|Sim paused|Serializing world/i.test(row)?'good':'')+'">'+(parts?'<time>'+esc(parts[1])+'</time>'+esc(parts[2]):esc(row))+'</div>';
 }).join('')||'该分区暂无日志。';
 $$('.loglines').forEach(el=>{
  const bottom=el.scrollHeight-el.scrollTop-el.clientHeight<32;
  if(el.innerHTML!==html)el.innerHTML=html;
  if(force||bottom)el.scrollTop=el.scrollHeight;
 });
}
const deployURL='https://deploy.workers.cloudflare.com/?url=https://github.com/lvnie159357-afk/dst-camp/tree/main/cloud';
const cloudURL='https://github.com/lvnie159357-afk/dst-camp/blob/main/SHARING.md';
const guide='<a href="'+cloudURL+'" target="_blank" rel="noreferrer" class="link">双人交接教程 ↗</a>';
function syncLine(){
 const s=st?.sync,r=s?.remote;
 if(!s)return '用邀请码绑定两台电脑，轮流开服';
 if(s.error)return s.error;
 if(!r)return '本机 v'+s.local+' · 正在查询云端…';
 const owner=r.host==='owner'?'房主':'好友';
 const host=r.host?(r.mine?'本机':owner)+'持有开服权 · '+r.online+' 人在线':'可接手';
 return (s.pending&&!st.active?'等待上传确认':host)+'　·　云端 v'+r.rev+(r.day?' · 第 '+r.day+' 天':'')+(r.rev>s.local?' · 开服前将同步':'');
}
function shareBar(){
 return '<section class="handoff">'+ico('people')+'<div><strong>好友协同</strong><span id="syncLine">'+esc(syncLine())+'</span></div>'+
  btn('team',st.sync?'管理交接':'邀请 / 加入')+'</section>';
}
let checkingRoom=false;
async function refreshRoom(){
 if(checkingRoom||!c||!st?.sync||pending||document.hidden)return;
 checkingRoom=true;
 const old=c;
 try{
  const result=await api('room-status',{id:c.id});
  if(old===c&&!pending){
   st.sync=result.sync;
   if($('#syncLine'))$('#syncLine').textContent=syncLine();
   if($('#liveSync'))$('#liveSync').textContent=syncLine();
  }
 }catch{}finally{checkingRoom=false}
}
function showTeam(){
 const s=st?.sync,r=s?.remote;
 if(!s){
  show('好友协同','<p>两台电脑，一份进度。开服前自动同步，正常关服后上传。请等到「可接手」再关闭电脑。</p>'+
   '<p class="sub">房主首次设置需要部署一个私有交接服务。好友只需本机版和邀请码。仅与可信好友分享，双方都能修改世界、模组和房间配置。</p>'+guide+
   '<div class="modalfoot team-actions">'+btn('team-join','输入邀请码')+(c?btn('team-create','共享此存档','gold'):'')+'</div>');
  return;
 }
 const owner=s.role==='owner';
 const ready=!editLocked();
 const ctl=(id,label,cls='')=>btn('team-'+id,label,cls).replace('<button','<button '+disabled(!ready));
 show('管理交接','<p class="team-name">'+esc(c.name)+' · '+(owner?'我是房主':'我是好友')+' · 本机 v'+s.local+'</p>'+
  '<p class="rb-summary" id="liveSync">'+esc(syncLine())+'</p>'+
  '<p class="sub">'+(ready?'开服前自动拉取更新。改过规则、模组或做过回档，请点「上传进度」交给对方。':'请先保存关服，再等待交接完成。')+'</p>'+
  '<div class="team-actions">'+btn('team-refresh','刷新状态')+ctl('push',s.pending?'重试交接':'上传进度','gold')+ctl('pull','拉取云端')+
  (owner?ctl(r?.hasGuest?'revoke':'invite',r?.hasGuest?'移除好友':'生成邀请码')+(!r?.hasGuest?ctl('revoke','撤销邀请'):''):'')+
  (owner&&r?.host&&r.age>=180?ctl('reset','异常解锁','danger'):'')+ctl('unlink','解除绑定')+'</div>'+
  '<p class="sub">手动拉取会先备份，再替换本地进度。断网或意外退出时不会自动让出开服权。只有确认双方都已停服才可异常解锁。</p>'+guide,true);
}
const syncPrompts={
 push:['上传进度','将当前世界、角色背包、规则和模组配置加密上传。上传成功后对方即可接手。'],
 pull:['拉取云端','本机未上传的修改将被替换。先备份当前进度，再恢复云端存档。'],
 revoke:['撤销访问','所有未使用的邀请码和好友授权都会失效。无法撤回对方已经下载的文件。'],
 reset:['异常解锁','仅在双方确认已停服且三分钟没有心跳时使用。上台电脑未上传的进度不会出现在云端。仍在运行时解锁会造成两个世界分叉。'],
 unlink:['解除绑定','保留本地存档。房主解除绑定会同时撤销好友授权。云端副本需到 Cloudflare 中删除。']
};
let challenge;
async function teamAction(act){
 if(act==='team'){showTeam();return}
 const op=act.slice(5);
 if(op==='refresh'){
  const out=await api('room-status',{id:c.id});
  st.sync=out.sync;showTeam();return;
 }
 if(op==='create'){
  if(editLocked())throw Error('请先保存关服，再共享存档。');
  const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
  show('共享「'+esc(c.name)+'」','<p>① 复制下方部署密钥，在 <a class="link" href="'+deployURL+'" target="_blank" rel="noreferrer">Cloudflare 部署页面 ↗</a> 填入 CAMP_ADMIN，完成部署。请自行保管，别发给好友。</p>'+
   '<label>部署密钥 CAMP_ADMIN<input autocomplete="off" spellcheck="false" id="teamSecret" value="'+secret+'"></label>'+link('team-secret','复制部署密钥')+
   '<label>② 粘贴部署后的服务地址<input autocomplete="off" id="teamUrl" placeholder="https://服务名.账户名.workers.dev"></label>'+
   '<p class="sub">已有服务可填原密钥和地址。仅使用自己控制的服务。地表、洞穴、角色、服务器配置（含房间密码）在本机加密后上传，不含 Klei 令牌、日志和模组程序。好友可读取这些内容。</p>'+
   guide+foot('team-init','上传并邀请'),true);return;
 }
 if(op==='secret'||op==='copy'){
  const el=$(op==='secret'?'#teamSecret':'#inviteCode');
  el.select();
  try{await navigator.clipboard.writeText(el.value);warn('已复制。')}catch{warn('已选中，请按 Ctrl+C 复制。')}
  return;
 }
 if(op==='join'){
  show('加入好友的世界','<p>只接受可信好友的邀请。云端包含世界和模组配置，会在独立目录中创建新存档，不覆盖原有世界。</p>'+
   '<label>一次性邀请码<input id="teamCode" placeholder="CAMP1.…" spellcheck="false" autocomplete="off"></label>'+
   '<label>自己的 Klei 专服令牌（联机房间必填）<input id="teamToken" type="password" autocomplete="off"></label>'+
   '<p class="sub">令牌只保存在本机。<a href="https://accounts.klei.com/account/game/servers?game=DontStarveTogether" target="_blank" rel="noreferrer" class="link">前往 Klei 获取令牌 ↗</a></p>'+foot('team-accept','加入并同步'),true);return;
 }
 if(syncPrompts[op]){
  challenge={action:op,id:c.id,rev:st.sync?.remote?.rev};
  const [title,desc]=syncPrompts[op];
  show(title,'<p>'+desc+'</p>'+foot('team-execute','确认'+title,'取消',op==='push'?'gold':'danger'));return;
 }
 if(op==='accept'){
  const code=value('teamCode').trim(),token=value('teamToken').trim();
  if(!code)throw Error('请先粘贴邀请码。');
  warn('正在验证邀请并下载…');
  apply(await api('join',{code,token}));go('home',true);toast('已加入，可在首页启动服务器。');return;
 }
 const request=op==='init'?{id:c.id,action:'create',admin:value('teamSecret').trim(),url:value('teamUrl').trim()}:
  op==='invite'?{id:c.id,action:'invite'}:challenge;
 if(!request||request.id!==c.id)return;
 warn('正在处理，请勿关闭窗口…');
 const out=await api('room',request);
 const id=c.id;
 apply(await api('model',{id}));go('home',true);
 if(out.code){
  show('邀请好友','<p>复制邀请码，私下发给一位可信好友。邀请码含解密密钥，有效期 24 小时，只能绑定一台好友电脑。重新生成会让旧邀请失效。</p>'+
   '<input readonly id="inviteCode" aria-label="邀请码" value="'+esc(out.code)+'"><p class="sub">好友下载新版，双击 start.cmd，在「好友协同」中输入邀请码和自己的 Klei 令牌。</p>'+
   guide+foot('team-copy','复制邀请码','完成'),true);
 }else toast('操作完成，已更新协同状态。');
}

function home(){
 const state=statusName();
 main.innerHTML='<section class="hero frame">'+corners+'<div class="heroart" role="img" aria-label="旺达与时钟漩涡"></div><button type="button" data-action="motion" class="motion-switch"></button><div class="heroinfo">'+
 '<button class="eyebrow" data-action="switch">当前服务器 '+ico('down')+'</button>'+
 '<div class="titlebar"><h1 title="'+esc(c.name)+'">'+esc(c.name)+'</h1><div class="badge '+state+'" id="badge"><i class="dot"></i>'+labels[state]+'</div></div>'+
 '<div class="statline">'+stats()+'</div><div class="controls">'+controls()+'</div><div class="hero-note" '+(!note()?'hidden':'')+'>'+esc(note())+'</div></div></section>'+shareBar()+
 '<div class="overview">'+wrap(heading('Map_Scroll','世界分区',link('world','调整规则'))+'<div class="regions '+(c.caves?'':'single')+'">'+keys(c.worlds).map(region).join('')+'</div>')+
 wrap(heading('Backpack','已启用模组','<span class="count">'+enabled(c.mods).length+'</span>'+link('library','管理模组'))+'<div class="shelf">'+shelf()+'</div>')+
 '</div>'+wrap(logBody(),'logpanel');
 mountScenes();
 fillLogs(true);
}
function refreshHome(){
 if($('#syncLine'))$('#syncLine').textContent=syncLine();
 const state=statusName();
 $('#badge').className='badge '+state;
 $('#badge').innerHTML='<i class="dot"></i>'+labels[state];
 $('.statline').innerHTML=stats();
 const ctl=controls();
 if($('.controls').dataset.last!==ctl){$('.controls').dataset.last=ctl;$('.controls').innerHTML=ctl}
 $('.hero-note').hidden=!note();$('.hero-note').textContent=note();
 for(const s in st.worlds){
  const el=$('#badge-'+s),t=st.worlds[s].state;
  el.className=t;el.innerHTML='<i class="dot"></i>'+(t==='off'?'未运行':labels[t]);
 }
 fillLogs();
}
async function poll(){
 if(pending||!c)return;
 const before=c;
 try{
  const result=await api('status',{id:c.id});
  if(pending||before!==c)return;
  st=result;$('#lost').hidden=true;
  if(page==='home')refreshHome();else saveState();
 }catch(e){$('#lost').hidden=false}
}
function top(icon,title,sub){
 return '<div class="crumb"><button class="link" data-go="home">'+ico('left')+'营地总览</button><span>/</span><button class="link" data-action="switch">'+esc(c.name)+ico('down')+'</button></div><div class="section-title">'+img(icon)+'<h1>'+title+'</h1><small>'+sub+'</small></div>';
}
function savebar(){
 return '<div class="savebar"><span id="changes"></span><div class="row">'+btn('discard','撤销修改')+btn('save',ico('tick')+'保存设置','gold')+setupBar()+'</div></div>';
}
function saveState(){
 if(!$('#changes'))return;
 $('#changes').textContent=publicMode?(dirty?'有未保存的方案修改':'方案已保存在此浏览器'):editLocked()?'服务器运行中，请先关服再保存。':dirty?'有未保存的修改，保存后下次开服生效。':'已与本机配置同步';
 $('[data-action="save"]').disabled=!dirty||editLocked();
 $('[data-action="discard"]').disabled=!dirty;
}
function notices(){
 return c.warnings.map(t=>'<p class="notice">'+esc(t)+'</p>').join('');
}
function modPage(){
 const guide=configPending()?'<p class="notice">去 Steam 创意工坊复制模组 ID 或链接，再点「添加模组」。也可以跳过模组，直接确认配置。</p>':'';
 main.innerHTML=top('Hammer','模组工坊','地表和洞穴共用同一套模组')+
 guide+wrap('<div class="tools"><label class="search">'+ico('search')+'<input id="search" placeholder="搜索模组名称或 ID" aria-label="搜索模组" value="'+esc(q)+'"></label>'+
 '<a class="link" target="_blank" rel="noreferrer" href="https://steamcommunity.com/app/322330/workshop/">Steam 创意工坊 ↗</a>'+btn('packs',img('Backpack')+'我的组合')+btn('addmod','＋ 添加模组','gold')+'</div>'+notices()+
 '<div class="row filters"><div id="modtabs"></div><button class="link end" data-action="none">全部停用</button></div><div class="modgrid"></div>')+savebar();
 filterMods();
}
function filterMods(){
 const active=enabled(modDraft);
 $('#modtabs').innerHTML=tabs('filter',{all:'全部 '+keys(lib).length,on:'已启用 '+active.length,off:'未启用 '+(keys(lib).length-active.length)},modFilter);
 const list=entries(lib).filter(([id,m])=>(modFilter==='all'||(modFilter==='on')===!!modDraft[id])&&[id,m.name,m.title].join(' ').toLowerCase().includes(q.toLowerCase().trim()));
 list.sort((a,b)=>Number(!!c.mods[b[0]])-Number(!!c.mods[a[0]]));
 $('.modgrid').innerHTML=list.map(([id,m])=>'<article class="mod '+(modDraft[id]?'selected':'')+'"><button class="modinfo" data-inspect="'+id+'">'+img(m.image,'modpic')+'<span><strong>'+esc(m.name)+'</strong><small>'+esc(m.title&&m.title!==m.name?m.title:id)+'</small><small>'+(publicMode?(modDraft[id]?'已加入方案':'可加入方案'):m.local?'服务端已有':m.available?'本地已订阅':'开服时下载')+'</small></span></button><label class="toggle"><input type="checkbox" role="switch" aria-label="启用 '+esc(m.name)+'" data-mod="'+id+'" '+check(modDraft[id])+' '+disabled(c.modsLocked)+'><i></i></label></article>').join('')||empty('没有匹配的模组。');
}
function inspect(id){
 const m=(page==='mods'?lib:model.mods)[id];
 const live=publicMode?((page==='mods'?modDraft:c.mods)[id]?'已启用':'未启用'):entries(st.worlds).map(([sh,w])=>zh[sh]+(w.loaded.includes(id)?'已加载':'未加载')).join(' · ');
 show('模组详情','<div class="detail">'+img(m.image,'modpic')+'<div><h3>'+esc(m.name)+'</h3><p class="sub">'+esc(m.title)+'</p><p>ID '+id+' '+esc(m.version?'· v'+m.version:'')+'</p></div></div><p>'+(publicMode?'当前方案':st.active?'本次启动':'最近日志')+' · '+live+'</p><p><a class="link" target="_blank" rel="noreferrer" href="https://steamcommunity.com/sharedfiles/filedetails/?id='+id+'">查看创意工坊页面 ↗</a></p>'+foot('library','管理模组','关闭'));
}
function packDialog(){
 const list=packs();
 show('我的模组组合','<p class="sub">将当前勾选的 '+enabled(modDraft).length+' 个模组 ID 保存在此浏览器，可在其他服务器上载入。载入后点击“保存设置”才会应用。</p>'+
 '<div class="row packname"><input id="packname" aria-label="组合名" maxlength="24" placeholder="给这套组合取名">'+btn('storepack','保存组合','gold')+'</div>'+
 list.map((p,i)=>'<div class="pack"><div><strong>'+esc(p.name)+'</strong><small>'+p.ids.length+' 个模组</small></div><button class="link" data-loadpack="'+i+'">载入</button><button aria-label="删除组合" data-delpack="'+i+'">'+ico('close')+'</button></div>').join(''));
}
function changePack(action,index){
 const list=packs();
 if(action==='save'){
  const name=value('packname').trim();
  if(!name||!enabled(modDraft).length)throw Error('请填写名称，并至少勾选一个模组。');
  if(list.some(v=>v.name===name))throw Error('已有同名组合，请换个名称。');
  list.push({name,ids:enabled(modDraft)});
 }else if(action==='del'){
  if(!confirm('从浏览器移除这套组合？存档不会受到影响。'))return;
  list.splice(index,1);
 }else{
  if(c.modsLocked)throw Error('当前模组文件为只读。');
  const {ids}=list[index];
  modDraft=Object.fromEntries(keys(c.mods).map(k=>[k,false]));
  for(const id of ids){
   lib[id]??={name:'创意工坊模组 '+id,image:'Gears.png'};
   modDraft[id]=true;
  }
  dirty=!equal(modDraft,c.mods);modFilter='on';q='';closeDialog();modPage();saveState();toast('已载入组合，请检查后保存。');return;
 }
 localStorage.setItem('camp-mod-packs',JSON.stringify(list));packDialog();
}
const artKeys={autumn:'Pine_Cone',winter:'Ice',spring:'Carrot',summer:'Thermal_Stone',day:'Torch',portalresurection:'Life_Giving_Amulet',basicresource_regrowth:'Cut_Grass',ghostenabled:'Skeleton',ghostsanitydrain:'Crow',healthpenalty:'Spider_Gland',resettime:'Lantern',hunger:'Meat',temperaturedamage:'Beefalo_Hat',weather:'Rainometer',wildfires:'Campfire',frograin:'Frog',lightning:'Lightning_Rod',meteorshowers:'Moon_Rock',hounds:'Hound',deerclops:'Deerclops',bearger:'Bearger',dragonfly:'Dragonfly',goosemoose:'Beefalo_Wool',wormattacks:'Depths_Worm',cave_spiders:'Spider',sapling:'Twigs',bats:'Bat',world_size:'Map_Scroll',trees:'Evergreen',grass:'Cut_Grass',berrybush:'Berry_Bush',spiders:'Spider_Den',beefalo:'Beefalo',rocky:'Rock_Lobster',cavelight:'Lantern',flower_cave:'Light_Bulb',earthquakes:'Pickaxe',rifts_frequency_cave:'Purple_Gem',acidrain_enabled:'Rainometer'};
function rulesPage(){
 main.innerHTML=top('Map_Scroll','世界规则','分区独立配置')+wrap(
 '<div class="row between ruleheader">'+tabs('shard',c.caves?zh:{Master:'地表'},shard)+tabs('tab',{settings:'世界设置',gen:'地图生成'},tab)+'</div>'+notices()+'<div id="fields"></div>')+savebar();
 ruleFields();
}
function ruleFields(){
 const info=c.worlds[shard],locked=info.created&&tab==='gen';
 const groups={};
 for(const r of model.rules.filter(r=>r.scope.includes(shard[0])&&r.gen===(tab==='gen'))){
  const val=worldDraft[shard][r.key],opts={...model.choices[r.kind]};
  if(!Object.hasOwn(opts,val))opts[val]=val;
  (groups[r.group]??=[]).push('<label class="rule"><span>'+img(artKeys[r.key]||(r.gen?'Map_Scroll':'Axe'))+esc(r.name)+'</span><select data-rule="'+r.key+'" '+disabled(locked)+'>'+options(opts,val)+'</select></label>');
 }
 const preset=model.presets[info.preset]||({'DST_CAVE':'默认洞穴'}[info.preset])||info.preset;
 $('#fields').innerHTML=info.locked?empty('自定义规则文件已锁定。'):'<p class="notice">'+esc(preset)+'预设 · '+(locked?'地图已生成，以下选项只读。新建服务器后可在首次启动前修改。':tab==='gen'?'首次开服生成地图时生效。':'当前设置在下次启动时载入。')+'</p>'+
 entries(groups).map(([title,html])=>'<h3 class="divider">'+title+'</h3><div class="rulegrid">'+html.join('')+'</div>').join('');
}


function basics(data,newWorld=false){
 return '<div class="formgrid"><label>服务器名称<input name="name" autocomplete="off" maxlength="60" required value="'+esc(data.name)+'" placeholder="给营地取个名字"></label>'+
 '<label>人数上限<input name="limit" type="number" min="1" max="64" value="'+data.limit+'" required></label>'+
 '<label class="full">服务器描述<input name="desc" maxlength="240" value="'+esc(data.desc)+'" placeholder="可选"></label>'+
 '<label class="full">房间密码<input type="password" autocomplete="new-password" name="newPass" maxlength="64" placeholder="'+(data.password?'已设置，留空保持不变':'不设密码时其他人也可以加入')+'"></label>'+
 (data.password?'<label class="full plain"><input name="clearPass" type="checkbox"> 清除已有密码</label>':'')+
 toggle('pause','无人时暂停',data.pause)+toggle('pvp','玩家对战',data.pvp)+'</div>';
}
function settingsPage(){
 if(publicMode)return planSettings();
 main.innerHTML=top('Gears','服务器设置',esc(c.name))+'<div class="settingsbox">'+wrap(
 heading('Tent','房间设置')+'<form id="settings">'+basics(c)+'</form>')+wrap(heading('Chest','服务器文件')+
 '<div class="infolist"><p>存档目录 <span>'+esc(c.id)+'</span></p><p>网络模式 <span>'+(c.offline?'离线局域网':'在线联机')+'</span></p><p>联机令牌 <span>'+(c.token?'已配置':c.offline?'无需配置':'缺失')+'</span></p><p>游戏模式 <span>'+esc(c.mode)+'</span></p><p>地表预设 <span>'+esc(model.presets[c.worlds.Master.preset]||c.worlds.Master.preset)+'</span></p><p>最近存档 <span>'+esc(st.clock.saved||'尚未生成')+'</span></p></div><div class="row dirs">'+link('folder','打开存档')+link('backups','备份目录')+link('server','服务端目录')+'</div><p class="sub">手动备份包含世界存档和房间配置，不含联机令牌。请妥善保管备份。</p>')+'</div>'+savebar();
}
function creation(){
 if(publicMode)return newPlan();
 if(!guard())return;
 const origin=model.clusters.filter(k=>k.token);
 show('新建专用服务器','<form id="create">'+basics({name:'',limit:6,desc:'',pause:true,pvp:false},true)+
 '<h3 class="divider">世界与联机</h3><div class="formgrid"><label>地表预设<select name="preset">'+options(model.presets,'SURVIVAL_TOGETHER')+'</select></label>'+
 '<label>模组组合<select name="copyMods"><option value="">从空白开始</option>'+options(Object.fromEntries(model.clusters.map(k=>[k.id,'沿用 '+k.name])),c?.id)+'</select></label>'+
 toggle('caves','开启洞穴',true)+toggle('offline','离线局域网',!origin.length)+
 '<label class="full" id="tokenSource">Klei 联机令牌<select name="tokenFrom">'+origin.map(k=>'<option value="'+esc(k.id)+'">沿用 '+esc(k.name)+' 的本机令牌</option>').join('')+'<option value="">输入新令牌</option></select></label>'+
 '<label class="full" id="tokenBox">服务器令牌<input name="token" type="password" autocomplete="new-password" placeholder="仅保存到新存档的 cluster_token.txt"></label></div>'+
 '<p class="sub">创建独立存档，默认端口为 11000 和 11001。首次启动前可调整地图生成规则。本面板同一时间只启动一组世界。</p></form>'+foot('build','创建服务器'),true);
 tokenState();
}
function tokenState(){
 if(publicMode)return;
 const f=$('#create').elements;
 $('#tokenSource').hidden=f.offline.checked;
 $('#tokenBox').hidden=f.offline.checked||!!f.tokenFrom.value;
}
function formValues(el){
 if(publicMode)return webValues(el);
 const f=el.elements;
 const data={name:f.namedItem('name').value.trim(),desc:f.desc.value.trim(),limit:Number(f.limit.value),newPass:f.newPass.value,clearPass:!!f.clearPass?.checked,pause:f.pause.checked,pvp:f.pvp.checked};
 if(!el.reportValidity()||!data.name)throw Error('请填写有效的名称和人数。');
 if(data.newPass&&data.clearPass)throw Error('请取消清除密码选项，再输入新密码。');
 if(f.caves)Object.assign(data,{preset:f.preset.value,caves:f.caves.checked,offline:f.offline.checked,copyMods:f.copyMods.value,tokenFrom:f.tokenFrom.value,token:f.token.value.trim()});
 return data;
}
function switcher(){
 if(!guard())return;
 show(publicMode?'选择服务器或草稿':'选择服务器','<div class="picklist">'+model.clusters.map(k=>'<button data-choose="'+esc(k.id)+'">'+img('Tent')+'<span>'+esc(k.name)+'<small>'+(publicMode?(onDisk(k.id)?'本机存档 · '+esc(onDisk(k.id).folder):'浏览器草稿 · '+esc(k.id)):esc(k.id))+'</small></span>'+(k.id===c?.id?ico('tick'):ico('right'))+'</button>').join('')+'</div>'+foot('create',publicMode?'＋ 新建服务器':'＋ 新建服务器','关闭'));
}
function help(){
 if(publicMode)return webHelp();
 show('面板信息','<p>永恒营地连接本机 Klei 专用服务器。关闭浏览器后面板和服务器会继续运行，双击启动器即可回来。</p><p>面板启动的世界请使用“保存关服”。外部脚本启动的世界需要在原控制台关闭。</p>'+
 '<h3 class="divider">本机目录</h3><div class="paths">'+esc(model.server)+'<br>'+esc(model.root)+'<br>'+esc(model.backups)+'</div>'+
 '<p class="sub">营地总览的动图和场景视频直接来自 Klei 论坛及 Steam。点旺达图片右下角的按钮可切换静态图，偏好会保存在本机浏览器。素材出处见随附说明。</p>'+foot('exit','退出面板','返回'));
}
function addDialog(){
 show('添加创意工坊模组','<label>模组 ID 或 Steam 创意工坊链接<input id="modid" placeholder="例如 378160973" autocomplete="off" maxlength="600"></label><p class="sub">请使用饥荒联机版的服务端模组，确认作者可信。导出或保存配置后，所选模组由官方服务端在开服时下载。</p>'+foot('add','加入组合'));
 $('#modid').focus();
}
function addMod(){
 let raw=value('modid').trim();
 if(!/^\d+$/.test(raw)){
  let url;try{url=new URL(raw)}catch{}
  if(!url||url.hostname!=='steamcommunity.com'||!/^\/(sharedfiles|workshop)\/filedetails\/?$/.test(url.pathname))throw Error('请输入模组数字 ID 或 Steam 详情页链接。');
  raw=url.searchParams.get('id')||'';
 }
 if(!/^[1-9]\d{4,11}$/.test(raw))throw Error('请检查模组 ID。');
 if(c.modsLocked)throw Error('此模组文件为自定义脚本，不能直接修改。');
 lib[raw]??={name:'创意工坊模组 '+raw,image:'Gears.png'};
 modDraft[raw]=true;
 modFilter='on';q=raw;closeDialog();modPage();dirty=!equal(c.mods,modDraft);saveState();
}
function setChanges(){
 const changes={id:c.id,rev:c.rev};
 if(page==='settings')changes.settings=formValues($('#settings'));
 if(page==='mods')changes.mods=modDraft;
 if(page==='rules'){
  changes.rules={};
  for(const [s,world] of entries(worldDraft)){
   let diff=entries(world).filter(([k,v])=>c.worlds[s].rules[k]!==v);
   if(diff.length)changes.rules[s]=Object.fromEntries(diff);
  }
 }
 return changes;
}
const ranges={all:'全服',Master:'仅地表',Caves:'仅洞穴'};
let historyData,selection,confirmed;
const period=p=>'第 '+p.day+' 天 · '+(seasons[p.season]||'未知季节');
const selectedShards=()=>selection.scope==='all'?keys(historyData.worlds):[selection.scope];
function choicesForScope(){
 const groups=selectedShards().map(sh=>historyData.worlds[sh]);
 return groups[0].filter(row=>groups.every(g=>g.some(p=>p.number===row.number))&&
  groups.some(g=>g[0]?.number>row.number));
}
function webShare(){
 show('好友协同','<p>一份世界，两台电脑轮流开服。请双方安装 Steam 官方专用服务器，下载并解压新版 <a class="link" href="https://github.com/lvnie159357-afk/dst-camp/archive/refs/heads/main.zip">Windows 本机版 ↗</a>，按教程装好依赖，双击 start.cmd。</p>'+
  '<p>房主在本机主页选择「邀请 / 加入」→「共享此存档」，首次按提示部署交接服务，私下发给好友一次性邀请码。</p>'+
  '<p>好友在本机点击「加入好友」或「输入邀请码」，填写邀请码和自己的 Klei 令牌。以后等对方保存关服、显示「可接手」再开服。</p>'+
  '<p class="sub">邀请码和令牌仅在本机面板填写。请勿发到公开网页、群聊或 GitHub。</p>'+
  '<div class="modalfoot">'+guide+'<a class="btn gold" href="'+localPanel+'#share" rel="noreferrer" target="_blank">打开本机面板</a></div>',true);
}
function webRollback(){
 show('存档回档','<p>先保存关服，再打开新版 Windows 本机面板。在主页点击「回档」，选择存档号、世界分区和是否恢复玩家背包。</p>'+
  '<p class="sub">回档只在本机执行。完整面板读取文档中 Klei 的专用服存档。临时连接创建的世界保存在另一目录，浏览器草稿没有游戏进度。</p>'+
  '<p>请先核对服务器名和存档目录。确认回档后会自动备份，不会自动开服。</p>'+
  '<div class="modalfoot">'+btn('desktop','本机版说明')+'<a class="btn gold" href="'+localPanel+'#rollback" rel="noreferrer" target="_blank">打开本机面板</a></div>',true);
}
function rollbackDialog(){
 const worlds=historyData.worlds;
 const choices=choicesForScope();
 if(!choices.some(p=>p.number===selection.number))selection.number=choices[0]?.number;
 const summary=keys(worlds).map(sh=>zh[sh]+' '+(worlds[sh].length?'#'+worlds[sh][0].number:'暂无存档')).join('　');
 const tabsHtml=worlds.Caves?tabs('scope',ranges,selection.scope):'';
 const rows=choices.map(p=>{
  const other=selection.scope==='all'&&worlds.Caves?.find(v=>v.number===p.number);
  const day=other&&other.day!==p.day?'地表 '+p.day+' 天 · 洞穴 '+other.day+' 天':period(p);
  return '<button type="button" class="rb-point" data-point="'+p.number+'" aria-pressed="'+(selection.number===p.number)+'"><b>#'+p.number+'</b><span>'+day+'</span><time>'+p.saved+'</time>'+ico('tick')+'</button>';
 }).join('');
 show('存档回档','<div class="rb"><div class="rb-current"><strong>'+esc(c.name)+'</strong><span>当前　'+summary+'</span></div>'+
  tabsHtml+(choices.length?
  '<div class="rb-search"><label for="rb-number">目标存档号</label><input id="rb-number" inputmode="numeric" autocomplete="off" maxlength="10" value="'+selection.number+'"><small>也可点选下方存档</small></div>'+
  '<div class="rb-list">'+rows+'</div>'+
  toggle('rbPlayers','同步回退玩家和背包',selection.players,'包含所有分区的玩家、装备、位置和登录分区。')+
  '<p class="sub" id="rb-advice"></p><p class="sub">确认后自动备份，回档完成后保持关服。</p>':
  '<p class="rb-none">'+(selection.scope==='all'&&worlds.Caves?'暂无两区共有的较早存档，可切换到单个分区查看。':'暂无较早的完整存档。')+'</p>')+
  '</div>'+(choices.length?foot('rb-preview','核对回档'): '<div class="modalfoot">'+btn('close','关闭')+'</div>'),true);
 updatePoint(true);
}
function updatePoint(scroll=false){
 const input=$('#rb-number');
 if(!input)return;
 const n=/^\d+$/.test(input.value)?Number(input.value):NaN;
 const point=choicesForScope().find(p=>p.number===n);
 selection.number=point?.number;
 selection.players=$('[name="rbPlayers"]').checked;
 for(const el of $$('[data-point]')){
  const selected=Number(el.dataset.point)===selection.number;
  el.setAttribute('aria-pressed',String(selected));
  if(selected&&scroll)el.parentElement.scrollTop=el.offsetTop;
 }
 $('[data-action="rb-preview"]').disabled=!point;
 $('#rb-advice').textContent=!point?'请填写列表中可用的存档号。':
  (selection.scope!=='all'||!selection.players?'部分回档可能导致物品重复或缺失。':'将按该编号或之前最近的有效角色记录恢复。');
}
async function previewRollback(){
 updatePoint();
 if(selection.number===undefined)return;
 const request={...selection,id:c.id,rev:historyData.rev};
 const view=await api('preview',request);
 confirmed=request;
 const detail=entries(view.rows).map(([sh,p])=>'<p><b>'+zh[sh]+'　#'+p.latest+' → #'+p.number+'</b>　'+period(p)+'　'+p.saved+'</p>').join('');
 const profiles=view.profiles.map((p,i)=>'玩家 '+(i+1)+' · '+zh[p.shard]+' #'+p.number).join('　');
 const untouched=keys(historyData.worlds).filter(sh=>!view.rows[sh]).map(sh=>zh[sh]+'世界保持不变。').join('');
 show('确认回档','<p>「'+esc(c.name)+'」 · '+ranges[request.scope]+'</p><div class="rb-summary">'+detail+'</div>'+
  '<p>'+untouched+(view.players?(profiles||'没有已保存的玩家角色。'):'保留所有玩家当前的角色、背包和位置。')+'</p>'+
  (view.align?'<p class="sub">为保持编号同步，将选中内容写入最新存档号。部分回档可能导致物品重复或缺失。</p>':'')+
  '<p class="sub">先备份再回档。较新的相关记录会移到备份目录，服务器不会自动启动。</p>'+
  '<div class="modalfoot">'+btn('rb-back','返回修改')+btn('rb-apply','确认回档','danger')+'</div>',true);
}
async function executeRollback(){
 if(!confirmed||confirmed.id!==c.id)return;
 const request=confirmed;
 confirmed=null;
 show('正在回档','<p>正在备份和校验存档，请勿启动服务器。</p>');
 try{
  const result=await api('rollback',{...request,confirm:true});
  show('回档完成','<p>已恢复「'+esc(c.name)+'」的 '+ranges[request.scope]+' #'+result.number+' 存档内容。服务器保持关闭。</p>'+
   '<p class="sub">回档前的备份</p><p class="paths">'+esc(result.file)+'</p>'+foot('backups','打开备份目录','完成'));
 }catch(e){
  show('回档结果','<p>'+esc(e.message)+'</p><div class="modalfoot">'+btn('close','关闭')+'</div>');
 }
 try{st=await api('status',{id:c.id});refreshHome()}catch{$('#lost').hidden=false}
}

async function doAction(act){
 if(publicMode&&(act==='team'||act.startsWith('team-')))return webShare();
 if(act==='team'||act.startsWith('team-'))return teamAction(act);
 if(publicMode&&act==='rollback')return webRollback();
 if(act==='rollback'){
  confirmed=null;
  historyData=await api('points',{id:c.id});
  selection={scope:'all',players:true};
  rollbackDialog();
 }
 if(act==='rb-preview')await previewRollback();
 if(act==='rb-back')rollbackDialog();
 if(act==='rb-apply')await executeRollback();
 if(act==='motion')toggleScenes();
 if(publicMode&&setupActions.includes(act))return setupAction(act);
 if(publicMode&&webActions.includes(act))return linkAction(act);
 if(publicMode&&['export','desktop','zip','settings'].includes(act))return webAction(act);
 if(act==='create')creation();
 if(act==='close')closeDialog();
 if(act==='switch')switcher();
 if(act==='world')go('rules');
 if(publicMode&&act==='library'&&c?.native)return inventoryAction();
 if(act==='library'){if(page==='mods')closeDialog();else go('mods')}
 if(act==='help')help();
 if(act==='logs'){show('运行日志',logBody(true),true);logDialog=true;fillLogs(true)}
 if(act==='copy'){await navigator.clipboard.writeText(st.worlds[logShard].logs.join('\n'));$('[data-action="copy"]').textContent='已复制'}
 if(act==='discard')go(page,true);
 if(act==='backup')show('备份存档','<p>将「'+esc(c.name)+'」的世界和配置保存为本机 ZIP 文件，保留当前存档。备份不包含联机令牌。</p>'+foot('snapshot','开始备份'));
 if(act==='snapshot'){
  const out=await api('backup',{id:c.id});
  show('存档已备份','<p class="paths">'+esc(out.file)+'</p>'+foot('backups','打开备份目录','完成'));
 }
 if(act==='start'){
  show('启动服务器',(st.sync?'<p>协同世界会先检查开服权并拉取新版本。请确认信任好友共享的世界和模组配置。</p>':'')+'<p>启动「'+esc(c.name)+'」的'+(c.caves?'地表和洞穴':'地表')+'，启用 '+enabled(c.mods).length+' 个模组。</p><p class="notice">'+(c.offline?'离线局域网模式':'在线联机模式')+' · '+(c.password?'房间已设密码':'房间没有密码')+'</p>'+(c.worlds.Master.created?'':'<p>首次启动将生成世界。生成后不能直接修改地图大小和资源分布。</p>')+foot('run','确认启动'));
 }
 if(act==='stop')show('保存并关闭服务器',(st.sync?'<p>关闭后将自动上传存档，请等到「可接手」再关电脑。</p>':'')+'<p>会通知「'+esc(c.name)+'」的所有分区保存进度并退出。当前在线 '+st.players+' 人。</p>'+foot('shutdown','保存关服','取消','danger'));
 if(act==='shutdown'||act==='run'){
  if(st.sync)warn('正在处理协同交接，请稍候…');
  apply(await api(act==='run'?'start':'stop',{id:c.id}));go('home',true);
  toast(act==='run'?'已提交开服，正在等待世界就绪。':'已发送保存关服命令，正在等待退出。');
 }
 if(act==='save'){
  const data=await api('save',setChanges());
  apply(data);go(page,true);toast(publicMode?'已保存到此浏览器。':'已写入本机配置，下次开服生效。');
 }
 if(act==='build'){
  const data=await api('create',formValues($('#create')));
  if(publicMode){apply(data);setupId=c.id;sessionStorage.setItem('camp-setup',c.id);go('rules',true);return}
  apply(data);go('home',true);toast(publicMode?'新方案已保存，可继续调整模组和世界规则。':'新服务器已创建。首次开服前可调整地图生成规则。');
 }
 if(act==='addmod')addDialog();
 if(act==='add')addMod();
 if(act==='packs')packDialog();
 if(act==='storepack')changePack('save');
 if(act==='none'&&!c.modsLocked){
  for(const id in modDraft)modDraft[id]=false;
  dirty=!equal(modDraft,c.mods);filterMods();saveState();
 }
 if(['folder','backups','server'].includes(act))await api('folder',{id:c.id,which:act==='folder'?'cluster':act});
 if(act==='exit'&&guard()){
  await api('exit');closeDialog();clearInterval(timer);clearInterval(roomTimer);dirty=false;
  document.body.innerHTML='<div class="waiting">本地面板已退出。可以关闭此页面。</div>';
 }
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('button');
 if(!el||el.disabled||pending)return;
 const d=el.dataset;if(publicMode)probeEpoch++;
 pending=true;
 try{
  if(publicMode&&!c&&d.go&&d.go!=='home')newPlan();
  else if(d.go)go(d.go);
  else if(d.action)await doAction(d.action);
  else if(d.scope){
   selection={scope:d.scope,players:d.scope==='all'};
   rollbackDialog();
  }
  else if(d.point){$('#rb-number').value=d.point;updatePoint()}
  else if(d.region){shard=d.region;go('rules')}
  else if(d.choose){apply(await api('model',{id:d.choose}));go('home',true)}
  else if(d.inspect)inspect(d.inspect);
  else if(d.loadpack!==undefined)changePack('load',Number(d.loadpack));
  else if(d.delpack!==undefined)changePack('del',Number(d.delpack));
  else if(d.log){
   logShard=d.log;$$('[data-log]').forEach(b=>b.classList.toggle('on',b.dataset.log===logShard));fillLogs(true);
   if(logDialog)$('[data-action="copy"]').textContent='复制日志';
  }
  else if(d.filter){modFilter=d.filter;filterMods()}
  else if(d.tab||d.shard){if(d.tab)tab=d.tab;if(d.shard)shard=d.shard;rulesPage();saveState()}
 }catch(err){warn(err.message)}
 finally{pending=false}
});
document.addEventListener('input',e=>{
 const el=e.target;
 if(el.id==='rb-number'||el.name==='rbPlayers')updatePoint(el.id==='rb-number');
 if(el.id==='search'){q=el.value;filterMods()}
 if(el.closest('#settings')){dirty=true;saveState()}
 if(el.closest('#create'))tokenState();
});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.dataset.mod){
  modDraft[el.dataset.mod]=el.checked;
  dirty=!equal(modDraft,c.mods);filterMods();saveState();
 }
 if(el.dataset.rule){
  worldDraft[shard][el.dataset.rule]=el.value;
  dirty=keys(worldDraft).some(s=>!equal(worldDraft[s],c.worlds[s].rules));saveState();
 }
});
document.addEventListener('submit',e=>e.preventDefault());
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='modid')$('[data-action="add"]').click()});
const timer=publicMode?null:setInterval(poll,3000);
const roomTimer=timer?setInterval(refreshRoom,20000):null;
if(publicMode)publicBoot().catch(e=>{main.innerHTML=wrap(empty(e.message))});
else api('model',{id:localStorage.getItem('camp-id')}).then(data=>{
 const route=location.hash.slice(1);
 apply(data);
 go(route||'home',true);
 if(st?.sync)refreshRoom();
 if(route==='share')doAction(c?'team':'team-join').catch(e=>warn(e.message));
 if(route==='rollback'&&c)$('[data-action="rollback"]').click();
}).catch(e=>{main.innerHTML=wrap(empty(e.message))});


