// 畫面與操作
import { ROWS, KEY, CAP, toList, trace } from './logic.js';
import { makeGame } from './game.js';

const SP = 30, CW = 80, ML = 40, TOP = 64, HDR = 34, BOT = 70;
const COL = ['#e63946','#1c7ed6','#2b9348','#f08c00','#9c36b5','#0c9a9a','#d6336c','#6b7a00','#8d5a2b','#4c6ef5'];
const SAMPLE_N = ['小明','阿華','美玲','志豪','雅婷','家豪','怡君','俊傑','淑芬','建宏'];
const SAMPLE_P = ['大獎','請喝飲料','洗碗','免費','買宵夜','唱一首歌','再抽一次','倒垃圾','買早餐','跑腿'];
const LAB = ['第一區　每人畫 0 到 3 條', '第二區　莊家區', '第三區　每人加 1 條'];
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
  note: '', busy: false, confirm: false,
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
const prizeLabel = i => {
  if (!S.meta) return '？';
  const j = (S.meta.prizeAt || [])[i];
  return j >= 0 ? (S.meta.prizes || [])[j] || '獎品' + (j + 1) : '沒中';
};
const lists = () => ({
  s1: toList(S.lines.s1), s3: toList(S.lines.s3),
  s2: toList(phase() === 'done' ? S.lines.s2 : S.secret)
});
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
  const ends = {}; rev.forEach(p => { ends[trace(L, p).end] = p; });
  for (let i = 0; i < n; i++) {
    const hit = i in ends, win = S.meta && (S.meta.prizeAt || [])[i] >= 0;
    o += `<rect x="${xOf(i) - 36}" y="${h - BOT + 18}" width="72" height="40" rx="10" fill="${hit ? COL[ends[i] % COL.length] : win ? '#966036' : 'var(--paper)'}" stroke="${win ? '#572A31' : 'var(--line)'}" stroke-width="${win ? 3 : 1}"/><text x="${xOf(i)}" y="${h - BOT + 43}" text-anchor="middle" font-size="14" font-weight="${win ? 900 : 400}" fill="${hit || win ? '#fff' : 'var(--soft)'}">${esc(cut(prizeLabel(i), 5))}</text>`;
  }
  svg.innerHTML = o;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  svg.querySelectorAll('polyline[data-path]').forEach(el => {
    const p = +el.dataset.path; if (!anim.has(p)) return; anim.delete(p);
    if (still || !el.getTotalLength) return;
    const len = el.getTotalLength();
    el.style.strokeDasharray = len; el.style.strokeDashoffset = len;
    el.getBoundingClientRect();
    el.style.transition = 'stroke-dashoffset 1.8s ease-in-out'; el.style.strokeDashoffset = 0;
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
    h += `<h2>${ph === 's1' ? '第一區' : '第三區'}</h2>
    <div class="turn"><span class="dot" style="background:${COL[seat]};width:34px;height:34px"></span><div><div class="small">你是</div><b>${esc(name(seat))}</b></div></div>
    <div class="count">已畫 ${mine} / ${cap} 條（可以不畫）</div>
    <p>點${ph === 's1' ? '第一區' : '第三區'}兩條直線之間加一條橫線，點自己的線可以擦掉。大家可以同時畫。</p>`;
  } else if (seat !== null && ph === 'join') {
    h += `<h2>${esc(name(seat))}，你加入了</h2><p>等莊家開始第一區。</p>
    <label for="myName">想改名字可以在這裡改</label><input id="myName" maxlength="12" value="${esc(S.myName || S.pnames?.[seat] || '')}" placeholder="${esc(name(seat))}">
    <div class="row"><button type="button" data-act="rename">改名字</button></div>`;
  }
  if (ph === 'done') {
    const L = lists(), rev = Object.keys(S.revealed || {}).map(Number).filter(p => p < n).sort((a, b) => a - b);
    h += `<h2>開獎</h2><p>點梯子上方的名字，一個一個揭曉，或一次全部打開。</p>
    <div class="row"><button type="button" class="main" data-act="all">全部揭曉</button></div>
    <ul class="res">${rev.map(p => `<li><span class="dot" style="background:${COL[p]}"></span><span>${esc(name(p))}</span><span>${esc(prizeLabel(trace(L, p).end))}</span></li>`).join('')}</ul>`;
  }
  h += `<div class="note" role="status">${esc(S.note)}</div>`;
  if (gm) {
    const joined = Object.keys(S.seats || {}).length;
    const next = { join: '開始第一區', s1: '進入第三區', s3: '開獎' }[ph];
    h += `<hr><h2>莊家控制</h2>
    <label for="lnk">遊戲連結</label><input id="lnk" readonly value="${esc(link())}">
    <div class="row"><button type="button" data-act="copy">複製連結</button></div>
    <p>已加入 ${joined} / ${n} 人</p>
    ${next ? `<div class="row"><button type="button" class="main" data-act="advance" ${S.busy ? 'disabled' : ''}>${next}</button></div>` : ''}
    ${ph !== 'done' ? `<p class="small">點第二區兩條直線之間加線，點已有的線擦掉。</p>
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

function render() { head(); panel(); draw(); }

function onRoom(v) {
  if (!v || !v.meta) { S.missing = true; S.meta = null; render(); return; }
  S.missing = false; S.meta = v.meta; S.seats = v.seats || {}; S.lines = v.lines || {}; S.revealed = v.revealed || {}; S.pnames = v.pnames || {};
  for (const k of Object.keys(S.revealed)) if (!seen.has(k)) { seen.add(k); anim.add(+k); }
  for (const k of [...seen]) if (!(k in S.revealed)) seen.delete(k);
  if (isGM() && !secretOn) {
    secretOn = true;
    fb.onValue(fb.ref(db, `secrets/${S.room}/s2`), s => { S.secret = s.val() || {}; draw(); });
  }
  render();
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
    if (pk && ph === 'done') { act(() => G.reveal(S.room, +pk.dataset.p)); return; }
    const svg = $('svg'), pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const { x, y } = pt.matrixTransform(svg.getScreenCTM().inverse());
    let k = -1; for (let i = 0; i < 3; i++) if (y >= secTop(i) + HDR && y < secTop(i) + HDR + ROWS[i] * SP) k = i;
    if (k < 0) return;
    const r = Math.floor((y - secTop(k) - HDR) / SP), g = Math.floor((x - ML) / CW);
    if (g < 0 || g >= n - 1) return;
    if (k === 1) {
      if (!isGM() || ph === 'done') return;
      act(async () => { const res = await G.gmToggle(S.room, g, r, n); if (RES[res]) S.note = RES[res]; });
      return;
    }
    if ((k === 0 && ph !== 's1') || (k === 2 && ph !== 's3')) return;
    if (seat === null) { S.note = '先選你的位子'; render(); return; }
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
  });

  $('panel').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const a = b.dataset.act, id = S.room, n = N();
    if (a !== 'again') S.confirm = false;
    if (a === 'create') act(async () => {
      const nid = await G.createRoom(S.uid, S.setup);
      history.replaceState(null, '', '?room=' + nid);
      S.room = nid; listen();
    });
    if (a === 'seat') act(async () => { const ok = await G.claimSeat(id, +b.dataset.c, S.uid, clean(S.myName)); if (!ok) S.note = '這個位子剛被別人選走了'; else S.myName = ''; });
    if (a === 'rename') { const seat = mySeat(); if (seat !== null) act(async () => { await G.setName(id, seat, clean(S.myName)); S.myName = ''; S.note = '名字改好了'; }); }
    if (a === 'advance') act(() => G.advance(id, phase(), S.secret));
    if (a === 's2rand') act(() => G.gmRandS2(id, n));
    if (a === 's2clear') act(() => G.gmClearS2(id));
    if (a === 's3rand') act(() => G.gmRandS3(id, n));
    if (a === 'all') act(() => G.revealAll(id, n));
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
  render();
  sdk.onAuthStateChanged(auth, u => {
    if (!u) return;
    S.uid = u.uid;
    if (S.room && !S.meta && !S.missing) listen();
    render();
  });
  sdk.signInAnonymously(auth).catch(e => { console.error(e); S.note = '登入 Firebase 失敗，請確認已開啟匿名登入'; render(); });
}
