"""Offline DST snapshots. Only locally enumerated files can be selected."""
from pathlib import Path
import hashlib
import re
import struct
import time
import zipfile
from campdata import config, read, shards, snapshot, timestamp, write
from rules import check

LABEL = {'Master': '地表', 'Caves': '洞穴'}
NUMBER = re.compile(r'([0-9]{10})(?:\.meta)?')
STALE = '存档已经变化，请关闭窗口重新选择。'


def local(root, p):
    check(p.resolve() == p and p.is_relative_to(root) and not p.is_symlink(),
          '存档路径存在链接，已停止回档。')
    return p


def session(c, sh):
    save = local(c, c/sh/'save')
    base = local(c, save/'session')
    if not base.exists():
        return None
    index = read(local(c, save/'shardindex'))
    match = re.search(r'\bsession_id\s*=\s*"([A-Za-z0-9_-]+)"', index)
    if match:
        d = local(c, base/match[1])
        return d if d.is_dir() else None
    dirs = [local(c, d) for d in base.iterdir() if d.is_dir()]
    check(len(dirs) <= 1, LABEL[sh]+'有多个世界，无法识别当前存档。')
    return dirs[0] if dirs else None


def numbers(d):
    return {int(m[1]) for p in d.iterdir() if (m := NUMBER.fullmatch(p.name))}


def pair(d, n):
    p = d/f'{n:010d}'
    return (p, p.with_suffix('.meta'))


def complete(d, n):
    return all(p.is_file() and p.stat().st_size > 0 for p in pair(d, n))


def inspect(c):
    folders, worlds = {}, {}
    digest = hashlib.sha256()
    for sh in shards(c):
        d = session(c, sh)
        worlds[sh] = []
        if d is None:
            continue
        folders[sh] = d
        digest.update(str(d).encode())
        for p in sorted(d.rglob('*')):
            local(c, p)
            st = p.stat()
            digest.update(repr((str(p.relative_to(d)), st.st_size, st.st_mtime_ns)).encode())
        for n in sorted(numbers(d), reverse=True):
            if not complete(d, n):
                continue
            meta = pair(d, n)[1]
            raw = read(meta)
            day = re.search(r'\bcycles\s*=\s*(\d+)', raw)
            season = re.search(r'\bseason\s*=\s*"(\w+)"', raw)
            if day:
                worlds[sh].append(dict(number=n, day=int(day[1])+1,
                    season=season[1] if season else '',
                    saved=time.strftime('%m-%d %H:%M:%S', time.localtime(meta.stat().st_mtime))))
        check(not numbers(d) or (worlds[sh] and worlds[sh][0]['number'] == max(numbers(d))),
              LABEL[sh]+'最新存档不完整，已阻止覆盖。')
    return folders, dict(worlds=worlds, rev=digest.hexdigest())


def player_changes(c, folders, n):
    # A user's location history has a version byte and (snapshot, shard ID) pairs.
    ids = {1:'Master'}
    if 'Caves' in folders:
        cave_id = config(c/'Caves/server.ini').getint('SHARD', 'id', fallback=None)
        check(cave_id and cave_id != 1, '洞穴编号无效，无法恢复玩家。')
        ids[cave_id] = 'Caves'
    users = {p.name for d in folders.values() for p in d.iterdir() if p.is_dir()}
    changes, profiles = {}, []
    for name in sorted(users):
        loc = folders['Master']/name/'savelocation'
        raw = loc.read_bytes() if loc.is_file() else b'\x81'
        check(raw[:1] == b'\x81' and len(raw) % 8 == 1,
              '无法识别玩家分区记录，请取消勾选玩家回档。')
        entries = list(struct.iter_unpack('>II', raw[1:]))
        check(entries == sorted(entries, key=lambda e:e[0]), '玩家分区记录顺序异常。')
        keep = [(num, sid) for num, sid in entries if num <= n]
        if keep != entries:
            changes[loc] = raw[:1 + len(keep)*8]
        active = ids.get(keep[-1][1] if keep else 1)
        available = {}
        for sh, d in folders.items():
            user = d/name
            if not user.is_dir():
                continue
            for num in numbers(user):
                if num > n:
                    changes.update({p:None for p in pair(user,num) if p.is_file()})
                elif num > available.get(sh, -1):
                    available[sh] = num
        if not available and not entries and not any(numbers(d/name) for d in folders.values() if (d/name).is_dir()):
            continue
        missing = '这个编号缺少玩家的历史角色或背包，请改选其他编号或仅回退世界。'
        check(active in available, missing)
        user, meta = pair(folders[active]/name, available[active])
        check(user.is_file() and user.stat().st_size > 0, missing)
        if not meta.exists():
            # During migration both shards can hold the identical character,
            # with a sidecar on the source shard only.
            for sh, d in folders.items():
                if sh != active and complete(d/name, available[active]):
                    twin, other_meta = pair(d/name, available[active])
                    if twin.read_bytes() == user.read_bytes():
                        changes[meta] = other_meta.read_bytes()
            check(meta in changes, missing)
        else:
            check(meta.stat().st_size > 0, missing)
        profiles.append(dict(shard=active, number=available[active]))
    return changes, profiles


def plan(c, req):
    folders, info = inspect(c)
    check(info['rev'] == req.get('rev'), STALE)
    scope, n, players = (req.get(k) for k in ('scope','number','players'))
    check(type(n) is int and type(players) is bool, '请选择有效的存档号和回档范围。')
    all_shards = tuple(info['worlds'])
    check(scope == 'all' or scope in all_shards, '分区无效。')
    selected = all_shards if scope == 'all' else (scope,)
    check(all(sh in folders for sh in selected), '所选分区没有存档。')
    if players:
        check(len(folders) == len(all_shards), '缺少分区，无法恢复玩家。')
    rows, changes, profiles = {}, {}, []
    if players:
        changes, profiles = player_changes(c, folders, n)
    # With a partial restore, keep the active sequence aligned with the untouched
    # shard / player history. Never overwrite an unrelated world or character.
    align = not players or len(selected) != len(all_shards)
    for sh in selected:
        points = info['worlds'][sh]
        row = next((p for p in points if p['number'] == n), None)
        check(row, LABEL[sh]+'没有该编号的完整存档。')
        latest = points[0]['number']
        rows[sh] = dict(row, latest=latest)
        d = folders[sh]
        source = pair(d, n)
        with source[0].open('rb') as fp:
            check(b'local savedata' in fp.read(128), LABEL[sh]+'存档格式异常。')
        for num in numbers(d):
            if num > n:
                changes.update({p:None for p in pair(d,num) if p.is_file()})
        if align and latest > n:
            for dst, src in zip(pair(d,latest), source):
                changes[dst] = src.read_bytes()
    check(any(v['latest'] > n for v in rows.values()), '已是当前存档，请选择更早的编号。')
    return changes, dict(rows=rows, profiles=profiles, players=players, align=align, number=n)


def restore(c, req, ensure_idle):
    ensure_idle()
    changes, preview = plan(c, req)
    check(req.get('confirm') is True, '请先确认回档。')
    dest = snapshot(c)
    dest = Path(dest)
    added = []
    with zipfile.ZipFile(dest) as z:
        check(z.testzip() is None, '备份校验失败，未修改存档。')
        for p in changes:
            key = p.relative_to(c.parent).as_posix()
            if p.exists():
                check(z.read(key) == p.read_bytes(), STALE)
            else:
                check(key not in z.namelist() and changes[p] is not None, STALE)
                added.append(p)
    check(inspect(c)[1]['rev'] == req['rev'], STALE)
    ensure_idle()
    stash = dest.parent/('rollback_'+timestamp())
    stash.mkdir()
    moved = []
    try:
        for p in changes:
            local(c, p)
            if p in added:
                check(not p.exists(), STALE)
                continue
            other = stash/p.relative_to(c)
            other.parent.mkdir(parents=True,exist_ok=True)
            p.rename(other)
            moved.append((p,other))
        for p, content in changes.items():
            if content is not None:
                write(p, content)
        for p, content in changes.items():
            check((not p.exists()) if content is None else p.read_bytes()==content,
                  '写入校验失败。')
    except Exception as exc:
        try:
            for p in added:
                if p.exists() and p.read_bytes() == changes[p]:
                    p.rename(stash/('incomplete_'+timestamp()))
            for p,other in reversed(moved):
                other.replace(p)
        except OSError:
            raise ValueError('未能复原全部文件，请勿开服。备份位于 '+str(dest)) from exc
        raise ValueError('回档中止，已复原移出的文件。备份位于 '+str(dest)) from exc
    return dict(file=str(dest), **preview)
