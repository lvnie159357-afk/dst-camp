'use strict';
import {plan,download} from './planner.js';
import {art} from './art.js';
import {mountScenes, clearScenes, toggleScenes} from './scenes.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const main=$('#main'), modal=$('#modal'), key=$('meta[name="camp-key"]').content;
const publicMode = !key;
const project='https://github.com/lvnie159357-afk/dst-camp';
const archive=project+'/archive/refs/heads/main.zip';
if(publicMode){
 document.documentElement.classList.add('web');
 $('.brand small').textContent='开服配置工具';
 $('header [data-action=create]').innerHTML='<b>＋</b> 新建方案';
 document.title='永恒营地 · 饥荒联机版开服配置';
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
 $$('nav [data-go]').forEach(el=>{el.classList.toggle('active',el.dataset.go===page);el.disabled=!c});
 if(!c){main.innerHTML=wrap(empty('还没有专用服务器。新建一个世界，点燃第一堆篝火。','Campfire')+'<div class="center">'+btn('create','新建服务器','gold')+'</div>');return}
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
function planHome(){
 const preset=model.presets[c.worlds.Master.preset];
 const active=enabled(c.mods);
 main.innerHTML='<section class="hero frame">'+corners+'<div class="heroart" role="img" aria-label="旺达与时钟漩涡"></div><button type="button" data-action="motion" class="motion-switch"></button><div class="heroinfo">'+
 '<button class="eyebrow" data-action="switch">当前方案 '+ico('down')+'</button>'+
 '<div class="titlebar"><h1 title="'+esc(c.name)+'">'+esc(c.name)+'</h1><div class="badge"><i class="dot"></i>配置草稿</div></div>'+
 '<div class="statline"><span>'+ico('flag')+esc(preset)+'模式</span><i></i><span>'+ico('people')+c.limit+' 人上限</span><i></i><span>'+ico('link')+(c.offline?'离线局域网':'在线联机')+'</span></div>'+
 '<div class="controls">'+btn('export',ico('backup')+'导出配置','gold')+btn('desktop',ico('play')+'本机开服')+'</div></div></section>'+
 '<div class="overview">'+wrap(heading('Map_Scroll','世界分区',link('world','调整规则'))+'<div class="regions '+(c.caves?'':'single')+'">'+keys(c.worlds).map(region).join('')+'</div>')+
 wrap(heading('Backpack','已选模组','<span class="count">'+active.length+'</span>'+link('library','管理模组'))+'<div class="shelf">'+shelf()+'</div>')+
 '</div>'+wrap(heading('Feather_Pencil','开服指南',link('help','使用帮助'))+
 '<div class="quickstart"><div><h3>01　搭配模组</h3><p>从模组工坊选择组合，或粘贴 Steam 模组链接。方案仅保存在当前浏览器。</p></div>'+
 '<div><h3>02　导出配置</h3><p>调整世界规则和服务器设置后下载 ZIP。文件在浏览器内生成，联机令牌仅在自己的电脑上添加。</p></div>'+
 '<div><h3>03　本机启动</h3><p>将方案放入本机存档目录，使用 Windows 本机版启动 Klei 服务端、查看日志和保存关服。</p></div></div>');
 mountScenes();
}
function webForm(f){
 return '<div class="formgrid"><label>服务器名称<input name="name" maxlength="60" value="'+esc(f.name)+'" placeholder="给营地取个名字" required></label>'+
 '<label>人数上限<input name="limit" type="number" value="'+f.limit+'" min="1" max="64" required></label>'+
 '<label class="full">服务器描述<input name="desc" maxlength="240" value="'+esc(f.desc)+'" placeholder="可选"></label>'+
 toggle('pause','无人时暂停',f.pause)+toggle('pvp','玩家对战',f.pvp)+toggle('offline','离线局域网',f.offline)+'</div>';
}
function newPlan(){
 if(!guard())return;
 show('新建开服方案','<form id="create">'+webForm({name:'',desc:'',limit:6,pause:true,pvp:false,offline:true})+
 '<h3 class="divider">世界与模组</h3><div class="formgrid"><label>地表预设<select name="preset">'+options(model.presets,'SURVIVAL_TOGETHER')+'</select></label>'+
 '<label>模组组合<select name="copyMods"><option value="">从空白开始</option>'+options(Object.fromEntries(model.clusters.map(k=>[k.id,'沿用 '+k.name])),c.id)+'</select></label>'+
 toggle('caves','开启洞穴',true)+'</div><p class="sub">创建后可调整世界规则。取消离线局域网即为在线模式，需要在自己的电脑上添加 Klei 令牌。</p></form>'+foot('build','创建方案'),true);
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
 '<form id="settings">'+webForm(c)+'</form><p class="notice">房间密码在导出时设置。联机令牌只需在本机添加。</p>')+
 wrap(heading('Chest','方案详情')+'<div class="infolist"><p>地表预设<span>'+esc(model.presets[c.worlds.Master.preset])+'</span></p><p>洞穴<span>'+(c.caves?'已启用':'已关闭')+'</span></p><p>已选模组<span>'+enabled(c.mods).length+'</span></p><p>游戏端口<span>'+(c.caves?'11000 / 11001':'11000')+'</span></p></div><p class="sub">预设和洞穴在新建方案时选择。点击当前方案名称可切换方案。</p><div class="dirs row">'+link('create','新建方案')+link('switch','切换方案')+'</div>')+'</div>'+savebar();
}
function webHelp(){
 show('使用帮助','<p>这是公开版开服配置工具。方案保存在当前浏览器，清除站点数据后会丢失。导出文件保存在你自己的下载目录。</p><p>多人使用此网址时，各自的配置互相独立。网页不连接站点作者的电脑，也不接收你的 Klei 令牌。</p><p>旺达与分区预览从 Klei 论坛和 Steam 加载。流量有限时，可关闭首页动效。</p><a class="link" href="'+project+'" target="_blank" rel="noreferrer">GitHub 项目与使用说明 ↗</a>'+foot('desktop','本机开服','返回'));
}
function webAction(action){
 if(action==='settings')return go('settings');
 if(action==='export'){
  show('导出服务器配置','<p>'+esc(c.name)+' · '+(c.caves?'地表和洞穴':'仅地表')+' · '+enabled(c.mods).length+' 个模组</p>'+
  '<label>房间密码（可选）<input id="exportPass" type="password" autocomplete="new-password" maxlength="64" placeholder="留空即不设密码"></label>'+
  '<p class="sub">密码仅写入本次下载的 cluster.ini，不在浏览器中保存。请保管好下载文件。</p>'+
  (c.offline?'':'<p class="notice">在线模式请在解压后自行添加 cluster_token.txt。切勿将令牌提交到 GitHub。</p>')+foot('zip','下载 ZIP'));
 }
 if(action==='zip'){
  download(c,value('exportPass'));closeDialog();toast('已生成配置包。点击「本机开服」查看使用步骤。');
 }
 if(action==='desktop'){
  show('在自己的电脑开服','<p>公开网页负责搭配和导出。启动、保存关服、日志和备份由 Windows 本机版完成。</p>'+
  '<ol class="howto"><li>在 Steam 工具中安装 Don’t Starve Together Dedicated Server。安装 Python 3.12 或更高版本，并运行 <code>python -m pip install psutil</code>。</li>'+
  '<li>解压导出的配置包，将 <code>'+esc(c.id)+'</code> 整个文件夹放入「文档 → Klei → DoNotStarveTogether」。如有同名存档，请先备份，避免直接覆盖。'+(c.offline?'':'在线联机需在该存档目录添加自己的 cluster_token.txt。')+'</li>'+
  '<li>下载并解压本机版，双击 <code>start.cmd</code>。在本机面板切换到这个存档后点击「启动服务器」。</li></ol>'+
  '<div class="modalfoot">'+btn('export','导出配置')+'<a class="btn gold" href="'+archive+'" rel="noreferrer">下载本机版</a></div>',true);
 }
}


function controls(){
 const state=statusName(),other=st.busy&&!st.active;
 const busy=state==='stopping';
 const ctl=st.active?btn('stop',ico('stop')+(busy?'正在关服':'保存关服'),'danger'):btn('start',ico('play')+'启动服务器','gold');
 return ctl.replace('<button','<button '+disabled(busy||other||!model.installed))+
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
function home(){
 const state=statusName();
 main.innerHTML='<section class="hero frame">'+corners+'<div class="heroart" role="img" aria-label="旺达与时钟漩涡"></div><button type="button" data-action="motion" class="motion-switch"></button><div class="heroinfo">'+
 '<button class="eyebrow" data-action="switch">当前服务器 '+ico('down')+'</button>'+
 '<div class="titlebar"><h1 title="'+esc(c.name)+'">'+esc(c.name)+'</h1><div class="badge '+state+'" id="badge"><i class="dot"></i>'+labels[state]+'</div></div>'+
 '<div class="statline">'+stats()+'</div><div class="controls">'+controls()+'</div><div class="hero-note" '+(!note()?'hidden':'')+'>'+esc(note())+'</div></div></section>'+
 '<div class="overview">'+wrap(heading('Map_Scroll','世界分区',link('world','调整规则'))+'<div class="regions '+(c.caves?'':'single')+'">'+keys(c.worlds).map(region).join('')+'</div>')+
 wrap(heading('Backpack','已启用模组','<span class="count">'+enabled(c.mods).length+'</span>'+link('library','管理模组'))+'<div class="shelf">'+shelf()+'</div>')+
 '</div>'+wrap(logBody(),'logpanel');
 mountScenes();
 fillLogs(true);
}
function refreshHome(){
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
 return '<div class="savebar"><span id="changes"></span><div class="row">'+btn('discard','撤销修改')+btn('save',ico('tick')+'保存设置','gold')+'</div></div>';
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
 main.innerHTML=top('Hammer','模组工坊','地表和洞穴共用同一套模组')+
 wrap('<div class="tools"><label class="search">'+ico('search')+'<input id="search" placeholder="搜索模组名称或 ID" aria-label="搜索模组" value="'+esc(q)+'"></label>'+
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
 show(publicMode?'切换方案':'选择服务器','<div class="picklist">'+model.clusters.map(k=>'<button data-choose="'+esc(k.id)+'">'+img('Tent')+'<span>'+esc(k.name)+'<small>'+esc(k.id)+'</small></span>'+(k.id===c.id?ico('tick'):ico('right'))+'</button>').join('')+'</div>'+foot('create',publicMode?'＋ 新建方案':'＋ 新建服务器','关闭'));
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
async function doAction(act){
 if(act==='motion')toggleScenes();
 if(publicMode&&['export','desktop','zip','settings'].includes(act))return webAction(act);
 if(act==='create')creation();
 if(act==='close')closeDialog();
 if(act==='switch')switcher();
 if(act==='world')go('rules');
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
  show('启动服务器','<p>启动「'+esc(c.name)+'」的'+(c.caves?'地表和洞穴':'地表')+'，启用 '+enabled(c.mods).length+' 个模组。</p><p class="notice">'+(c.offline?'离线局域网模式':'在线联机模式')+' · '+(c.password?'房间已设密码':'房间没有密码')+'</p>'+(c.worlds.Master.created?'':'<p>首次启动将生成世界。生成后不能直接修改地图大小和资源分布。</p>')+foot('run','确认启动'));
 }
 if(act==='stop')show('保存并关闭服务器','<p>会通知「'+esc(c.name)+'」的所有分区保存进度并退出。当前在线 '+st.players+' 人。</p>'+foot('shutdown','保存关服','取消','danger'));
 if(act==='shutdown'||act==='run'){
  apply(await api(act==='run'?'start':'stop',{id:c.id}));go('home',true);
  toast(act==='run'?'已提交开服，正在等待世界就绪。':'已发送保存关服命令，正在等待退出。');
 }
 if(act==='save'){
  const data=await api('save',setChanges());
  apply(data);go(page,true);toast(publicMode?'已保存到此浏览器。':'已写入本机配置，下次开服生效。');
 }
 if(act==='build'){
  const data=await api('create',formValues($('#create')));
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
  await api('exit');closeDialog();clearInterval(timer);dirty=false;
  document.body.innerHTML='<div class="waiting">本地面板已退出。可以关闭此页面。</div>';
 }
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('button');
 if(!el||el.disabled||pending)return;
 const d=el.dataset;
 pending=true;
 try{
  if(d.go)go(d.go);
  else if(d.action)await doAction(d.action);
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
api('model',{id:localStorage.getItem('camp-id')}).then(data=>{apply(data);go(location.hash.slice(1)||'home',true)}).catch(e=>{main.innerHTML=wrap(empty(e.message))});


