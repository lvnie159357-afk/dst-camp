// ZIP32 STORE, UTF-8 filenames. No external scripts or upload service.
const enc=new TextEncoder();
function crc32(bytes){
 let c=-1;
 for(const b of bytes){
  c^=b;
  for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)
 }
 return (~c)>>>0
}
function header(signature,...fields){
 const result=[];
 const write=(n,size)=>{for(let i=0;i<size;i++)result.push(n>>>(8*i)&255)};
 write(signature,4);
 for(const val of fields)Array.isArray(val)?write(val[0],4):write(val,2);
 return Uint8Array.from(result);
}
export function zip(files){
 const local=[],index=[];
 let offset=0,centralSize=0;
 const now=new Date(),time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
 const date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
 for(const [path,contents] of Object.entries(files)){
  const name=enc.encode(path),bytes=enc.encode(contents),n=bytes.length;
  const fields=[20,2048,0,time,date,[crc32(bytes)],[n],[n],name.length,0];
  const record=header(0x04034b50,...fields);
  const info=header(0x02014b50,20,...fields,0,0,0,[0],[offset]);
  local.push(record,name,bytes);index.push(info,name);
  centralSize+=info.length+name.length;
  offset+=record.length+name.length+n;
 }
 const n=index.length/2;
 return new Blob([...local,...index,header(0x06054b50,0,0,n,n,[centralSize],[offset],0)],{type:'application/zip'});
}
