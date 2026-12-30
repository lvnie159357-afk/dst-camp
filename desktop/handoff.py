"""Two trusted players, one encrypted world. Cloud state is separate from Klei saves."""
from pathlib import Path
import base64, hashlib, io, json, os, re, secrets, shutil, tempfile, time
import urllib.error, urllib.request, zipfile
import campdata as data
from rules import check

MAX = 32*1024*1024
BASE = data.SAFE.parent/'CampConnections'
SHARDS = ('Master','Caves')
CONFIG = {'server.ini','worldgenoverride.lua','leveldataoverride.lua','modoverrides.lua'}
ROOTFILES = {'cluster.ini','adminlist.txt','blocklist.txt','whitelist.txt'}
ERRORS = dict(admin='部署密钥不匹配，请核对 CAMP_ADMIN。',auth='协同权限已失效，请联系房主。',
              invite='邀请码已失效或已使用。',busy='另一台电脑仍持有开服权，请先完成交接。',
              stale='云端版本已变化，请先同步。',lost='开服权已失效，已阻止覆盖云端。请先备份。',
              member='请先完成首次上传，或先移除原好友。',missing='未找到这个协同世界。',
              size='加密后的存档不能超过 32 MiB。')
# Only user-facing, non-secret status is returned to browsers.
cache = {}
def key():
    return secrets.token_hex(32)

def endpoint(url):
    check(isinstance(url,str),'请填写云端地址。')
    url=url.strip().lower().rstrip('/')
    check(re.fullmatch(r'https://[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev',url)
          or (data.SANDBOX and re.fullmatch(r'http://127\.0\.0\.1:\d{4,5}',url)),
          '请填写 https://服务名.账户名.workers.dev 地址。')
    return url

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None

def call(b,op,body=None,blob=None,admin=None):
    payload=json.dumps(dict(body or {},id=b.get('lock','')),separators=(',',':')).encode()
    headers={'Content-Type':'application/json','X-Camp-Auth':b['auth'],
             'User-Agent':'DST-Camp/1.0 (Windows; dedicated server panel)'}
    if admin:headers['X-Camp-Admin']=admin
    if blob is not None:
        headers.update({'Content-Type':'application/octet-stream','X-Camp-Meta':payload.decode()})
    url=endpoint(b['url'])+'/camp/'+b['room']+'/'+op
    request=urllib.request.Request(url,data=blob if blob is not None else payload,headers=headers)
    try:
        with urllib.request.build_opener(NoRedirect()).open(request,timeout=70 if op in ('download','publish') else 9) as response:
            if op=='download':
                result=response.read(MAX+1)
                check(len(result)<=MAX,ERRORS['size'])
                return result
            info=json.loads(response.read(8192))
            check(type(info.get('rev')) is int and info.get('host') in ('','owner','guest'),'交接服务响应异常。')
            return info
    except urllib.error.HTTPError as e:
        try:code=json.loads(e.read(1024)).get('error')
        except Exception:code=None
        raise ValueError(ERRORS.get(code,'交接服务返回错误，请检查地址、网络及额度。')) from None
    except (OSError,AttributeError,json.JSONDecodeError) as e:
        raise ValueError('连接交接服务失败，请检查网络并重试。') from e

def private(c):
    return BASE/(hashlib.sha256(str(c.resolve()).casefold().encode()).hexdigest()+'.json')

def bound(c):
    p=private(c)
    return json.loads(data.read(p)) if p.is_file() else None

def store(c,b):
    if not (c/'.camp-shared').exists():
        data.write(c/'.camp-shared','Use the DST Camp panel for this shared save.')
    data.write(private(c),json.dumps(b))
    cache.pop(c.name,None)

def allowed(name):
    if not re.fullmatch(r'[\w./-]{1,420}',name):return False
    parts=name.split('/')
    for s in parts:
        if not s or s.startswith('.') or s.endswith('.') or re.fullmatch(r'(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?',s):
            return False
    if len(parts)==1:return name in ROOTFILES
    if parts[0] not in SHARDS:return False
    if len(parts)==2:return parts[1] in CONFIG
    if parts[1]!='save':return False
    if len(parts)==3:return parts[2] in ('shardindex','shardindex_time')
    if parts[2]=='session':
        return len(parts) in (5,6) and bool(re.fullmatch(r'\d{10}(\.meta)?|savelocation',parts[-1]))
    return parts[2] in ('mod_config_data','world_presets') and len(parts)==4

def files(c):
    check(c.resolve()==c,'不支持链接存档。')
    for p in sorted(c.rglob('*')):
        check(not p.is_symlink() and not p.is_junction() and p.resolve()==p,'存档含链接，无法安全同步。')
        name=p.relative_to(c).as_posix()
        if p.is_file() and allowed(name):yield name,p

def pack(c):
    out=io.BytesIO()
    h=hashlib.sha256()
    rawsize=0
    with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=3) as z:
        for name,p in files(c):
            rawsize+=p.stat().st_size
            check(rawsize<=256*1024**2,'解压后超过 256 MiB，请检查存档。')
            raw=p.read_bytes()
            h.update(name.encode()+b'\0'+hashlib.sha256(raw).digest())
            entry=zipfile.ZipInfo.from_file(p,name,strict_timestamps=False)
            z.writestr(entry,raw,compress_type=zipfile.ZIP_DEFLATED,compresslevel=3)
    check(out.tell()+28<=MAX,ERRORS['size'])
    return out.getvalue(),h.hexdigest()

def validate(c):
    check((c/'cluster.ini').is_file() and (c/'Master/server.ini').is_file(),'世界配置不完整。')
    check(data.config(c/'cluster.ini').getboolean('SHARD','shard_enabled',fallback=False)==(c/'Caves/server.ini').is_file(),
          '洞穴开关和文件不匹配，请先检查。')
    data.server_data(c)
    import rollback
    _,info=rollback.inspect(c)
    check(all(info['worlds'].values()),'地表或洞穴尚无完整存档，请先正常开服并保存关服。')
    return info['worlds']['Master'][0]['day']

def cipher(b):
    try:from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError:raise ValueError('请先在终端运行 python -m pip install cryptography')
    return AESGCM(bytes.fromhex(b['key']))

def encrypted(c,b):
    day=validate(c)
    payload,stamp=pack(c)
    nonce=os.urandom(12)
    aad=(b['room']+'/'+str(b['rev']+1)).encode()
    return nonce+cipher(b).encrypt(nonce,payload,aad),stamp,day

def download(b,rev):
    raw=call(b,'download',{'rev':rev})
    aes=cipher(b)
    try:return aes.decrypt(raw[:12],raw[12:],(b['room']+'/'+str(rev)).encode())
    except Exception:raise ValueError('云端存档校验失败，未覆盖本地。') from None

def unpack(raw,d):
    seen=set()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        entries=z.infolist()
        check(len(entries)<12000 and sum(e.file_size for e in entries)<=256*1024**2,'存档大小异常。')
        for e in entries:
            name=e.filename
            check(allowed(name) and name.casefold() not in seen and e.orig_filename==name,'云端存档包含非法或重复路径。')
            seen.add(name.casefold())
            path=d/name
            check(path.resolve().is_relative_to(d),'存档路径异常。')
            data.write(path,z.read(e))
            # Preserve original snapshot timestamps on the receiving computer.
            when=time.mktime(e.date_time+(0,0,-1))
            os.utime(path,(when,when))
    validate(d)

def install(c,b,rev,token='',new=False):
    check(rev>=b['rev'] and rev>0,'云端版本不正确。')
    payload=download(b,rev)
    with tempfile.TemporaryDirectory(dir=data.ROOT,prefix='.camp-sync-') as tmp:
        d=Path(tmp)/c.name
        unpack(payload,d)
        if new:
            check(not c.exists(),'本机已有同名目录，已停止。')
            if not data.settings(d)['offline']:
                check(isinstance(token,str) and token.strip(),'联机世界请填写自己的 Klei 令牌，在本机用原邀请码重试。')
                token=data.textfield(token,2048,True)
                data.write(d/'cluster_token.txt',token)
        else:
            check(c.is_dir(),'没有本地世界。')
            # Local token, logs and other private files never enter the transfer.
            list(files(c))  # reject links before copying private files
            for p in c.rglob('*'):
                rel=p.relative_to(c)
                if p.is_file() and not allowed(rel.as_posix()) and 'save' not in rel.parts:
                    check(not (d/rel).exists(),'不兼容的本地文件。')
                    (d/rel).parent.mkdir(parents=True,exist_ok=True)
                    shutil.copy2(p,d/rel)
        stamp=pack(d)[1]
        old=b.copy()
        if not new:
            backup(c)
            previous=data.ROOT/('.camp-previous-'+data.timestamp())
            c.rename(previous)
        try:
            d.rename(c)
            b.update(rev=rev,stamp=stamp)
            store(c,b)
        except Exception:
            if c.exists():c.rename(d)
            if not new:previous.rename(c)
            b.clear();b.update(old)
            raise
        if not new:shutil.rmtree(previous,ignore_errors=True)

def backup(c):
    name=data.snapshot(c)
    with zipfile.ZipFile(name) as z:check(z.testzip() is None,'自动备份失败。')
    return name

def describe(c):
    b=bound(c)
    if not b:return None
    return dict(role=b['role'],local=b['rev'],pending=bool(b.get('lock')),
                **cache.get(c.name,{}))

def notice(c,b,info=None,error=None):
    if bound(c)!=b:return
    if error:cache[c.name]=dict(error=str(error))
    else:cache[c.name]={'remote':info}
    return describe(c)

def refresh(c,b,stats=None):
    try:
        info=call(b,'pulse' if stats is not None else 'status',stats)
        return notice(c,b,info)
    except ValueError as e:
        return notice(c,b,error=e)

def invite(c,b):
    check(b['role']=='owner','仅房主可邀请。')
    ticket=key()
    info=call(b,'invite',{'ticket':ticket})
    notice(c,b,info)
    parts=[b['url'],b['room'],ticket,b['key']]
    return 'CAMP1.'+base64.urlsafe_b64encode(json.dumps(parts).encode()).decode()

def decode(code):
    try:
        check(code.startswith('CAMP1.') and len(code)<2048,'邀请码格式错误。')
        url,room,ticket,k=json.loads(base64.urlsafe_b64decode(code[6:]))
        check(re.fullmatch('[a-f0-9]{32}',room) and all(re.fullmatch('[a-f0-9]{64}',s) for s in (ticket,k)), '邀请码错误。')
    except Exception:raise ValueError('邀请码无效，请完整复制。') from None
    return endpoint(url),room,ticket,k

def join(code,token):
    url,room,ticket,k=decode(code.strip())
    c=data.ROOT/('Camp_Shared_'+room)
    check(not c.exists(),'此协同房间已经加入。')
    # Retain the same credential for safe retries after an interrupted first download.
    path=private(c).with_suffix('.joining')
    auth=data.read(path) or key()
    data.write(path,auth)
    b=dict(url=url,room=room,auth=auth,key=k,role='guest',rev=0)
    cipher(b)
    info=call(b,'join',{'ticket':ticket})
    install(c,b,info['rev'],token,new=True)
    path.unlink(missing_ok=True)
    notice(c,b,info)
    return c

def create(c,url,admin):
    check(not bound(c),'已绑定协同房间。')
    check(not (c/'.camp-shared').exists(),'此存档已标记为共享，请先恢复本机绑定记录。')
    check(re.fullmatch('[a-f0-9]{64}',admin),'请填写部署时使用的 64 位密钥。')
    b=dict(url=endpoint(url),auth=key(),key=key(),room=secrets.token_hex(16),
           role='owner',rev=0,lock=key())
    payload=encrypted(c,b)
    backup(c)
    call(b,'init',admin=admin)
    call(b,'lock',{'rev':0})
    store(c,b)
    try:publish(c,b,payload)
    except Exception:
        raise ValueError('首次交接未确认，请刷新面板，在「管理交接」中重试交接，再生成邀请码。') from None
    return invite(c,b)

def complete(c,b,info,stamp):
    b.update(rev=b['rev']+1,stamp=stamp)
    b.pop('lock',None)
    b.pop('upload',None)
    store(c,b)
    notice(c,b,info)

def publish(c,b,payload=None):
    check(b.get('lock'),'没有待交接的本地进度。')
    if not payload:
        info=call(b,'status')
        if info['done'] and b.get('upload'):
            return complete(c,b,info,b['upload'])
        check(info['mine'] and info['rev']==b['rev'],ERRORS['lost'])
        payload=encrypted(c,b)
        backup(c)
    buf,stamp,day=payload
    b['upload']=stamp
    store(c,b)
    info=call(b,'publish',{'rev':b['rev'],'day':day},blob=buf)
    check(info['done'],'尚未确认上传，请重试。')
    complete(c,b,info,stamp)

def release(c,b):
    info=call(b,'release')
    b.pop('lock',None)
    b.pop('upload',None)
    store(c,b)
    notice(c,b,info)

def acquire(c,b,allow_pull=True):
    check(not b.get('lock'),'上次交接还未完成，请先在好友协同中处理。')
    info=call(b,'status')
    check(not info['host'],ERRORS['busy'])
    check(info['rev']>=b['rev'],ERRORS['stale'])
    if info['rev']>b['rev']:
        check(allow_pull,ERRORS['stale'])
        check(pack(c)[1]==b['stamp'],'两台电脑都改过存档。请先备份，再手动拉取云端版本。')
        install(c,b,info['rev'])
    backup(c)
    b['lock']=key()
    store(c,b)
    try:
        result=call(b,'lock',{'rev':b['rev']})
        check(result['mine'],ERRORS['lost'])
        notice(c,b,result)
    except Exception:
        # A lost response can mean that the lock actually succeeded.
        remote=call(b,'status')
        if not remote['mine']:
            b.pop('lock',None)
            store(c,b)
            notice(c,b,remote)
        raise

def control(c,action,d):
    if action=='create':
        return {'code':create(c,d['url'],d['admin'])}
    b=bound(c)
    check(b,'尚未绑定房间。')
    if action=='invite':return {'code':invite(c,b)}
    if action=='push':
        if not b.get('lock'):
            acquire(c,b,False)
        publish(c,b)
    elif action=='pull':
        remote=call(b,'status')
        check(not remote['host'],ERRORS['busy'])
        b.pop('lock',None)
        b.pop('upload',None)
        install(c,b,remote['rev'])
        notice(c,b,remote)
    elif action in ('revoke','reset'):
        check(b['role']=='owner','仅房主可操作。')
        remote=call(b,action,{'rev':d.get('rev')})
        notice(c,b,remote)
    elif action=='unlink':
        check(not b.get('lock'),'请先完成交接或拉取云端。')
        if b['role']=='owner':
            check(not call(b,'status')['host'],ERRORS['busy'])
            call(b,'revoke')
        private(c).unlink()
        (c/'.camp-shared').unlink(missing_ok=True)
        cache.pop(c.name,None)
    else:raise ValueError('未知协同操作。')
    return {'sync':describe(c)}
