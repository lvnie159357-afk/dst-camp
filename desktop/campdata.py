from pathlib import Path
import configparser, datetime, hashlib, io, json, os, re, shutil, tempfile, zipfile, secrets
from rules import check, mods_in, world_data, update_mods, update_world, MODES

BASE = Path(__file__).resolve().parent
STATIC = BASE.parent
def locate_server():
    if os.getenv('DST_SERVER'):
        return Path(os.environ['DST_SERVER'])
    steam=Path(os.getenv('ProgramFiles(x86)',r'C:\Program Files (x86)'))/'Steam'
    if sys.platform=='win32':
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER,r'Software\Valve\Steam') as key:
                steam=Path(winreg.QueryValueEx(key,'SteamPath')[0])
        except OSError:
            pass
    libraries=[steam]
    config=steam/'steamapps'/'libraryfolders.vdf'
    if config.is_file():
        libraries.extend(Path(s.replace('\\\\','\\')) for s in re.findall(r'"path"\s+"([^"]+)"',config.read_text(encoding='utf8',errors='ignore')))
    targets=[lib/'steamapps'/'common'/"Don't Starve Together Dedicated Server" for lib in libraries]
    return next((t for t in targets if (t/'bin64'/'dontstarve_dedicated_server_nullrenderer_x64.exe').is_file()),targets[0])

import sys
SERVER = locate_server()

EXE = SERVER/'bin64'/'dontstarve_dedicated_server_nullrenderer_x64.exe'
SETUP = SERVER/'mods'/'dedicated_server_mods_setup.lua'
ROOT = Path(os.getenv('CAMP_ROOT',Path.home()/'Documents'/'Klei'/'DoNotStarveTogether')).resolve()
ROOT.mkdir(exist_ok=True,parents=True)
SAFE = ROOT.parent/'DST_Backups'/'Camp'
SANDBOX = 'CAMP_ROOT' in os.environ
SHARDS = ('Master','Caves')
WORLD = 'worldgenoverride.lua'
MOD = 'modoverrides.lua'
TITLE = json.loads((BASE/'titles.json').read_text('utf8'))
NAMES = {
 '661253977':'死亡不掉落','378160973':'全球定位','1207269058':'简易血条',
 '2189004162':'Insight 详细信息','2287303119':'Show Me 物品信息','2078243581':'攻击范围显示',
 '2753774601':'复活和传送按钮','3050607025':'防卡好多招','1618216788':'打包盒',
 '1803285852':'自动堆叠和拾取','375859599':'生命值显示','362175979':'虫洞标记',
 '666155465':'Show Me 原版','347079953':'食物数值','374550642':'更多物品堆叠',
 '1378549454':'Gem Core 前置','1699194522':'神话人物','1991746508':'神话书说'}
def read(p):
    return p.read_text('utf-8-sig') if p.is_file() else ''

def write(p,data):
    p.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.NamedTemporaryFile(delete=False,dir=p.parent) as f:
        f.write(data if isinstance(data,bytes) else data.encode('utf8'))
    try:
        os.replace(f.name,p)
    finally:
        Path(f.name).unlink(missing_ok=True)

def timestamp():
    return datetime.datetime.now().strftime('%Y%m%d_%H%M%S_%f')

def commit(c,changes):
    changes={p:t for p,t in changes.items() if read(p)!=t}
    orig={p:p.read_bytes() if p.exists() else None for p in changes}
    if not changes:return
    location=SAFE/c.name/('config_'+timestamp())
    for p,b in orig.items():
        if b is not None:write(location/(p.name if p==SETUP else p.relative_to(c)),b)
    done=[]
    try:
        for p,t in changes.items():
            write(p,t)
            done.append(p)
    except Exception:
        for p in reversed(done):
            if orig[p] is None:p.unlink(missing_ok=True)
            else:write(p,orig[p])
        raise

def snapshot(c):
    dest=SAFE/c.name/('world_'+timestamp()+'.zip')
    dest.parent.mkdir(exist_ok=True,parents=True)
    with zipfile.ZipFile(dest,'x',zipfile.ZIP_DEFLATED,compresslevel=3) as z:
        for p in c.rglob('*'):
            if p.is_file() and p.resolve().is_relative_to(c) and p.name.lower()!='cluster_token.txt':
                z.write(p,str(p.relative_to(c.parent)))
    return str(dest)

def config(p):
    cfg=configparser.ConfigParser(interpolation=None,strict=False,delimiters=('=',))
    cfg.read_string(read(p))
    return cfg

def clusters():
    found={}
    for c in ROOT.iterdir():
        if (c.is_dir() and not c.is_symlink() and not c.is_junction() and not c.name.startswith('.')
            and not c.name.startswith('-') and (c/'cluster.ini').is_file() and (c/'Master'/'server.ini').is_file()):
            found[c.name]=c
    return found

def settings(c):
    cfg=config(c/'cluster.ini')
    def get(k,d='',s='NETWORK'):return cfg.get(s,k,fallback=d)
    def game(k,d):return get(k,d,'GAMEPLAY')
    return dict(id=c.name,name=get('cluster_name',c.name),desc=get('cluster_description'),password=bool(get('cluster_password')),
        offline=get('offline_cluster','false').lower()=='true',token=bool(read(c/'cluster_token.txt').strip()),
        limit=int(game('max_players','6')),mode=game('game_mode','survival'),pvp=game('pvp','false').lower()=='true',
        pause=game('pause_when_empty','true').lower()=='true',caves=cfg.getboolean('SHARD','shard_enabled',fallback=False) and (c/'Caves'/'server.ini').is_file())

def shards(c):
    return SHARDS if settings(c)['caves'] else SHARDS[:1]

def default_world(sh,preset='SURVIVAL_TOGETHER'):
    if sh=='Caves':preset='DST_CAVE'
    return ('return {\n    override_enabled = true,\n    worldgen_preset = "'+preset+'",\n    settings_preset = "'+preset+'",\n    overrides = {},\n}\n')

def has_world(c,sh):
    p=c/sh/'save'
    return (p/'shardindex').exists() or any((p/'session').glob('*/*.meta'))

def revision(c):
    h=hashlib.sha256()
    for p in [c/'cluster.ini',c/'cluster_token.txt']+[c/sh/f for sh in SHARDS for f in [MOD,WORLD,'server.ini','leveldataoverride.lua']]:
        if p.exists():h.update(p.name.encode()+p.read_bytes())
    return h.hexdigest()

def server_data(c):
    result=settings(c)
    result.update(rev=revision(c),worlds={},mods={},warnings=[])
    for sh in shards(c):
        root=c/sh
        record=dict(port=config(root/'server.ini').getint('NETWORK','server_port',fallback=10999),created=has_world(c,sh))
        try:
            record['preset'],record['rules']=world_data(read(root/WORLD) or default_world(sh),sh)
            if (root/'leveldataoverride.lua').exists():
                result['warnings'].append(sh+' 同时存在 leveldataoverride.lua，请留意其中的自定义规则。')
        except ValueError:
            record.update(preset='CUSTOM',rules={},locked=True)
            result['warnings'].append(sh+' 使用自定义世界脚本，规则只读。')
        try:
            record['mods']=mods_in(read(root/MOD) or 'return {}')
            for mid,active in record['mods'].items():
                result['mods'][mid]=active or result['mods'].get(mid,False)
        except ValueError:
            record['mods']={}
            result['modsLocked']=True
            result['warnings'].append(sh+' 的模组表含复杂表达式，已保护原文件。')
        result['worlds'][sh]=record
    if result['caves'] and result['worlds']['Master']['mods']!=result['worlds']['Caves']['mods']:
        result['warnings'].append('地表与洞穴模组不同。修改模组后将按两边已启用项的并集同步。')
    return result

def library(c,selected):
    pool={}
    def add(root,old=False,installed=True):
        if not root.is_dir():return
        for folder in root.iterdir():
            mid=folder.name.removeprefix('workshop-') if old else folder.name
            if not re.fullmatch(r'\d{5,12}',mid) or not (folder/'modinfo.lua').is_file():continue
            inf=(folder/'modinfo.lua').read_text('utf-8-sig',errors='replace')[:16000]
            if re.search(r'(?im)^\s*client_only_mod\s*=\s*true',inf):continue
            title=re.search(r'''(?im)^\s*name\s*=\s*["']([^"'\r\n]{1,80})''',inf)
            version=re.search(r'''(?im)^\s*version\s*=\s*["']([^"'\r\n]{1,40})''',inf)
            item=pool.setdefault(mid,dict(available=True))
            if title:item['title']=title[1].strip()
            if version:item['version']=version[1]
            if installed:item['local']=True
    add(SERVER.parent/"Don't Starve Together"/'mods',True,False)
    add(SERVER.parent.parent/'workshop'/'content'/'322330',False,False)
    add(SERVER/'mods',True)
    add(SERVER/'ugc_mods'/c.name/'Master'/'content'/'322330')
    for mid in list(selected)+list(TITLE):
        pool.setdefault(mid,{})
    for mid,item in pool.items():
        item['title']=TITLE.get(mid,item.get('title',''))
        item['name']=NAMES.get(mid,item['title'] or '模组 '+mid)
        item['image']=mid+'.jpg' if mid in TITLE else 'Gears.png'
    return pool

def textfield(s,n,nonempty=False):
    check(type(s)==str and len(s)<=n and not re.search(r'[\x00-\x1f\x7f]',s) and (s.strip() or not nonempty),'文字过长、为空或包含无效字符。')
    return s.strip()

def edit_settings(cfg,d):
    def flag(k):
        check(type(d.get(k))==bool, '开关选项无效。')
        return str(d[k]).lower()
    check(type(d.get('limit'))==int and 1<=d['limit']<=64, '人数应在 1 到 64 之间。')
    for sec in ('NETWORK','GAMEPLAY','MISC'):
        if sec not in cfg:cfg[sec]={}
    net=cfg['NETWORK']
    net['cluster_name']=textfield(d['name'],60,True)
    net['cluster_description']=textfield(d['desc'],240)
    if d.get('clearPass'):net['cluster_password']=''
    elif d.get('newPass'):net['cluster_password']=textfield(d['newPass'],64,True)
    cfg['GAMEPLAY'].update(max_players=str(d['limit']),pause_when_empty=flag('pause'),pvp=flag('pvp'))
    cfg['MISC']['console_enabled']='true'
    out=io.StringIO()
    cfg.write(out)
    return out.getvalue()

def create(d):
    preset=d['preset']
    check(preset in MODES and type(d['offline'])==bool and type(d['caves'])==bool,'请检查新世界选项。')
    check(d['offline'] or not SANDBOX,'测试目录仅允许离线模式。')
    slug='Camp_'+timestamp()
    c=ROOT/slug
    check(not c.exists(),'目录同名，请重试。')
    token=''
    if not d['offline']:
        source=clusters().get(d.get('tokenFrom'))
        token=read(source/'cluster_token.txt').strip() if source else textfield(d.get('token',''),2048)
        check(token,'在线开服需要 Klei 令牌。')
    cfg=config(c/'cluster.ini')
    cfg['NETWORK']={'offline_cluster':str(d['offline']).lower(),'lan_only_cluster':str(d['offline']).lower()}
    cfg['GAMEPLAY']={'game_mode':MODES[preset]}
    cfg['SHARD']={'shard_enabled':str(d['caves']).lower(),'bind_ip':'127.0.0.1','master_ip':'127.0.0.1','master_port':'10889','cluster_key':secrets.token_hex(16)}
    content=edit_settings(cfg,d)
    source=clusters().get(d.get('copyMods'))
    with tempfile.TemporaryDirectory(dir=ROOT,prefix='.building-') as temp:
        new=Path(temp)/slug
        write(new/'cluster.ini',content)
        if token:write(new/'cluster_token.txt',token)
        for i,sh in enumerate(SHARDS[:2 if d['caves'] else 1]):
            part='is_master = true' if i==0 else 'is_master = false\nname = Caves\nid = 2'
            write(new/sh/'server.ini',f'[NETWORK]\nserver_port = {11000+i}\n\n[SHARD]\n{part}\n\n[STEAM]\nmaster_server_port = {27018+i}\nauthentication_port = {8768+i}\n\n[ACCOUNT]\nencode_user_path = true\n')
            write(new/sh/WORLD,default_world(sh,preset))
            modsrc='return {}\n'
            if source:
                orig=source/(sh if (source/sh/MOD).exists() else 'Master')/MOD
                modsrc=read(orig) or modsrc
                mods_in(modsrc)
            write(new/sh/MOD,modsrc)
        server_data(new)
        new.rename(c)
    return c

def save(c,d):
    check(revision(c)==d['rev'],'文件已被其他程序修改，请刷新后重试。')
    changes={}
    if 'settings' in d:
        changes[c/'cluster.ini']=edit_settings(config(c/'cluster.ini'),d['settings'])
    if 'mods' in d:
        mods=d['mods']
        check(type(mods)==dict and len(mods)<=200 and all(re.fullmatch(r'[1-9]\d{4,11}',k) and type(v)==bool for k,v in mods.items()),'模组编号无效或过多。')
        for sh in shards(c):
            p=c/sh/MOD
            changes[p]=update_mods(read(p) or 'return {}\n',mods)
    for sh,updates in d.get('rules',{}).items():
        check(sh in shards(c),'未知世界。')
        p=c/sh/WORLD
        changes[p]=update_world(read(p) or default_world(sh),sh,updates,has_world(c,sh))
    commit(c,changes)

def prepare(c):
    info=server_data(c)
    check(EXE.is_file(),'未找到 Klei 专用服务器，请在 Steam 工具中安装并核对路径。')
    check(info['offline'] or (info['token'] and not SANDBOX),'联机服务器缺少 Klei 令牌。')
    check(config(c/'cluster.ini').getboolean('MISC','console_enabled',fallback=False),'请先保存一次服务器设置，以启用安全关服控制台。')
    ids=[i for i,v in info['mods'].items() if v]
    check(all(re.fullmatch(r'[1-9]\d{4,11}',mid) for mid in ids),'无效的创意工坊编号。')
    if not SANDBOX and not info.get('modsLocked'):
        setup=read(SETUP)
        base=re.sub(r'(?ms)^-- CAMP BEGIN\r?\n.*?^-- CAMP END\r?\n?','',setup)
        have=set(re.findall(r'''(?m)^[ \t]*ServerModSetup\s*\(\s*["']?(\d+)''',base))
        extra=[mid for mid in ids if mid not in have]
        if extra:
            base=base.rstrip()+'\n-- CAMP BEGIN\n'+''.join(f'ServerModSetup("{mid}")\n' for mid in extra)+'-- CAMP END\n'
        if base!=setup:commit(c,{SETUP:base})
        for mid in ids:
            old='workshop-'+mid
            src=SERVER.parent/"Don't Starve Together"/'mods'/old
            dst=SERVER/'mods'/old
            if not dst.exists() and (src/'modmain.lua').is_file() and (src/'modinfo.lua').is_file():
                with tempfile.TemporaryDirectory(dir=SERVER/'mods') as temp:
                    shutil.copytree(src,Path(temp)/old)
                    (Path(temp)/old).rename(dst)
    return info

