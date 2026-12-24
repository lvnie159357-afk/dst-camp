"""Settings exposed by the installed DST scripts/map/customize.lua."""
import re

PRESETS = {'SURVIVAL_TOGETHER':'生存','ENDLESS':'无尽','RELAXED':'轻松','WILDERNESS':'荒野'}
MODES = {'SURVIVAL_TOGETHER':'survival','ENDLESS':'endless','RELAXED':'survival','WILDERNESS':'wilderness'}
DEFAULTS = {
 'ENDLESS': dict(portalresurection='always', resettime='none', ghostsanitydrain='none',basicresource_regrowth='always'),
 'RELAXED': dict(portalresurection='always', resettime='none', ghostsanitydrain='none', wildfires='never', hounds='rare',hunger='nonlethal',temperaturedamage='nonlethal',healthpenalty='none'),
 'WILDERNESS': dict(ghostenabled='none',basicresource_regrowth='always',ghostsanitydrain='none',resettime='none')
}
choices = {
 'season': 'noseason:无 veryshortseason:极短 shortseason:短 default:默认 longseason:长 verylongseason:极长 random:随机',
 'clock': 'default:默认 longday:长白天 longdusk:长黄昏 longnight:长夜 noday:无白天 nodusk:无黄昏 nonight:无夜晚 onlyday:永昼 onlydusk:永暮 onlynight:永夜',
 'freq': 'never:无 rare:少 default:默认 often:多 always:大量',
 'amount': 'never:无 rare:极少 uncommon:少 default:默认 often:多 mostly:较多 always:大量',
 'toggle': 'none:关闭 always:开启',
 'harm':'default:正常 nonlethal:不致死',
 'reset':'none:从不 slow:慢 default:默认 fast:快 always:立即',
 'size':'small:小 medium:中 default:默认（大） huge:巨大',
 'start':'default:秋季 winter:冬季 spring:春季 summer:夏季 autumn|spring:秋或春 autumn|winter|spring|summer:随机',
 'branch':'never:无 least:少 default:默认 most:多 random:随机',
 'loop':'never:无 default:默认 always:总是',
 'speed':'never:无 veryslow:极慢 slow:慢 default:默认 fast:快 veryfast:极快'
}
CHOICES = {k:dict(p.split(':') for p in line.split()) for k,line in choices.items()}
RULES=[]
def group(title, scope, kind, fields, default='default', gen=False):
    for field in fields.split():
        key, name = field.split(':')
        RULES.append(dict(group=title,scope=scope,kind=kind,key=key,name=name,default=default,gen=gen))
group('四季与昼夜','M','season','autumn:秋季 winter:冬季 spring:春季 summer:夏季')
group('四季与昼夜','M','clock','day:昼夜长度')
group('生存与复活','M','toggle','portalresurection:绚丽之门复活 basicresource_regrowth:基础资源再生','none')
group('生存与复活','M','toggle','ghostenabled:死亡变幽灵 ghostsanitydrain:幽灵理智惩罚 healthpenalty:复活生命惩罚','always')
group('生存与复活','M','reset','resettime:全员死亡后重置')
group('生存与复活','M','harm','hunger:饥饿伤害 temperaturedamage:温度伤害')
group('自然与灾害','MC','freq','weather:降水')
group('自然与灾害','M','freq','wildfires:夏季自燃 frograin:青蛙雨 lightning:闪电 meteorshowers:陨石雨 hounds:猎犬袭击')
group('自然与灾害','C','freq','earthquakes:地震 wormattacks:蠕虫袭击 rifts_frequency_cave:暗影裂隙频率')
group('自然与灾害','C','toggle','acidrain_enabled:酸雨','always')
group('生物与巨兽','M','freq','deerclops:独眼巨鹿 bearger:熊獾 goosemoose:麋鹿鹅 dragonfly:龙蝇')
group('地图生成','M','start','season_start:起始季节',gen=True)
group('地图生成','MC','size','world_size:地图大小',gen=True)
group('地图生成','MC','branch','branching:地图分支',gen=True)
group('地图生成','MC','loop','loop:地图环路',gen=True)
group('地图生成','C','speed','cavelight:洞穴光照',gen=True)
group('资源与巢穴','MC','amount','trees:树木 sapling:树苗 grass:草丛 berrybush:浆果丛 spiders:蜘蛛巢 boons:前辈遗物 touchstone:试金石',gen=True)
group('资源与巢穴','M','amount','beefalo:皮弗娄牛',gen=True)
group('资源与巢穴','C','amount','rocky:石虾 bats:蝙蝠洞 cave_spiders:洞穴蜘蛛巢 flower_cave:荧光花',gen=True)

def check(test, message):
    if not test:
        raise ValueError(message)

# Parse only table literals. Never run downloaded Lua or evaluate expressions.
TOKEN = re.compile(r'''--\[\[.*?\]\]|--[^\r\n]*|\s+|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_]\w*|[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|.''', re.S)

def table(src):
    tokens=[m for m in TOKEN.finditer(src) if not m[0].isspace() and not m[0].startswith('--')]
    i=0
    def at(n=0):
        return tokens[i+n][0] if i+n<len(tokens) else ''
    def need(s):
        nonlocal i
        check(at()==s,'Lua 配置包含复杂表达式，已保护原文件。')
        i+=1
    def parse(depth):
        nonlocal i
        check(depth<24,'Lua 表嵌套过深。')
        need('{')
        data={}
        while at()!='}':
            check(bool(at()),'Lua 表不完整。')
            if at()=='[':
                i+=1
                k=at().strip('\'"')
                i+=1
                need(']')
                need('=')
            elif at(1)=='=':
                k=at()
                i+=2
            else:
                k=len(data)
            start=i
            if at()=='{':
                parse(depth+1)
            else:
                check(bool(at()),'Lua 缺少值。')
                i+=1
            check(k not in data,'Lua 配置含重复项。')
            data[k]=(tokens[start].start(),tokens[i-1].end())
            if at() in (',',';'):
                i+=1
            else:
                check(at()=='}','暂不支持此 Lua 写法，未改动原文件。')
        need('}')
        return data
    if at()=='KLEI':
        i+=1
        need('1')
    if at()=='return':i+=1
    result=parse(0)
    end=tokens[i-1].start()
    check(i==len(tokens) or (at()==';' and i+1==len(tokens)), 'Lua 文件含额外脚本，未改动。')
    return result,end

def values(src):
    return {k:src[a:b] for k,(a,b) in table(src)[0].items()}

def put(src,updates):
    spans,end=table(src)
    edits=[]
    for k,v in updates.items():
        if k in spans:
            edits.append((*spans[k],v))
        else:
            key='["'+k+'"]' if '-' in k else k
            # Insert before the first field so trailing comments/commas remain intact.
            start=next(m.end() for m in TOKEN.finditer(src) if m[0]=='{')
            edits.append((start,start,'\n    '+key+' = '+v+','))
    for a,b,v in sorted(edits,reverse=True):
        src=src[:a]+v+src[b:]
    table(src)
    return src

def mods_in(src):
    out={}
    for k,block in values(src).items():
        if isinstance(k,str) and re.fullmatch(r'workshop-\d+',k):
            out[k[9:]]=values(block).get('enabled')=='true'
    return out

def update_mods(src,mods):
    original=values(src)
    changes={}
    for mid,enabled in mods.items():
        k='workshop-'+mid
        changes[k]=put(original.get(k,'{}'),{'enabled': 'true' if enabled else 'false'})
    return put(src,changes)

def world_data(src,sh):
    data=values(src)
    settings=data.get('settings_preset',data.get('preset','')).strip('\'"')
    settings=settings or ('DST_CAVE' if sh=='Caves' else 'SURVIVAL_TOGETHER')
    prefs=values(data.get('overrides','{}'))
    result={}
    for rule in RULES:
        if sh[0] in rule['scope']:
            k=rule['key']
            result[k]=prefs.get(k,DEFAULTS.get(settings,{}).get(k,rule['default'])).strip('\'"')
    return settings,result

def update_world(src,sh,updates,created):
    data=values(src)
    check(data.get('override_enabled')=='true','worldgenoverride.lua 未启用，未更改。')
    valid={r['key']:r for r in RULES if sh[0] in r['scope']}
    patch={}
    for k,v in updates.items():
        check(k in valid and v in CHOICES[valid[k]['kind']], '世界选项无效。')
        check(not (valid[k]['gen'] and created),'该地图已生成，不能更改生成参数。')
        patch[k]='"'+v+'"'
    result=put(src,{'overrides':put(data.get('overrides','{}'),patch)})
    _,opts=world_data(result,sh)
    if sh=='Master':
        check(any(opts[t]!='noseason' for t in ['winter','autumn','spring','summer']), '至少保留一个季节。')
    return result

