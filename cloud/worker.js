// One SQLite Durable Object per world. Data is already encrypted by the panel.
// No lock expiry: going offline must not grant a second host permission to play.
const MAX = 32 * 1024 * 1024, BLOCK = 512 * 1024;
const secret = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const json = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const fail = (error,status=409) => json({error},status);
export default {
 async fetch(req,env){
  const url=new URL(req.url);
  if(url.pathname==='/' && req.method==='GET')return json({service:'DST Camp',version:1});
  const match=url.pathname.match(/^\/camp\/([0-9a-f]{32})\/([a-z]+)$/);
  if(!match || req.method!=='POST')return fail('route',404);
  const action=match[2];
  if(action==='init' && (!secret(env.CAMP_ADMIN)||req.headers.get('X-Camp-Admin')!==env.CAMP_ADMIN))
   return fail('admin',403);
  if(!secret(req.headers.get('X-Camp-Auth')))return fail('auth',403);
  const size=Number(req.headers.get('Content-Length'));
  if(size<1 || size>(action==='publish'?MAX:2048))return fail('size',413);
  const stub=env.ROOMS.get(env.ROOMS.idFromName(match[1]));
  return stub.fetch(req);
 }
};
export class CampRoom {
 constructor(ctx){
  this.db=ctx.storage;
  this.sql=ctx.storage.sql;
  this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k INTEGER PRIMARY KEY, body TEXT)');
  this.sql.exec('CREATE TABLE IF NOT EXISTS parts (n INTEGER PRIMARY KEY, body BLOB)');
 }
 read(){return JSON.parse(this.sql.exec('SELECT body FROM meta WHERE k=1').toArray()[0]?.body||'null')}
 async fetch(req){
  const op=new URL(req.url).pathname.split('/').pop();
  const key=req.headers.get('X-Camp-Auth');
  if(op==='publish'){
   const s=this.read();
   if(!s||![s.owner,s.guest].includes(key))return fail('auth',403);
  }
  let data,buf;
  try {
   if(op==='publish'){
    buf=await req.arrayBuffer();
    if(buf.byteLength>MAX||buf.byteLength<29)return fail('size',413);
    data=JSON.parse(req.headers.get('X-Camp-Meta'));
   }else data=await req.json();
  }catch{return fail('format',400)}
  if(!data||typeof data!=='object')return fail('format',400);
  // All checks after awaiting the body, and all writes, are one synchronous transaction.
  return this.db.transactionSync(()=>{
   let s=this.read();
   const now=Date.now();
   if(!s && op==='init')s={owner:key,rev:0,lock:null};
   if(!s)return fail('missing',404);
   if(op==='join' && key!==s.guest){
    if(!secret(data.ticket)||data.ticket!==s.ticket||s.until<now||s.guest)return fail('invite',403);
    s.guest=key;
    delete s.ticket;
   }
   const role=key===s.owner?'owner':key===s.guest?'guest':'';
   if(!role)return fail('auth',403);
   const mine=()=>s.lock?.role===role && s.lock.id===data.id;
   const view=()=>json({rev:s.rev,host:s.lock?.role||'',mine:!!mine(),hasGuest:!!s.guest,
    age:s.lock?Math.floor((now-s.lock.time)/1000):0,day:s.lock?.day||s.day||0,
    online:s.lock?.online||0,updated:s.updated||0,done:!!data.id && data.id===s.last});
   if(op==='status')return view();
   if(op==='download'){
    if(!s.rev||s.rev!==data.rev)return fail('stale');
    const bytes=new Uint8Array(s.size);
    for(const row of this.sql.exec('SELECT n,body FROM parts ORDER BY n'))
     bytes.set(new Uint8Array(row.body),row.n*BLOCK);
    return new Response(bytes,{headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store'}});
   }
   if(['invite','revoke','reset','init'].includes(op)&&role!=='owner')return fail('auth',403);
   switch(op){
    case 'init':case 'join':break;
    case 'invite':
     if(s.guest||!s.rev||!secret(data.ticket))return fail('member');
     s.ticket=data.ticket;s.until=now+86400000;break;
    case 'revoke':
     if(s.lock?.role==='guest')return fail('busy');
     delete s.ticket;delete s.guest;break;
    case 'reset':
     if(!s.lock||now-s.lock.time<180000||s.rev!==data.rev)return fail('busy');
     s.lock=null;s.revoked=true;break;
    case 'lock':
     if(s.lock&&!mine())return fail('busy');
     if(!secret(data.id)||s.rev!==data.rev||s.last===data.id)return fail('stale');
     s.lock={role,id:data.id,time:now};break;
    case 'pulse':
     if(!mine())return fail('lost');
     s.lock.time=now;s.lock.day=Number(data.day)||0;s.lock.online=Number(data.online)||0;break;
    case 'release':
     if(!mine())return fail('lost');
     s.lock=null;break;
    case 'publish':
     if(s.last===data.id&&data.id)return view();
     if(!mine()||s.rev!==data.rev)return fail('lost');
     this.sql.exec('DELETE FROM parts');
     for(let i=0;i<buf.byteLength;i+=BLOCK)
      this.sql.exec('INSERT INTO parts(n,body) VALUES (?,?)',i/BLOCK,buf.slice(i,i+BLOCK));
     s.size=buf.byteLength;s.rev++;s.updated=now;s.last=data.id;s.day=Number(data.day)||0;s.lock=null;
     break;
    default:return fail('route',404);
   }
   this.sql.exec('INSERT OR REPLACE INTO meta(k,body) VALUES(1,?)',JSON.stringify(s));
   return view();
  });
 }
}
