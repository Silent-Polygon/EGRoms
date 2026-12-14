export const picture = /\.(png|jpe?g|webp)$/i;
export const maxPicture = 8*1024**2;
const clean = value => value.normalize('NFC').toLowerCase();
const leaf = path => path.slice(path.lastIndexOf('/')+1);
const directory = path => path.slice(0,path.lastIndexOf('/')+1);
const stem = path => clean(path.replace(/\.[^/.]+$/,''));
const boxFolder = /^(?:covers?|box[ _-]?arts?|named_boxarts|portadas?|car[aá]tulas?|images?|artwork)$/;
const formats = /\.(?:sfc|smc|zip|nes|gbc?|gba|n64|z64|v64|md|gen|smd|gg|sms|chd|cue|iso|m3u)$/;
const imageKey = path => stem(path).replace(/[ _.-]+(?:box[ _-]?art|cover|front|portada)$/,'').replace(formats,'');
const loose = name => name.replace(/(?:\s*[\[(](?:usa|europe|japan|world|pal|ntsc|u|e|j|!|rev[ ._-]*[\da-z.]+|v\d[\d.]*|[a-z]{2}(?:,\s*[a-z]{2})+)[\])])+$/i,'')
  .replace(/[\s_.-]+/g,' ').trim();

export function zipArt(list, name, count, archive='') {
  const images = list.filter(e => e.size>0 && e.size<=maxPicture && !(e.flags&65)
    && (e.method===undefined || e.method===0 || e.method===8) && !leaf(e.name).startsWith('._'));
  const target = stem(name);
  let art = images.find(e=>stem(e.name)===target);
  if (!art && count===1) {
    const titles = [leaf(target),stem(leaf(archive))].filter(Boolean);
    const unique = predicate => {
      const found = images.filter(e=>predicate(imageKey(leaf(e.name))));
      return found.length===1 ? found[0] : undefined;
    };
    art = unique(key=>titles.includes(key))
      ?? unique(key=>/^(cover|portada|front|folder|boxart|car[aá]tula)$/.test(key))
      ?? unique(key=>titles.some(t=>loose(t)===loose(key)));
  }
  if (!art) return;
  const {offset,crc,size} = art;
  return {name:art.name,offset,crc,size};
}

// Un índice por carpeta autorizada. Nunca cruzar bibliotecas ni asignar una
// coincidencia flexible cuando dos ediciones puedan compartir el mismo nombre.
function insert(map,key,value) {
  if (map.has(key) && map.get(key)!==value) map.set(key,null);
  else map.set(key,value);
}
function systemFolder(part) {
  if (/^(?:snes|super nintendo|nintendo - super nintendo entertainment system|snes9xgx)$/.test(part)) return 'snes';
  if (/^(nes|gb|gbc|gba|n64|ps1|genesis|saturn|sms|gg|arcade)$/.test(part)) return part;
}
export function attachCovers(games, records, ownerOf = game=>game) {
  const direct = new Map(), nearby = new Map(), shared = new Map();
  const counts = new Map(), owners = new Map();
  for (const r of records) {
    if (r.kind!=='art' || !r.size || r.size>maxPicture || leaf(r.path).startsWith('._')) continue;
    const path = clean(r.path);
    const parts = path.split('/');
    const key = imageKey(parts.pop());
    insert(direct,stem(path),r.path);
    const dir = directory(path);
    const owner = parts.findIndex(p=>boxFolder.test(p));
    const roots = owner<0 ? [dir] : [dir,parts.slice(0,owner).map(p=>p+'/').join('')];
    const system = parts.map(systemFolder).find(Boolean) ?? '';
    for (const value of new Set([key,loose(key)])) {
      if (!value) continue;
      for (const root of roots) insert(nearby,root+'|'+system+'|'+value,r.path);
      if (owner>=0) insert(shared,system+'|'+value,r.path);
    }
  }
  if (!direct.size) return;
  for (const game of games) counts.set(game.path,(counts.get(game.path)??0)+1);
  const lookup = games.map(game=>{
    const dir=clean(directory(game.path));
    const names = [];
    if (game.member) names.push(stem(leaf(game.member.name)));
    if (counts.get(game.path)===1) names.push(stem(leaf(game.path)));
    if (game.member?.crc!==undefined) names.push(game.member.crc.toString(16).padStart(8,'0'));
    const keys = new Set([...names,...names.map(loose)]);
    const owner = ownerOf(game);
    for (const key of keys) {
      for (const system of [game.system,'']) {
        insert(owners,dir+'|'+system+'|'+key,owner);
        insert(owners,'*|'+system+'|'+key,owner);
      }
    }
    return {game,dir,names,keys,owner};
  });
  for (const {game,dir,names,keys,owner} of lookup) {
    let chosen;
    for (const name of names) {
      chosen = direct.get(dir+name);
      if (chosen) break;
    }
    for (const key of keys) {
      if (chosen) break;
      for (const system of [game.system,'']) {
        const suffix='|'+system+'|'+key;
        if (owners.get(dir+suffix)===owner) chosen = nearby.get(dir+suffix);
        if (!chosen && owners.get('*'+suffix)===owner) chosen = shared.get(system+'|'+key);
        if (chosen) break;
      }
    }
    if (chosen) game.cover=chosen;
  }
}
