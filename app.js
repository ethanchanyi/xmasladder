// 畫面與操作
import { ROWS, KEY, CAP, toList, trace, maxS2, endsOf } from './logic.js?v=7';
import { makeGame } from './game.js?v=7';

const SP = 30, CW = 80, ML = 40, TOP = 64, HDR = 34, BOT = 70;
const COL = ['#e63946','#1c7ed6','#2b9348','#f08c00','#9c36b5','#0c9a9a','#d6336c','#6b7a00','#8d5a2b','#4c6ef5'];
const SAMPLE_N = ['小明','阿華','美玲','志豪','雅婷','家豪','怡君','俊傑','淑芬','建宏'];
const SAMPLE_P = ['大獎','請喝飲料','洗碗','免費','買宵夜','唱一首歌','再抽一次','倒垃圾','買早餐','跑腿'];
const LAB = ['第一區　每人畫 0 到 3 條', '第二區　莊家區', '第三區　每人加 1 條'];
const DUR = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1500 : 7000; // 每條路線揭曉要幾毫秒
const RES = {
  touch: '會碰到旁邊的線，換個位置', pre: '這條是原本就有的線，不能移除', other: '這條是別人畫的線',
  error: '沒有存到，可能這一區已經結束了'
};

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const secTop = k => TOP + ROWS.slice(0, k).reduce((a, b) => a + HDR + b * SP, 0);
const yOf = (k, r) => secTop(k) + HDR + (r + 0.5) * SP;
const xOf = i => ML + i * CW;
const H = () => secTop(3) + BOT;
const cut = (s, m) => (s.length > m ? s.slice(0, m - 1) + '…' : s);

const S = {
  room: new URLSearchParams(location.search).get('room'),
  uid: null, meta: null, seats: {}, lines: {}, revealed: {}, secret: null, missing: false,
  note: '', busy: false, confirm: false, lockAsk: false, confirmed: {}, off: 0, reqs: {}, play: {}, first: true,
  pnames: {}, myName: '',
  setup: { n: 6, pc: 1, names: Array(10).fill(''), prizes: SAMPLE_P.slice() }
};
const anim = new Set(); const seen = new Set();
let G = null, fb = null, db = null, secretOn = false, listening = false;

const N = () => (S.meta ? S.meta.n : S.setup.n);
const names = () => (S.meta ? S.meta.names || [] : S.setup.names);
const name = i => (S.meta && S.pnames?.[i]) || names()[i] || '玩家' + (i + 1);
const clean = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 12);
const phase = () => (S.meta ? S.meta.phase : 'setup');
const isGM = () => !!(S.meta && S.uid && S.meta.owner === S.uid);
const mySeat = () => { for (const [c, u] of Object.entries(S.seats || {})) if (u === S.uid) return +c; return null; };
// 某人最後的獎項：萬一終點重複，先出發的人才算
const resultOf = p => { const { ends } = endsOf(lists(), N()); return ends[p] < 0 ? '終點重複，請找莊家' : prizeLabel(ends[p]); };
const prizeLabel = i => {
  if (!S.meta) return '？';
  const j = (S.meta.prizeAt || [])[i];
  return j >= 0 ? (S.meta.prizes || [])[j] || '獎品' + (j + 1) : '沒中';
};
// 莊家看得到完整第二區，玩家只看得到已經有人經過的線
const lists = () => ({
  s1: toList(S.lines.s1), s3: toList(S.lines.s3),
  s2: toList(isGM() ? S.secret : S.lines.s2)
});
const playing = p => S.play[p] && Date.now() < S.play[p];
const finished = () => Object.keys(S.revealed || {}).map(Number).filter(p => p < N() && !playing(p)).sort((a, b) => a - b);
const now = () => Date.now() + (S.off || 0);
const left = () => (S.meta && S.meta.deadline && (phase() === 's1' || phase() === 's3') ? Math.max(0, S.meta.deadline - now()) : null);
const timeUp = () => left() === 0;
const isLocked = (ph, seat) => !!(S.confirmed?.[ph]?.[seat]) || timeUp();
const TIMERS = [[0, '不限時'], [30, '30 秒'], [60, '1 分鐘'], [90, '1 分半'], [120, '2 分鐘'], [180, '3 分鐘'], [300, '5 分鐘']];
const link = () => location.origin + location.pathname + '?room=' + S.room;

function draw() {
  const svg = $('svg'), n = N(), W = n * CW, h = H(), ph = phase(), L = lists(), seat = mySeat();
  const showS2 = isGM() || ph === 'done';
  const active = ph === 's1' ? 0 : ph === 's3' ? 2 : -1;
  svg.setAttribute('viewBox', `0 0 ${W} ${h}`);
  svg.style.minWidth = n * 58 + 'px';
  let o = `<defs><pattern id="hatch" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="#572A31"/><rect width="8" height="16" fill="#966036"/></pattern></defs>`;
  for (let k = 0; k < 3; k++) {
    o += `<rect x="0" y="${secTop(k)}" width="${W}" height="${HDR + ROWS[k] * SP}" rx="10" fill="var(${k === 1 ? '--band2' : '--band'})" ${k === active ? 'stroke="#966036" stroke-width="4"' : ''}/>`;
  }
  for (let i = 0; i < n; i++) o += `<line x1="${xOf(i)}" y1="${TOP - 8}" x2="${xOf(i)}" y2="${h - BOT + 8}" stroke="var(--rail)" stroke-width="3" stroke-linecap="round"/>`;
  for (let k = 0; k < 3; k++) {
    const w = Math.min(W - 16, LAB[k].length * 15 + 28);
    o += `<rect x="${(W - w) / 2}" y="${secTop(k) + 6}" width="${w}" height="24" rx="12" fill="var(--paper)" stroke="var(--line)"/><text x="${W / 2}" y="${secTop(k) + 23}" text-anchor="middle" font-size="14" font-weight="700" fill="var(--ink)">${LAB[k]}</text>`;
  }
  for (let k = 0; k < 3; k++) {
    if (k === 1 && !showS2) continue;
    for (const l of L[KEY[k]]) {
      const y = yOf(k, l.r), mine = seat !== null && l.o === seat && k !== 1;
      const c = l.o < 0 ? (k === 1 ? '#966036' : 'var(--rail)') : COL[l.o % COL.length];
      o += `<line x1="${xOf(l.g)}" y1="${y}" x2="${xOf(l.g + 1)}" y2="${y}" stroke="${c}" stroke-width="${mine ? 7 : 5}" stroke-linecap="round"/>`;
    }
  }
  if (!showS2) {
    const y = secTop(1), hh = HDR + ROWS[1] * SP;
    o += `<rect x="0" y="${y}" width="${W}" height="${hh}" rx="10" fill="url(#hatch)"/><rect x="${W / 2 - 110}" y="${y + hh / 2 - 30}" width="220" height="60" rx="14" fill="#ffffff"/><text x="${W / 2}" y="${y + hh / 2 - 4}" text-anchor="middle" font-size="20" font-weight="900" fill="#572A31">莊家區</text><text x="${W / 2}" y="${y + hh / 2 + 18}" text-anchor="middle" font-size="13" fill="#966036">只有莊家看得到</text>`;
  }
  const rev = Object.keys(S.revealed || {}).map(Number).filter(p => p < n);
  for (const p of rev) {
    const t = trace(L, p); const pts = [[xOf(p), TOP - 8]];
    for (const s of t.steps) { const y = yOf(s.k, s.r); pts.push([xOf(s.from), y], [xOf(s.to), y]); }
    pts.push([xOf(t.end), h - BOT + 8]);
    o += `<polyline data-path="${p}" points="${pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="${COL[p % COL.length]}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round" opacity=".85"/>`;
  }
  const done = ph === 'done';
  for (let i = 0; i < n; i++) {
    const me = i === seat, taken = S.meta ? S.seats?.[i] != null : true;
    o += `<g ${done ? `class="pick" data-p="${i}" role="button" aria-label="揭曉 ${esc(name(i))}"` : ''} opacity="${taken || done ? 1 : 0.4}"><circle cx="${xOf(i)}" cy="22" r="${me ? 19 : 15}" fill="${COL[i % COL.length]}" ${me ? 'stroke="#966036" stroke-width="4"' : ''}/><text x="${xOf(i)}" y="27" text-anchor="middle" font-size="14" font-weight="900" fill="#fff">${i + 1}</text><text x="${xOf(i)}" y="${TOP - 14}" text-anchor="middle" font-size="14" font-weight="700" fill="var(--ink)">${esc(cut(name(i), 5))}</text></g>`;
  }
  const ends = {}; finished().forEach(p => { ends[trace(L, p).end] = p; });
  const suspense = rev.some(playing);
  for (let i = 0; i < n; i++) {
    const hit = i in ends, win = S.meta && (S.meta.prizeAt || [])[i] >= 0;
    o += `<rect class="${suspense && !hit ? 'pulse' : ''}" x="${xOf(i) - 36}" y="${h - BOT + 18}" width="72" height="40" rx="10" fill=""${hit ? COL[ends[i] % COL.length] : win ? '#966036' : 'var(--paper)'}" stroke="${win ? '#572A31' : 'var(--line)'}" stroke-width="${win ? 3 : 1}"/><text x="${xOf(i)}" y="${h - BOT + 43}" text-anchor="middle" font-size="14" font-weight="${win ? 900 : 400}" fill="${hit || win ? '#fff' : 'var(--soft)'}">${esc(cut(prizeLabel(i), 5))}</text>`;
  }
  svg.innerHTML = o;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  svg.querySelectorAll('polyline[data-path]').forEach(el => {
    const p = +el.dataset.path; if (!anim.has(p)) return; anim.delete(p);
    if (!el.getTotalLength) return;
    const len = el.getTotalLength();
    el.style.strokeDasharray = len; el.style.strokeDashoffset = len;
    el.getBoundingClientRect();
    el.style.transition = `stroke-dashoffset ${DUR}ms cubic-bezier(.5,0,.6,1)`; el.style.strokeDashoffset = 0;
  });
}

function head() {
  const ph = phase(), gm = isGM(), seat = mySeat();
  let m = '';
  if (!S.room) m = '設定玩家和獎品，建立一場遊戲';
  else if (S.missing) m = '找不到這場遊戲，請確認連結';
  else if (!S.meta) m = '讀取中';
  else if (ph === 'join') m = gm ? '把連結傳給大家，等大家選好位子' : seat !== null ? '等莊家開始第一區' : '選好你的位子，等莊家開始';
  else if (ph === 's1') m = '第一區：每人在自己的手機上畫 0 到 3 條橫線';
  else if (ph === 's3') m = '第三區：每人在已有的線上再加 1 條';
  else m = '點上方的名字，看每個人走到哪裡';
  if (gm && S.meta) m += '（你是莊家）';
  else if (seat !== null) m += `（你是 ${name(seat)}）`;
  $('msg').textContent = m;
}

function setupPanel() {
  const s = S.setup;
  return `<h2>建立遊戲</h2><p>建立的人就是莊家，只有你看得到第二區。</p>
  <label for="nSel">玩家人數</label><select id="nSel">${[...Array(9)].map((_, i) => `<option ${i + 2 === s.n ? 'selected' : ''}>${i + 2}</option>`).join('')}</select>
  <div class="grid"><span></span><label>玩家名字（可以留空，讓玩家加入時自己填）</label>
  ${[...Array(s.n)].map((_, i) => `<span class="dot" style="background:${COL[i]}"></span><input id="nm${i}" data-name="${i}" value="${esc(s.names[i])}" placeholder="例如 ${SAMPLE_N[i]}" maxlength="12" aria-label="玩家 ${i + 1} 名字">`).join('')}</div>
  <label for="pcSel" style="margin-top:12px">獎品數量</label><select id="pcSel">${[...Array(s.n)].map((_, i) => `<option ${i + 1 === s.pc ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>
  <div class="grid">${[...Array(s.pc)].map((_, j) => `<span class="small">${j + 1}</span><input id="pz${j}" data-prize="${j}" value="${esc(s.prizes[j])}" aria-label="獎品 ${j + 1}">`).join('')}</div>
  <p class="small">獎品會隨機放在梯子底下，其他格是沒中。預填的是範例，可以直接改。</p>
  <div class="note" role="status">${esc(S.note)}</div>
  <div class="row"><button type="button" class="main" data-act="create" ${S.busy || !S.uid ? 'disabled' : ''}>建立遊戲</button></div>`;
}

function panel() {
  const ph = phase(), gm = isGM(), seat = mySeat(), n = N();
  let h = '';
  if (!S.room) { $('panel').innerHTML = setupPanel(); return; }
  if (S.missing) { h = `<h2>找不到這場遊戲</h2><p>連結可能打錯了，或遊戲已經被刪除。</p><div class="row"><button type="button" data-act="home">建立新遊戲</button></div>`; $('panel').innerHTML = h; return; }
  if (!S.meta) { $('panel').innerHTML = '<h2>讀取中</h2>'; return; }
  if (seat === null && ph !== 'done') {
    const free = [...Array(n).keys()].filter(i => S.seats?.[i] == null);
    h += `<h2>加入遊戲</h2>${gm ? '<p>你是莊家，不玩的話不用加入。</p>' : ''}
    <label for="myName">你的名字</label><input id="myName" maxlength="12" value="${esc(S.myName)}" placeholder="不填就用位子上的名字">
    <p>再點一個位子加入：</p>
    <div class="row">${free.map(i => `<button type="button" data-act="seat" data-c="${i}"><span class="dot" style="background:${COL[i]};width:14px;height:14px"></span> ${i + 1} 號 ${esc(name(i))}</button>`).join('') || '<p>位子都滿了，你可以在旁邊看。</p>'}</div>`;
  } else if (seat !== null && (ph === 's1' || ph === 's3')) {
    const cap = CAP[ph], mine = toList(S.lines[ph]).filter(l => l.o === seat).length;
    const done1 = !!S.confirmed?.[ph]?.[seat];
    h += `<h2>${ph === 's1' ? '第一區' : '第三區'}</h2>
    <div class="turn"><span class="dot" style="background:${COL[seat]};width:34px;height:34px"></span><div><div class="small">你是</div><b>${esc(name(seat))}</b></div></div>
    <div class="count">已畫 ${mine} / ${cap} 條（可以不畫）</div>`;
    if (done1) h += `<p class="ok">你已經確認了，線不能再改。等莊家進入下一步。</p>`;
    else if (timeUp()) h += `<p class="ok">時間到了，線不能再改。等莊家進入下一步。</p>`;
    else h += `<p>點${ph === 's1' ? '第一區' : '第三區'}兩條直線之間加一條橫線，點自己的線可以擦掉。畫好就按確認。</p>
    <div class="row"><button type="button" class="main" data-act="lock">${S.lockAsk ? '再按一次，確認後不能再改' : '確認，不再改線'}</button></div>`;
  } else if (seat !== null && ph === 'join') {
    h += `<h2>${esc(name(seat))}，你加入了</h2><p>等莊家開始第一區。</p>
    <label for="myName">想改名字可以在這裡改</label><input id="myName" maxlength="12" value="${esc(S.myName || S.pnames?.[seat] || '')}" placeholder="${esc(name(seat))}">
    <div class="row"><button type="button" data-act="rename">改名字</button></div>`;
  }
  if (ph === 'done') {
    const L = lists(), fin = finished();
    const now1 = Object.keys(S.revealed || {}).map(Number).filter(playing);
    const waiting = Object.keys(S.reqs || {}).map(Number).filter(p => !S.revealed?.[p]);
    h += `<h2>開獎</h2><p>點梯子上方的名字，一個一個揭曉，或一次全部打開。第二區只會顯示有人經過的線。</p>
    <div class="row"><button type="button" class="main" data-act="all">全部揭曉</button></div>
    ${now1.length ? `<p class="ok">揭曉中：${now1.map(p => esc(name(p))).join('、')}……</p>` : ''}
    ${waiting.length ? `<p class="small">等莊家揭曉：${waiting.map(p => esc(name(p))).join('、')}</p>` : ''}
    <ul class="res">${fin.map(p => `<li><span class="dot" style="background:${COL[p]}"></span><span>${esc(name(p))}</span><span>${esc(resultOf(p))}</span></li>`).join('')}</ul>`;
  }
  h += `<div class="note" role="status">${esc(S.note)}</div>`;
  if (gm) {
    const joined = Object.keys(S.seats || {}).length;
    const next = { join: '開始第一區', s1: '進入第三區', s3: '開獎' }[ph];
    const chk = endsOf(lists(), n);
    if (chk.dup.length) h += `<p class="note">注意：梯子的終點有重複（${chk.dup.map(p => esc(name(p))).join('、')}），依規則先出發的人算數。請回報這個問題。</p>`;
    h += `<hr><h2>莊家控制</h2>
    <label for="lnk">遊戲連結</label><input id="lnk" readonly value="${esc(link())}">
    <div class="row"><button type="button" data-act="copy">複製連結</button></div>
    ${roster(ph, n)}
    <label for="tSel">每一區的畫線時間</label><select id="tSel" ${ph === 's1' || ph === 's3' ? '' : ''}>${TIMERS.map(([v, t]) => `<option value="${v}" ${(+(S.meta.timer || 0)) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <p class="small">開始第一區和進入第三區時會開始倒數，時間到大家就不能再改線。</p>
    ${next ? `<div class="row"><button type="button" class="main" data-act="advance" ${S.busy ? 'disabled' : ''}>${next}</button></div>` : ''}
    ${ph !== 'done' ? `<p class="small">點第二區兩條直線之間加線，點已有的線擦掉。第二區最多 ${maxS2(n)} 條，第三區預設 ${Math.max(0, n - 4)} 條。</p>
    <div class="row"><button type="button" data-act="s2rand">隨機重畫第二區</button><button type="button" data-act="s2clear">清空第二區</button></div>
    <div class="row"><button type="button" data-act="s3rand" ${ph === 'join' || ph === 's1' ? '' : 'disabled'}>重新隨機第三區的預設線</button></div>` : ''}
    <hr><h2>重來</h2>
    <p class="small">重新開始會清掉所有畫好的線和開獎結果，玩家位子保留。開新遊戲會換一個新房號，要重新傳連結。</p>
    <div class="row"><button type="button" data-act="again" ${S.busy ? 'disabled' : ''}>${S.confirm ? '再按一次確定重新開始' : ph === 'done' ? '同樣的人再玩一局' : '重新開始這局'}</button><button type="button" data-act="home">開新遊戲</button></div>`;
  } else {
    h += `<div class="row"><button type="button" data-act="home">我也要開一場新遊戲</button></div>`;
  }
  // 別人加入時畫面會更新，保留正在打字的欄位
  const f = document.activeElement, fid = f && f.id, ss = f && f.selectionStart;
  $('panel').innerHTML = h;
  if (fid && $(fid)) { $(fid).focus(); try { $(fid).setSelectionRange(ss, ss); } catch (e) {} }
}

// 莊家看到的玩家名單：誰加入了、誰確認了
function roster(ph, n) {
  const ids = [...Array(n).keys()].filter(i => S.seats?.[i] != null);
  const drawing = ph === 's1' || ph === 's3';
  const conf = ids.filter(i => S.confirmed?.[ph]?.[i]).length;
  let top = `已加入 ${ids.length} / ${n} 人`;
  if (drawing) top += `，已確認 ${conf} / ${ids.length} 人`;
  const rows = ids.map(i => {
    let st = '已加入';
    if (drawing) {
      const c = toList(S.lines[ph]).filter(l => l.o === i).length;
      st = S.confirmed?.[ph]?.[i] ? '<b class="ok">已確認</b>' : timeUp() ? '時間到' : `畫線中（${c} 條）`;
    }
    return `<li><span class="dot" style="background:${COL[i]}"></span><span>${esc(name(i))}</span><span>${st}</span></li>`;
  }).join('');
  const all = drawing && ids.length && conf === ids.length ? '<p class="ok">大家都確認了，可以進入下一步。</p>' : '';
  return `<p>${top}</p>${rows ? `<ul class="res">${rows}</ul>` : ''}${all}`;
}

// 倒數計時
function tick() {
  let el = $('timer');
  if (!el) { el = document.createElement('p'); el.id = 'timer'; $('msg').after(el); }
  const l = left();
  if (l === null) { el.textContent = ''; el.hidden = true; return; }
  el.hidden = false;
  const s = Math.ceil(l / 1000);
  el.textContent = s > 0 ? `剩下 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '時間到';
  el.classList.toggle('urgent', s <= 10);
  if (s === 0 && !S.wasUp) { S.wasUp = true; render(); }
  if (s > 0) S.wasUp = false;
}
setInterval(() => {
  if (!S.meta) return;
  tick();
  for (const [p, end] of Object.entries(S.play)) if (end && Date.now() >= end) { S.play[p] = 0; render(); celebrate(+p); }
}, 250);

// 抽到獎品 1（大獎）時跳出視窗和煙火，每台裝置都會看到
function celebrate(p) {
  const end = trace(lists(), p).end, j = (S.meta.prizeAt || [])[end];
  if (j !== 0) return;
  $('winText').textContent = `${name(p)} 抽中了${(S.meta.prizes || [])[0] || '大獎'}！`;
  $('win').hidden = false;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) fireworks();
}

function fireworks() {
  const c = $('fx'), x = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight; c.hidden = false;
  const cols = ['#966036', '#f2c14e', '#e63946', '#ffffff', '#4c6ef5', '#2b9348'];
  let parts = [], t0 = performance.now(), last = 0;
  const burst = () => {
    const cx = c.width * (0.2 + Math.random() * 0.6), cy = c.height * (0.15 + Math.random() * 0.35), col = cols[Math.floor(Math.random() * cols.length)];
    for (let i = 0; i < 70; i++) { const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 4; parts.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, col }); }
  };
  const step = ts => {
    if (ts - last > 380 && ts - t0 < 3500) { burst(); last = ts; }
    x.clearRect(0, 0, c.width, c.height);
    parts = parts.filter(q => q.life > 0);
    for (const q of parts) { q.x += q.vx; q.y += q.vy; q.vy += 0.06; q.vx *= 0.985; q.life -= 0.012; x.globalAlpha = Math.max(0, q.life); x.fillStyle = q.col; x.beginPath(); x.arc(q.x, q.y, 2.6, 0, 7); x.fill(); }
    if (ts - t0 < 5500) requestAnimationFrame(step); else { c.hidden = true; x.clearRect(0, 0, c.width, c.height); }
  };
  requestAnimationFrame(step);
}

// 莊家的裝置依序處理揭曉請求，一次一個，讓每條路線慢慢跑完
let pumping = false;
async function pump() {
  if (!isGM() || pumping || phase() !== 'done' || S.secret === null) return;
  const next = Object.keys(S.reqs || {}).map(Number).filter(p => !S.revealed?.[p]).sort((a, b) => a - b)[0];
  if (next === undefined) return;
  pumping = true;
  try { await G.revealPath(S.room, next, S.lines, S.secret); await new Promise(r => setTimeout(r, DUR + 1200)); }
  catch (e) { console.error(e); }
  pumping = false; pump();
}

function render() { head(); panel(); draw(); tick(); }

function onRoom(v) {
  if (!v || !v.meta) { S.missing = true; S.meta = null; render(); return; }
  S.missing = false; S.meta = v.meta; S.seats = v.seats || {}; S.lines = v.lines || {}; S.revealed = v.revealed || {}; S.pnames = v.pnames || {}; S.confirmed = v.confirmed || {};
  S.reqs = v.revealReq || {};
  for (const k of Object.keys(S.revealed)) if (!seen.has(k)) { seen.add(k); if (!S.first) { anim.add(+k); S.play[k] = Date.now() + DUR; } }
  S.first = false;
  for (const k of [...seen]) if (!(k in S.revealed)) { seen.delete(k); delete S.play[k]; }
  if (isGM() && !secretOn) {
    secretOn = true;
    fb.onValue(fb.ref(db, `secrets/${S.room}/s2`), s => { S.secret = s.val() || {}; draw(); pump(); });
  }
  render();
  pump();
}

function listen() {
  if (listening) return; listening = true;
  fb.onValue(fb.ref(db, 'rooms/' + S.room), s => onRoom(s.val()), () => { S.missing = true; render(); });
}

async function act(fn) {
  S.busy = true; S.note = '';
  try { await fn(); } catch (e) { console.error(e); S.note = RES.error; }
  S.busy = false; render();
}

function bind() {
  $('svg').addEventListener('click', e => {
    if (!S.meta) return;
    const ph = phase(), n = N(), seat = mySeat();
    const pk = e.target.closest('[data-p]');
    if (pk && ph === 'done') { const p = +pk.dataset.p; if (!S.revealed?.[p]) act(() => G.requestReveal(S.room, [p])); return; }
    const svg = $('svg'), pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const { x, y } = pt.matrixTransform(svg.getScreenCTM().inverse());
    let k = -1; for (let i = 0; i < 3; i++) if (y >= secTop(i) + HDR && y < secTop(i) + HDR + ROWS[i] * SP) k = i;
    if (k < 0) return;
    const r = Math.floor((y - secTop(k) - HDR) / SP), g = Math.floor((x - ML) / CW);
    if (g < 0 || g >= n - 1) return;
    if (k === 1) {
      if (!isGM() || ph === 'done') return;
      act(async () => { const res = await G.gmToggle(S.room, g, r, n); if (res === 'max') S.note = `第二區最多 ${maxS2(n)} 條（人數減 2），先擦掉一條再加`; else if (RES[res]) S.note = RES[res]; });
      return;
    }
    if ((k === 0 && ph !== 's1') || (k === 2 && ph !== 's3')) return;
    if (seat === null) { S.note = '先選你的位子'; render(); return; }
    if (isLocked(ph, seat)) { S.note = S.confirmed?.[ph]?.[seat] ? '你已經確認了，線不能再改' : '時間到了，線不能再改'; render(); return; }
    act(async () => {
      const res = await G.place(S.room, KEY[k], g, r, seat, n);
      if (res === 'cap') S.note = k === 0 ? '每人最多畫 3 條，點自己的線可以擦掉' : '每人只能加 1 條，點自己的線可以擦掉';
      else if (RES[res]) S.note = RES[res];
    });
  });

  $('panel').addEventListener('input', e => {
    const t = e.target, s = S.setup;
    if (t.dataset.name != null) s.names[+t.dataset.name] = t.value.trim();
    if (t.dataset.prize != null) s.prizes[+t.dataset.prize] = t.value.trim();
    if (t.dataset.name != null) draw();
    if (t.id === 'myName') S.myName = t.value;
  });
  $('panel').addEventListener('change', e => {
    const s = S.setup;
    if (e.target.id === 'nSel') { s.n = +e.target.value; s.pc = Math.min(s.pc, s.n); render(); }
    if (e.target.id === 'pcSel') { s.pc = +e.target.value; render(); }
    if (e.target.id === 'tSel' && isGM()) act(() => G.setTimer(S.room, +e.target.value));
  });

  $('panel').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const a = b.dataset.act, id = S.room, n = N();
    if (a !== 'again') S.confirm = false;
    if (a !== 'lock') S.lockAsk = false;
    if (a === 'create') act(async () => {
      const nid = await G.createRoom(S.uid, S.setup);
      history.replaceState(null, '', '?room=' + nid);
      S.room = nid; listen();
    });
    if (a === 'seat') act(async () => { const ok = await G.claimSeat(id, +b.dataset.c, S.uid, clean(S.myName)); if (!ok) S.note = '這個位子剛被別人選走了'; else S.myName = ''; });
    if (a === 'rename') { const seat = mySeat(); if (seat !== null) act(async () => { await G.setName(id, seat, clean(S.myName)); S.myName = ''; S.note = '名字改好了'; }); }
    if (a === 'closeWin') { $('win').hidden = true; return; }
    if (a === 'advance') {
      const t = +(S.meta.timer || 0), ph = phase();
      const dl = t && (ph === 'join' || ph === 's1') ? now() + t * 1000 : null;
      act(() => G.advance(id, ph, S.secret, dl));
    }
    if (a === 'lock') {
      const seat = mySeat(), ph = phase();
      if (seat === null || isLocked(ph, seat)) return;
      if (!S.lockAsk) { S.lockAsk = true; render(); return; }
      S.lockAsk = false; act(() => G.confirmLines(id, ph, seat));
    }
    if (a === 's2rand') act(() => G.gmRandS2(id, n));
    if (a === 's2clear') act(() => G.gmClearS2(id));
    if (a === 's3rand') act(() => G.gmRandS3(id, n));
    if (a === 'all') { const ps = [...Array(n).keys()].filter(p => !S.revealed?.[p]); if (ps.length) act(() => G.requestReveal(id, ps)); }
    if (a === 'again') {
      if (phase() !== 'done' && !S.confirm) { S.confirm = true; render(); return; }
      S.confirm = false; act(() => G.again(id, S.meta));
    }
    if (a === 'copy') {
      navigator.clipboard?.writeText(link()).then(() => { S.note = '連結已複製'; render(); }, () => { $('lnk').select(); S.note = '請手動複製上面的連結'; render(); });
    }
    if (a === 'home') { location.href = location.pathname; }
  });
}

export function start(sdk) {
  fb = sdk;
  const cfg = sdk.config || {};
  bind();
  $('winClose').addEventListener('click', () => { $('win').hidden = true; });
  if (!cfg.apiKey || cfg.apiKey.startsWith('填') || !cfg.databaseURL) {
    $('msg').textContent = '還沒設定 Firebase';
    $('panel').innerHTML = '<h2>還沒設定 Firebase</h2><p>請照設定步驟，把 Firebase 的設定貼進 config.js。</p>';
    draw();
    return;
  }
  const app = sdk.initializeApp(cfg);
  const auth = sdk.getAuth(app);
  db = sdk.getDatabase(app);
  if (cfg.emulator) { sdk.connectAuthEmulator(auth, cfg.emulator.auth, { disableWarnings: true }); sdk.connectDatabaseEmulator(db, cfg.emulator.host, cfg.emulator.port); }
  G = makeGame({ db, ref: sdk.ref, set: sdk.set, update: sdk.update, runTransaction: sdk.runTransaction });
  sdk.onValue(sdk.ref(db, '.info/serverTimeOffset'), s => { S.off = s.val() || 0; });
  render();
  sdk.onAuthStateChanged(auth, u => {
    if (!u) return;
    S.uid = u.uid;
    if (S.room && !S.meta && !S.missing) listen();
    render();
  });
  sdk.signInAnonymously(auth).catch(e => { console.error(e); S.note = '登入 Firebase 失敗，請確認已開啟匿名登入'; render(); });
}
