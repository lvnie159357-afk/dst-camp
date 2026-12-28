"""Offline integration test. Start wrangler dev locally with test-only CAMP_ADMIN = 64 'a'."""
import sys,os,shutil,tempfile,secrets,io,zipfile,json,time,threading,concurrent.futures
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(sys.argv[1] if len(sys.argv)>1 else 'desktop').resolve()))
def blocked(fn):
 try:fn()
 except ValueError:return
 raise AssertionError('expected operation to fail')
with tempfile.TemporaryDirectory() as sandbox:
 os.environ['CAMP_ROOT']=str(Path(sandbox)/'worlds')
 import panel as p, handoff as h
 assert p.SANDBOX and p.ROOT.is_relative_to(Path(sandbox))
 c=p.ROOT/'one'
 c.mkdir()
 def write(path,s):
  path.parent.mkdir(exist_ok=True,parents=True)
  path.write_text(s,encoding='utf8')
 write(c/'cluster.ini','[NETWORK]\ncluster_name = TestRoom\ncluster_password = testpass\n[SHARD]\nshard_enabled = true\n[MISC]\nconsole_enabled = true\n')
 write(c/'cluster_token.txt','OWNER_FAKE')
 for sh in h.SHARDS:
  write(c/sh/'server.ini','[SHARD]\nid = 2\n[NETWORK]\nserver_port = 11000')
  write(c/sh/'modoverrides.lua','return {}\n')
  write(c/sh/'worldgenoverride.lua','return {}\n')
  s=c/sh/'save/session/123456789ABCDEF0'
  write(c/sh/'save/shardindex','return {session_id="123456789ABCDEF0"}')
  write(s/'0000000001.meta','return {clock={cycles=8},seasons={season="summer"}}')
  (s/'0000000001').write_bytes(b'local savedata = '+os.urandom(700000))
  write(s/'user'/'0000000001','test character')
  write(c/sh/'server_log.txt','private log')
 url='http://127.0.0.1:18787'
 def room(c,act,**kw):return p.api('/api/room',dict(id=c.name,action=act,**kw))
 blocked(lambda:room(c,'create',url=url,admin='b'*64))
 code=room(c,'create',url=url,admin='a'*64)['code']
 assert 'OWNER_FAKE' not in code
 a=h.bound(c)
 buf=h.download(a,1)
 with zipfile.ZipFile(io.BytesIO(buf)) as z:
  assert all('log.txt' not in n and 'token' not in n for n in z.namelist())
  assert 'Caves/save/session/123456789ABCDEF0/user/0000000001' in z.namelist()
 assert b'testpass' not in h.call(a,'download',{'rev':1})
 old=code
 code=room(c,'invite')['code']
 blocked(lambda:h.join(old,'wrong'))
 d=h.join(code,'GUEST_FAKE')
 b=h.bound(d)
 assert h.pack(c)[1]==h.pack(d)[1]
 blocked(lambda:h.call(dict(b,auth=h.key()),'join',{'ticket':h.decode(code)[2]}))
 blocked(lambda:h.call(b,'revoke'))
 print('PASS encrypted multi-chunk upload, private tokens, one guest, one-use invitation')
 barrier=threading.Barrier(2)
 def race(folder):
  binding=h.bound(folder)
  barrier.wait()
  try:h.acquire(folder,binding)
  except ValueError:return None
  return folder
 with concurrent.futures.ThreadPoolExecutor(2) as ex:
  win=[i for i in ex.map(race,[c,d]) if i]
 assert len(win)==1
 winner=win[0]
 other=d if winner==c else c
 wb=h.bound(winner)
 h.call(wb,'pulse',{'day':10,'online':2})
 assert h.call(h.bound(other),'status')['online']==2
 blocked(lambda:room(c,'reset',rev=1))
 h.release(winner,wb)
 print('PASS simultaneous claims, live stats and reset protection')
 h.acquire(c,a)
 write(c/'Master/save/session/123456789ABCDEF0/user/0000000001','changed player')
 write(c/'Caves/modoverrides.lua','return { }\n')
 orig=h.call
 def no_upload(binding,op,*args,**kw):
  if op=='publish':raise ValueError('network offline')
  return orig(binding,op,*args,**kw)
 with patch.object(h,'call',no_upload):blocked(lambda:h.publish(c,a))
 blocked(lambda:h.acquire(d,b))
 assert orig(b,'status')['rev']==1
 def lost_reply(binding,op,*args,**kw):
  result=orig(binding,op,*args,**kw)
  if op=='publish':raise ValueError('lost reply')
  return result
 with patch.object(h,'call',lost_reply):blocked(lambda:room(c,'push'))
 room(c,'push')
 assert h.bound(c)['rev']==2
 blocked(lambda:room(d,'push'))
 write(d/'Caves/modoverrides.lua','return {  }')
 blocked(lambda:h.acquire(d,b))
 assert (d/'Caves/modoverrides.lua').read_text()=='return {  }'
 room(d,'pull')
 assert h.pack(d)[1]==h.pack(c)[1]
 print('PASS failed upload, lost response, retry, conflict, backup and pull')
 h.acquire(d,h.bound(d))
 write(d/'Caves/save/session/123456789ABCDEF0/user/0000000001','return trip')
 room(d,'push')
 class Process:
  def __init__(self,log):
   self.pid=987654321;self.returncode=None;self.stdin=self;self.log=log
  def poll(self):return self.returncode
  def write(self,s):
   assert s==b'c_shutdown()\r\n'
   write(self.log,'Shutting down')
   self.returncode=0
  def flush(self):pass
 def start(folder):
  for sh in h.SHARDS:
   p.stopping.discard((folder.name,sh))
   p.jobs[folder.name,sh]=Process(folder/sh/'server_log.txt')
   write(folder/sh/'server_log.txt','Sim paused')
 with patch.object(p,'start',start):
  p.api('/api/start',{'id':c.name})
  assert h.pack(c)[1]==h.pack(d)[1]
  assert (c/'cluster_token.txt').read_text()=='OWNER_FAKE' and (d/'cluster_token.txt').read_text()=='GUEST_FAKE'
  write(c/'Master/modoverrides.lua','return {    }')
  p.api('/api/stop',{'id':c.name})
  for i in range(150):
   if h.bound(c)['rev']==4:break
   time.sleep(.1)
  assert h.bound(c)['rev']==4 and not h.call(h.bound(d),'status')['host']
 room(d,'pull')
 assert h.pack(d)[1]==h.pack(c)[1]
 print('PASS automatic download, simulated server start and save/stop, background publish and handback')
 with patch.object(p,'start',start):
  p.api('/api/start',{'id':c.name})
  p.jobs[c.name,'Caves'].returncode=1
  with p.LOCK:
   p.api('/api/stop',{'id':c.name})
   blocked(lambda:p.api('/api/exit',{}))
  for _ in range(150):
   if not p.watching:break
   time.sleep(.1)
  assert not p.watching and h.describe(c)['error']
  remote=h.call(h.bound(d),'status')
  assert remote['host']=='owner' and remote['rev']==4
  blocked(lambda:h.acquire(d,h.bound(d)))
  room(c,'push')
  assert h.bound(c)['rev']==5
 print('PASS crashed caves never autopublish, exit protected, explicit recovery')
 tmp=io.BytesIO()
 with zipfile.ZipFile(tmp,'w') as z:z.writestr('../escaped','test')
 blocked(lambda:h.unpack(tmp.getvalue(),d))
 blocked(lambda:h.download(dict(h.bound(d),key=h.key()),5))
 room(c,'revoke')
 blocked(lambda:h.call(h.bound(d),'status'))
 assert not (p.ROOT/'escaped').exists()
 print('PASS invalid archive, wrong decryption key, revoke')
