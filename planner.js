import {catalog} from './catalog.js';
import {zip} from './zip.js';
import {inventory,linkState,active as isRunning} from './link.js?v=3';

const storeKey='dst-camp-v1:'+location.pathname;
const enabled=mods=>Object.keys(mods).filter(id=>mods[id]);
const idPattern=/^[1-9]\d{4,11}$/;
const presets=catalog.presets;
const own=(object,key)=>Object.hasOwn(object,key);
function validate(ok,msg){if(!ok)throw new Error(msg)}
function field(str,max){
 validate(typeof str==='string'&&str.length<=max&&!/[\x00-\x1f\x7f\r\n\u2028\u2029]/.test(str),'文字过长或包含换行符。');
 return str.trim()
}
function uuid(){
 const bytes=crypto.getRandomValues(new Uint8Array(12));
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
function draft(f,mods={}){
 const id='Camp_'+uuid().slice(0,12);
 const worlds={};
 validate(own(presets,f.preset),'请选择地表预设。');
 for(const s of f.caves?['Master','Caves']:['Master']){
  const preset=s==='Master'?f.preset:'DST_CAVE';
  const rules={};
  for(const r of catalog.rules)if(r.scope.includes(s[0]))rules[r.key]=catalog.defaults[preset]?.[r.key]??r.default;
  worlds[s]={preset,rules,port:s==='Master'?11000:11001,created:false};
 }
 return {id,name:f.name,desc:f.desc,limit:f.limit,mode:catalog.modes[f.preset],pvp:!!f.pvp,pause:!!f.pause,
   offline:!!f.offline,caves:!!f.caves,worlds,mods:{...mods},password:false,token:false,warnings:[],rev:0};
}
function verify(d){
 validate(/^Camp_[a-f0-9]{12}$/.test(d.id),'配置标识不正确。');
 d.name=field(d.name,60);d.desc=field(d.desc,240);
 validate(d.name&&Number.isInteger(d.limit)&&d.limit>=1&&d.limit<=64,'请检查名称和人数。');
 validate(['pvp','pause','offline','caves'].every(k=>typeof d[k]==='boolean'),'房间选项无效。');
 validate(Object.keys(d.mods).length<=200&&Object.entries(d.mods).every(([id,v])=>idPattern.test(id)&&typeof v==='boolean'),'请检查模组 ID，最多支持 200 个。');
 const M=d.worlds.Master;
 validate(own(presets,M.preset)&&d.mode===catalog.modes[M.preset],'预设无效。');
 const names=d.caves?['Master','Caves']:['Master'];
 validate(Object.keys(d.worlds).length===names.length,'请检查世界分区。');
 for(const n of names){
  const w=d.worlds[n];
  validate(w&&w.port===(n==='Master'?11000:11001)&&(n==='Master'||w.preset==='DST_CAVE'),'分区设置无效。');
  const rules=catalog.rules.filter(r=>r.scope.includes(n[0]));
  validate(Object.keys(w.rules).length===rules.length&&rules.every(r=>typeof w.rules[r.key]==='string'&&own(catalog.choices[r.kind],w.rules[r.key])),'世界规则无效，请重新选择。');
 }
 validate(['autumn','winter','spring','summer'].some(k=>M.rules[k]!=='noseason'),'至少保留一个季节。');
}
function read(){
 const saved=localStorage.getItem(storeKey);
 return saved?JSON.parse(saved):[];
}
function detected(x){
 const worlds={};
 for(const sh of x.caves?['Master','Caves']:['Master']){
  worlds[sh]={port:x.ports[sh],created:true,locked:true,rules:{},preset:sh==='Master'?'LOCAL':'DST_CAVE'};
 }
 return {...x,worlds,native:true,modsLocked:true,mods:Object.fromEntries(x.mods.map(k=>[k,true])),warnings:[]};
}
function oldExample(x){
 return x.rev===0&&x.name==='永恒营地'&&x.offline&&x.mode==='endless'&&x.limit===6&&x.caves&&
 enabled(x.mods).sort().join(',')==='1207269058,1618216788,1803285852,2078243581,2189004162,2287303119,2753774601,3050607025,378160973,661253977';
}
export function plan(action,data){
 const list=read();
 const saved=inventory().servers;
 const onDisk=x=>saved.some(s=>s.id===x.id);
 const found=saved.filter(s=>!list.some(x=>x.id===s.id)).map(detected);
 const live=linkState();
 const all=[...found,...list].sort((a,b)=>Number(onDisk(b))-Number(onDisk(a)));
 let active=list.find(x=>x.id===data.id);
 if(action==='create'){
  const from=all.find(x=>x.id===data.copyMods);
  active=draft(data,from?.mods);
  list.push(active);
  all.push(active);
 }else if(action==='save'){
  validate(active&&active.rev===data.rev,'方案已变更，请刷新后再修改。');
  if(data.settings){
   for(const k of ['name','desc','limit','pause','pvp','offline'])active[k]=data.settings[k];
  }
  if(data.mods)active.mods=data.mods;
  for(const [s,patch] of Object.entries(data.rules??{}))Object.assign(active.worlds[s].rules,patch);
  active.rev++;
 }else{
  validate(action==='model','请使用本机版执行这个操作。');
  active=all.find(x=>x.id===data.id);
  if(data.initial){
   if(isRunning(live))active=all.find(x=>x.id===live.id);
   else if(saved.length&&!onDisk(active||{}))active=all.find(onDisk);
   else if(active&&oldExample(active)&&!onDisk(active))active=null;
  }
  active??=all.find(x=>!oldExample(x)||onDisk(x));
 }
 if(active&&!active.native)verify(active);
 if(action!=='model')localStorage.setItem(storeKey,JSON.stringify(list));
 const mods={...catalog.mods};
 for(const id in active?.mods)mods[id]??={name:'工坊模组 '+id,title:'',image:'Gears.png'};
 return {current:active,clusters:all,mods,rules:catalog.rules,choices:catalog.choices,presets,status:{worlds:Object.fromEntries(Object.keys(active?.worlds||{}).map(s=>[s,{state:'draft',loaded:[]}]))}};
}

function overrides(w){
 return Object.fromEntries(Object.entries(w.rules).filter(([k,v])=>{
  const r=catalog.rules.find(r=>r.key===k);
  return v!==(catalog.defaults[w.preset]?.[k]??r.default);
 }));
}
export function startPlan(d,askPassword){
 verify(d);
 const {name,desc,limit,pause,pvp,offline,caves}=d;
 const rules=Object.fromEntries(Object.entries(d.worlds).map(([sh,w])=>[sh,overrides(w)]));
 return {name,desc,limit,pause,pvp,offline,caves,askPassword,preset:d.worlds.Master.preset,mods:enabled(d.mods),rules};
}

export function download(d,password){
 verify(d);
 const pw=field(password,64);
 const ids=enabled(d.mods);
 const dir=d.id+'/';
 const files={};
 const key=uuid();
 files[dir+'cluster.ini']=[
  '[GAMEPLAY]','game_mode = '+d.mode,'max_players = '+d.limit,'pvp = '+d.pvp,'pause_when_empty = '+d.pause,
  '','[NETWORK]','cluster_name = '+d.name,'cluster_description = '+d.desc,'cluster_password = '+pw,
  'offline_cluster = '+d.offline,'lan_only_cluster = '+d.offline,
  '','[MISC]','console_enabled = true','','[SHARD]','shard_enabled = '+d.caves,
  'bind_ip = 127.0.0.1','master_ip = 127.0.0.1','master_port = 10889','cluster_key = '+key,''].join('\n');
 const modLua='return {\n'+ids.map(i=>'    ["workshop-'+i+'"] = { enabled = true },\n').join('')+'}\n';
 for(const [s,w] of Object.entries(d.worlds)){
  const idx=s==='Master'?0:1;
  const base=dir+s+'/';
  files[base+'server.ini']=['[NETWORK]','server_port = '+w.port,'','[SHARD]',idx?'is_master = false\nname = Caves\nid = 2':'is_master = true',
   '','[STEAM]','master_server_port = '+(27018+idx),'authentication_port = '+(8768+idx),'','[ACCOUNT]','encode_user_path = true',''].join('\n');
  const custom=Object.entries(overrides(w)).map(([k,v])=>'        '+k+' = "'+v+'",').join('\n');
  files[base+'worldgenoverride.lua']='return {\n    override_enabled = true,\n    worldgen_preset = "'+w.preset+'",\n    settings_preset = "'+w.preset+'",\n    overrides = {\n'+custom+'\n    },\n}\n';
  files[base+'modoverrides.lua']=modLua;
 }
 files['mods/dedicated_server_mods_setup.lua']=ids.map(i=>'ServerModSetup("'+i+'")\n').join('')||'-- No mods enabled\n';
 files['使用说明.txt']='永恒营地 · 专用服务器配置\n\n1. 请先停服并备份。将 '+d.id+' 文件夹放入「文档\\Klei\\DoNotStarveTogether」目录。如已有同名目录，请勿覆盖。\n'+
   (d.offline?'2. 本方案使用离线局域网模式。\n':'2. 在线模式需要你自己的 Klei 服务端令牌，请在 '+d.id+' 目录下新建 cluster_token.txt 并写入令牌。\n')+
   '3. 本机面板会在开服时处理模组。手动开服可将 mods 文件夹内的 Lua 下载条目合并至官方服务端的同名文件，保留原有条目。\n'+
   '4. 打开本机版选择这个存档，或手动启动官方服务端并传入 -console -cluster '+d.id+' -shard Master'+(d.caves?'。洞穴分区另开一个进程，将 Master 替换为 Caves':'')+'。\n5. 配置包包含房间密码和分区密钥，请勿公开上传。';
 const link=document.createElement('a');
 const url=URL.createObjectURL(zip(files));
 link.href=url;link.download=d.id+'.zip';
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),20000);
}

