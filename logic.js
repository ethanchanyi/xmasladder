// 純邏輯：不碰畫面也不碰 Firebase
export const ROWS = [10, 8, 8];
export const KEY = ['s1', 's2', 's3'];
export const CAP = { s1: 3, s3: 1 };

// 線存成 { "g_r": 擁有者座位 }，-1 代表預設線或莊家線
export function toList(map) {
  return Object.entries(map || {}).map(([k, o]) => {
    const [g, r] = k.split('_').map(Number);
    return { g, r, o: Number(o) };
  });
}

export function canAdd(list, g, r, n, rows) {
  if (g < 0 || g >= n - 1 || r < 0 || r >= rows) return false;
  return !list.some(l => l.r === r && Math.abs(l.g - g) <= 1);
}

// 每區線數上限：第二區 = 人數 − 2，第三區預設線 = 人數 − 4，最少 0
export const maxS2 = n => Math.max(0, n - 2);
export const maxS3 = n => Math.max(0, n - 4);

// 隨機畫 max 條不相碰的線
export function randomMap(n, rows, max) {
  const list = [];
  const slots = shuffle([...Array(rows * Math.max(0, n - 1)).keys()]).map(i => ({ g: i % (n - 1), r: Math.floor(i / (n - 1)) }));
  for (const s of slots) {
    if (list.length >= max) break;
    if (canAdd(list, s.g, s.r, n, rows)) list.push({ g: s.g, r: s.r, o: -1 });
  }
  const map = {};
  for (const l of list) map[l.g + '_' + l.r] = -1;
  return map;
}

// 玩家在第一區或第三區點一下：加線或擦掉自己的線
export function applyPlace(cur, key, g, r, seat, n) {
  const map = { ...(cur || {}) };
  const k = g + '_' + r;
  const rows = ROWS[KEY.indexOf(key)];
  if (k in map) {
    if (Number(map[k]) === seat) { delete map[k]; return { next: map, res: 'removed' }; }
    return { res: Number(map[k]) < 0 ? 'pre' : 'other' };
  }
  const list = toList(map);
  if (list.filter(l => l.o === seat).length >= CAP[key]) return { res: 'cap' };
  if (!canAdd(list, g, r, n, rows)) return { res: 'touch' };
  map[k] = seat;
  return { next: map, res: 'added' };
}

// 莊家在第二區點一下：加線或擦線
export function applyToggle(cur, g, r, n) {
  const map = { ...(cur || {}) };
  const k = g + '_' + r;
  if (k in map) { delete map[k]; return { next: map, res: 'removed' }; }
  if (Object.keys(map).length >= maxS2(n)) return { res: 'max' };
  if (!canAdd(toList(map), g, r, n, ROWS[1])) return { res: 'touch' };
  map[k] = -1;
  return { next: map, res: 'added' };
}

// 從上往下走完三區，回傳終點和每一次轉彎
export function trace(lists, p) {
  const steps = [];
  for (let k = 0; k < 3; k++) for (let r = 0; r < ROWS[k]; r++) {
    const row = (lists[KEY[k]] || []).filter(l => l.r === r);
    if (row.some(l => l.g === p)) { steps.push({ k, r, from: p, to: p + 1 }); p++; }
    else if (row.some(l => l.g === p - 1)) { steps.push({ k, r, from: p, to: p - 1 }); p--; }
  }
  return { end: p, steps };
}

// 檢查每個出發點都走到不同的終點（正常的梯子一定是一對一）
// 萬一重複，先出發（號碼小）的人算數，後面的人記為重複
export function endsOf(lists, n) {
  const ends = [], taken = new Set(), dup = [];
  for (let p = 0; p < n; p++) {
    const e = trace(lists, p).end;
    if (taken.has(e)) { ends.push(-1); dup.push(p); } else { ends.push(e); taken.add(e); }
  }
  return { ends, dup };
}

// 獎品隨機放在底部，-1 代表沒中
export function shuffledPrizeAt(n, pc) {
  const idx = shuffle([...Array(n).keys()]);
  const at = Array(n).fill(-1);
  idx.slice(0, Math.min(pc, n)).forEach((c, j) => { at[c] = j; });
  return at;
}

export function makeId() {
  const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
