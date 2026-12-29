// 所有讀寫 Firebase 的動作
import { ROWS, maxS2, maxS3, randomMap, applyPlace, applyToggle, shuffledPrizeAt, makeId, toList, trace } from './logic.js?v=7';

export function makeGame(fb) {
  const { db, ref, set, update, runTransaction } = fb;
  const room = id => ref(db, 'rooms/' + id);
  const at = (id, p) => ref(db, `rooms/${id}/${p}`);
  const secret = id => ref(db, `secrets/${id}/s2`);

  async function createRoom(uid, setup) {
    const n = setup.n, pc = Math.max(1, Math.min(setup.pc, n));
    for (let t = 0; t < 6; t++) {
      const id = makeId();
      const meta = {
        owner: uid, n, pc, phase: 'join', created: Date.now(),
        names: setup.names.slice(0, n).map((s, i) => s || '玩家' + (i + 1)),
        prizes: setup.prizes.slice(0, pc).map((s, j) => s || '獎品' + (j + 1)),
        prizeAt: shuffledPrizeAt(n, pc)
      };
      try { await set(at(id, 'meta'), meta); } catch (e) { continue; } // 房號被用過就換一個
      await set(at(id, 'lines/s3'), randomMap(n, ROWS[2], maxS3(n)));
      await set(secret(id), randomMap(n, ROWS[1], maxS2(n)));
      return id;
    }
    throw new Error('建立房間失敗');
  }

  async function claimSeat(id, col, uid, pname) {
    const r = await runTransaction(at(id, 'seats/' + col), cur => (cur ? undefined : uid));
    if (r.committed && pname) await set(at(id, 'pnames/' + col), pname);
    return r.committed;
  }

  // 玩家自己改名字，只能改自己位子的名字
  const setName = (id, col, pname) => set(at(id, 'pnames/' + col), pname || null);

  async function place(id, key, g, r, seat, n) {
    let res = 'error';
    await runTransaction(at(id, 'lines/' + key), cur => {
      const o = applyPlace(cur, key, g, r, seat, n);
      res = o.res;
      return o.next === undefined ? undefined : o.next;
    });
    return res;
  }

  async function gmToggle(id, g, r, n) {
    let res = 'error';
    await runTransaction(secret(id), cur => {
      const o = applyToggle(cur, g, r, n);
      res = o.res;
      return o.next === undefined ? undefined : o.next;
    });
    return res;
  }

  const gmRandS2 = (id, n) => set(secret(id), randomMap(n, ROWS[1], maxS2(n)));
  const gmClearS2 = id => set(secret(id), null);
  const gmRandS3 = (id, n) => set(at(id, 'lines/s3'), randomMap(n, ROWS[2], maxS3(n)));

  // join → s1 → s3 → done。開獎時才把第二區抄到大家看得到的地方
  // deadline 是畫線倒數結束的時間（伺服器時間），沒設定就是不限時
  async function advance(id, phase, secretMap, deadline) {
    if (phase === 'join') return update(room(id), { 'meta/phase': 's1', 'meta/deadline': deadline || null });
    if (phase === 's1') return update(room(id), { 'meta/phase': 's3', 'meta/deadline': deadline || null });
    if (phase === 's3') return update(room(id), { 'meta/phase': 'done', 'meta/deadline': null });
  }

  const setTimer = (id, sec) => set(at(id, 'meta/timer'), sec || null);
  const confirmLines = (id, phase, seat) => set(at(id, `confirmed/${phase}/${seat}`), true);

  // 玩家點名字只是請莊家揭曉，真正揭曉由莊家的裝置做
  const requestReveal = (id, ps) => update(at(id, 'revealReq'), Object.fromEntries(ps.map(p => [p, true])));

  // 莊家揭曉一個人：只把這條路線經過的第二區橫線公開，其他的繼續藏著
  function revealPath(id, p, lines, secretMap) {
    const full = { s1: toList(lines.s1), s2: toList(secretMap), s3: toList(lines.s3) };
    const u = { ['revealed/' + p]: true, ['revealReq/' + p]: null };
    for (const s of trace(full, p).steps) if (s.k === 1) u[`lines/s2/${Math.min(s.from, s.to)}_${s.r}`] = -1;
    return update(room(id), u);
  }

  async function again(id, meta) {
    await update(room(id), {
      'meta/phase': 'join',
      'meta/prizeAt': shuffledPrizeAt(meta.n, meta.pc),
      'lines/s1': null, 'lines/s2': null,
      'lines/s3': randomMap(meta.n, ROWS[2], maxS3(meta.n)),
      'meta/deadline': null,
      revealed: null, revealReq: null, confirmed: null
    });
    await set(secret(id), randomMap(meta.n, ROWS[1], maxS2(meta.n)));
  }

  return { createRoom, claimSeat, setName, setTimer, confirmLines, place, gmToggle, gmRandS2, gmClearS2, gmRandS3, advance, requestReveal, revealPath, again };
}
