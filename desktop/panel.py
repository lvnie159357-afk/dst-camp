"""Local-only controller for the Windows Klei dedicated server."""
import sys, os, json, time, threading, re, secrets, subprocess, webbrowser, mimetypes
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from urllib.parse import urlsplit
import psutil
import rollback
import handoff
from campdata import (STATIC, ROOT, EXE, SERVER, SAFE, SANDBOX, clusters, settings, server_data,
    library, snapshot, create, save, prepare, read, shards)
from rules import PRESETS, RULES, CHOICES, check

PORT=int(os.getenv('CAMP_PORT','17328'))
HOST='127.0.0.1:'+str(PORT)
URL='http://'+HOST
KEY=secrets.token_hex(24)
LOCK=threading.RLock()
jobs={}
events={}
stopping=set()
watching=set()

def running():
    return {k:p for k,p in jobs.items() if p.poll() is None}

def external():
    other={}
    owned={p.pid for p in running().values()}
    for p in psutil.process_iter(['name','pid']):
        if p.pid in owned or not (p.info['name'] or '').lower().startswith('dontstarve_dedicated_server_nullrenderer'):
            continue
        try:
            args=p.cmdline()
            cid=args[args.index('-cluster')+1] if '-cluster' in args else '?'
            sh=args[args.index('-shard')+1] if '-shard' in args else 'Master'
            other[cid,sh]=p.pid
        except (psutil.Error,IndexError):
            other['?','?']=p.pid
    return other

def start(c):
    check(not running() and not external(),'已有专用服务器运行中。请先关闭，避免端口或令牌冲突。')
    info=prepare(c)
    for sh in shards(c):
        args=[str(EXE),'-console','-cluster',c.name,'-shard',sh]
        if SANDBOX:
            args+=['-persistent_storage_root',str(ROOT.parent),'-conf_dir',ROOT.name,'-skip_update_server_mods']
        if info['offline']:args+=['-offline']
        log=c/sh/'server_log.txt'
        old=log.stat().st_mtime_ns if log.is_file() else 0
        p=subprocess.Popen(args,cwd=EXE.parent,stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                           creationflags=subprocess.CREATE_NO_WINDOW)
        jobs[c.name,sh]=p
        events[c.name,sh]=(time.time(),old)
        stopping.discard((c.name,sh))

def sync_idle(c):
    check(not any(k[0] in (c.name,'?') for k in [*running(),*external()]),
          '请先保存关服，等待地表和洞穴全部退出。')

def start_with_sync(c):
    binding=handoff.bound(c)
    if not binding:
        check(not (c/'.camp-shared').exists(),'协同凭据缺失，请恢复本机绑定记录后重试。')
        return start(c)
    check(not running() and not external(),'请先关闭其他专用服务器。')
    handoff.acquire(c,binding)
    try:
        start(c)
    except Exception:
        if not running():
            handoff.release(c,binding)
        raise
    group={k:p for k,p in jobs.items() if k[0]==c.name and k[1] in shards(c)}
    watching.add(c.name)
    threading.Thread(target=watch_host,args=(c,binding,group),daemon=True).start()

def watch_host(c,binding,group):
    try:
        finish_host(c,binding,group)
    finally:
        with LOCK:watching.discard(c.name)

def finish_host(c,binding,group):
    # Keep working if the browser is closed. Never publish a crashed shard automatically.
    next_report=0
    while any(proc.poll() is None for proc in group.values()):
        if time.monotonic()>=next_report:
            try:
                s=status(c)
                handoff.refresh(c,binding,{'day':s['clock'].get('day'),'online':s['players']})
            except OSError:
                pass  # Log files can rotate between the existence and size checks.
            next_report=time.monotonic()+25
        time.sleep(1)
    with LOCK:
        if handoff.bound(c)!=binding:return
        try:
            sync_idle(c)
            check(group and all(jobs.get(k) is proc and k in stopping and proc.returncode==0 and
                       'Shutting down' in tail(c/k[1]/'server_log.txt')
                       for k,proc in group.items()),
                  '分区异常退出，未自动交接。请核对进度后手动上传。')
            handoff.publish(c,binding)
        except Exception as e:
            handoff.notice(c,binding,error=str(e) if isinstance(e,ValueError) else '自动交接中断，请检查存档并重新上传。')

def stop(c):
    targets=[(k,p) for k,p in running().items() if k[0]==c.name]
    check(targets,'没有从面板启动的服务器。')
    for k,p in reversed(targets):
        if k in stopping:continue
        try:
            p.stdin.write(b'c_shutdown()\r\n')
            p.stdin.flush()
            stopping.add(k)
        except (OSError,ValueError):
            check(p.poll()!=None,'无法写入控制台，请检查官方服务端。')

def tail(p,size=3000000):
    if not p.exists():return ''
    try:
        with p.open('rb') as f:
            f.seek(max(0,p.stat().st_size-size))
            return f.read().decode('utf8',errors='replace')
    except OSError:return ''

def clock(c):
    files=(c/'Master'/'save'/'session').glob('*/*.meta')
    try:
        latest=max(files,key=lambda x:x.stat().st_mtime,default=None)
        if not latest:return {}
        meta=read(latest)
        day=re.search(r'\bcycles\s*=\s*(\d+)',meta)
        season=re.search(r'\bseason\s*=\s*"(\w+)"',meta)
        return dict(day=int(day[1])+1 if day else None,season=season[1] if season else '',
                    saved=time.strftime('%m-%d %H:%M',time.localtime(latest.stat().st_mtime)))
    except (OSError,UnicodeError):return {}

def clean(raw):
    out=[]
    for line in reversed(raw.splitlines()):
        if not line.strip() or re.search('token|passw|secret|cluster[ _]?key|remotecommand|productkey|authorization|command line arguments',line,re.I):continue
        line=re.sub(r'\b(?:KU_|OU_|K_)[\w-]+|\b\d{16,}\b|\b(?:\d{1,3}\.){3}\d{1,3}\b','***',line)
        out.append(line.strip()[:340])
        if len(out)>=150:break
    return out[::-1]

def status(c):
    owned=running()
    others=external()
    worldstates={}
    players=set()
    for sh in shards(c):
        key=c.name,sh
        log=c/sh/'server_log.txt'
        proc=owned.get(key)
        started,old=events.get(key,(0,0))
        raw='' if proc and (not log.exists() or log.stat().st_mtime_ns==old) else tail(log)
        loaded=list(dict.fromkeys(re.findall(r'Mod: workshop-(\d+).*?Loading modmain\.lua',raw)))
        ready=any(tag in raw for tag in ['Sim paused','Sim unpaused','Server registered via','Telling Client our new session','secondary shard LUA is now ready'])
        if proc:
            state='stopping' if key in stopping else 'running' if ready else 'starting'
            if 'LUA ERROR' in raw and state!='stopping':state='error'
        elif key in others:state='external'
        elif key in jobs and key not in stopping and (jobs[key].returncode or not ready):state='failed'
        else:state='off'
        if state in ('running','external','stopping'):
            online=set()
            for m in re.finditer(r'Client authenticated: \(([^)]+)\)|Initialized \(authenticated\) on server: [^\n]*?userid=([\w-]+)|\[Shard\] \(([^)]+)\) disconnected from '+sh+r'\(',raw):
                if m[3]:online.discard(m[3])
                else:online.add(m[1] or m[2])
            players.update(online)
        links=re.findall(r'World [^\r\n]+? is now (connected|disconnected)',raw)
        if proc and 'Shard server mode disabled' in raw and state=='running':state='error'
        worldstates[sh]=dict(state=state,uptime=int(time.time()-started) if proc else 0,
            logs=clean(raw),loaded=loaded,linked=bool(links and links[-1]=='connected'),ready=ready,
            timeout='DownloadServerMods timed out' in raw)
    if 'Master' in worldstates:
        activity=re.findall(r'Sim (?:un)?paused|Client authenticated:',tail(c/'Master'/'server_log.txt'))
        if activity and activity[-1]=='Sim paused' and settings(c)['pause']:players.clear()
    return dict(worlds=worldstates,players=len(players),clock=clock(c),sync=handoff.describe(c),
        active=any(k[0]==c.name for k in owned),busy=bool(owned or others),external=bool(others))

def model(selected):
    found=clusters()
    index=[settings(p) for p in found.values()]
    result=dict(clusters=index,choices=CHOICES,presets=PRESETS,rules=RULES,installed=EXE.exists(),
        server=str(SERVER),root=str(ROOT),backups=str(SAFE))
    if found:
        c=found.get(selected,found.get('MyDediServer',next(iter(found.values()))))
        info=server_data(c)
        result.update(current=info,mods=library(c,info['mods']),status=status(c))
    return result

def api(path,d):
    if path=='/api/room-status':
        c=clusters().get(d.get('id'))
        check(c,'请重新选择服务器。')
        b=handoff.bound(c)
        return {'sync':handoff.refresh(c,b) if b else None}
    with LOCK:
        if path=='/api/join':
            check(not running() and not external(),'请先保存关服。')
            return model(handoff.join(d['code'],d.get('token','')).name)
        if path=='/api/model':return model(d.get('id'))
        if path=='/api/create':
            c=create(d)
            return model(c.name)
        if path=='/api/exit':
            check(not running(),'请先保存并关闭服务器。')
            check(not watching,'正在完成交接，请稍后再退出面板。')
            threading.Thread(target=httpd.shutdown,daemon=True).start()
            return dict(done=True)
        c=clusters().get(d.get('id'))
        check(c,'请重新选择服务器。')
        if path=='/api/status':return status(c)
        if path not in ('/api/stop','/api/folder') and c.name in watching and not running():
            raise ValueError('正在完成交接，请稍后重试。')
        if path in ('/api/points','/api/preview','/api/rollback'):
            def ensure_idle():
                check(not any(k[0] in (c.name,'?') for k in [*running(),*external()]),
                      '请先保存关服，等待地表和洞穴都停止后再回档。')
            ensure_idle()
            if path=='/api/points':return rollback.inspect(c)[1]
            if path=='/api/preview':return rollback.plan(c,d)[1]
            return rollback.restore(c,d,ensure_idle)
        if path=='/api/room':
            sync_idle(c)
            return handoff.control(c,d.get('action'),d)
        if path=='/api/start':start_with_sync(c)
        elif path=='/api/stop':stop(c)
        elif path in ('/api/save','/api/backup'):
            check(not any(k[0] in (c.name,'?') for k in [*running(),*external()]),'请先关闭该服务器。')
            if path.endswith('backup'):return dict(file=snapshot(c))
            save(c,d)
        elif path=='/api/folder':
            target={ 'cluster':c,'backups':SAFE/c.name, 'server':SERVER}.get(d.get('which'))
            check(target,'未知目录。')
            if d['which']=='backups':target.mkdir(exist_ok=True,parents=True)
            check(target.is_dir(),'目录不存在。')
            os.startfile(target)
            return dict(done=True)
        else:raise ValueError('未定义操作。')
        return model(c.name)

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def setup(self):
        super().setup()
        self.connection.settimeout(12)
    def reply(self,code,data,mime='application/json',cache=False):
        if not isinstance(data,bytes):data=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('Cache-Control','private, max-age=3600' if cache else 'no-store')
        self.send_header('Content-Security-Policy',"default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://cdn.forums.klei.com https://dontstarve.wiki.gg https://image.api.playstation.com https://shared.fastly.steamstatic.com https://images.steamusercontent.com https://www.transparenttextures.com; media-src https://shared.akamai.steamstatic.com; font-src https://cdn.jsdelivr.net; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if self.headers.get('Host')!=HOST:return self.reply(403,{})
        path=urlsplit(self.path).path
        if path=='/':
            return self.reply(200,read(STATIC/'index.html').replace('name="camp-key" content=""','name="camp-key" content="'+KEY+'"').encode(),'text/html; charset=utf-8')
        if path=='/alive':return self.reply(200,{'name':'camp-dst-v1'})
        if re.fullmatch(r'/(?:art/)?[a-zA-Z0-9_-]+\.(?:css|js|jpg|png|ttf)',path):
            file=STATIC/path[1:]
            if file.is_file() and file.resolve().is_relative_to(STATIC):
                mime={'.js':'text/javascript','.css':'text/css','.ttf':'font/ttf'}.get(file.suffix,mimetypes.guess_type(file)[0])
                data=file.read_bytes()
                if data.startswith(b'\x89PNG'):mime='image/png'
                if data.startswith(b'GIF'):mime='image/gif'
                return self.reply(200,data,mime,path.startswith('/art/'))
        self.reply(404,{})
    def do_POST(self):
        if self.headers.get('Host')!=HOST or self.headers.get('Origin')!=URL or self.headers.get('X-Camp')!=KEY:
            return self.reply(403,dict(error='连接已过期，请刷新页面。'))
        try:
            n=int(self.headers.get('Content-Length',0))
            check(0<n<100000,'请求大小异常。')
            data=json.loads(self.rfile.read(n))
            check(isinstance(data,dict),'数据格式错误。')
            out=api(self.path,data)
        except ValueError as e:
            return self.reply(400,dict(error=str(e)))
        except PermissionError:return self.reply(409,dict(error='文件正在被占用，或没有写入权限。'))
        except Exception as e:return self.reply(500,dict(error='操作失败，请检查配置和路径。('+type(e).__name__+')'))
        self.reply(200,out)

class LocalPanel(ThreadingHTTPServer):
    # Windows otherwise allows two panel processes to share the same listening port.
    allow_reuse_address=False
    allow_reuse_port=False

class Discovery(BaseHTTPRequestHandler):
    # The public website may see only installation and availability flags.
    def log_message(self,*args):pass
    def setup(self):
        super().setup()
        self.connection.settimeout(4)
    def do_GET(self):
        origin='https://lvnie159357-afk.github.io'
        if (self.headers.get('Host')!='127.0.0.1:17329' or
            self.headers.get('Origin')!=origin or self.path!='/camp-discovery'):
            self.send_error(403)
            return
        data=json.dumps(dict(app='dst-camp-v3',installed=EXE.is_file(),found=bool(clusters()))).encode()
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin',origin)
        self.send_header('Vary','Origin')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

def announce_panel():
    if PORT!=17328:return
    try:listener=LocalPanel(('127.0.0.1',17329),Discovery)
    except OSError:return
    threading.Thread(target=listener.serve_forever,daemon=True).start()

if __name__=='__main__':
    try:
        httpd=LocalPanel(('127.0.0.1',PORT),Handler)
    except OSError:
        import urllib.request
        if json.load(urllib.request.urlopen(URL+'/alive',timeout=2)).get('name')!='camp-dst-v1':raise
        webbrowser.open(URL)
    else:
        announce_panel()
        if '--headless' not in sys.argv:webbrowser.open(URL)
        try:httpd.serve_forever()
        finally:httpd.server_close()

