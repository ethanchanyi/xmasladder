// 所有讀寫 Firebase 的動作
import { ROWS, randomMap, applyPlace, applyToggle, shuffledPrizeAt, makeId } from './logic.js';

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
      await set(at(id, 'lines/s3'), randomMap(n, ROWS[2], 0.28));
      await set(secret(id), randomMap(n, ROWS[1], 0.45));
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

  const gmRandS2 = (id, n) => set(secret(id), randomMap(n, ROWS[1], 0.45));
  const gmClearS2 = id => set(secret(id), null);
  const gmRandS3 = (id, n) => set(at(id, 'lines/s3'), randomMap(n, ROWS[2], 0.28));

  // join → s1 → s3 → done。開獎時才把第二區抄到大家看得到的地方
  async function advance(id, phase, secretMap) {
    if (phase === 'join') return set(at(id, 'meta/phase'), 's1');
    if (phase === 's1') return set(at(id, 'meta/phase'), 's3');
    if (phase === 's3') return update(room(id), { 'lines/s2': secretMap || null, 'meta/phase': 'done' });
  }

  const reveal = (id, p) => set(at(id, 'revealed/' + p), true);
  const revealAll = (id, n) => update(at(id, 'revealed'), Object.fromEntries([...Array(n).keys()].map(p => [p, true])));

  async function again(id, meta) {
    await update(room(id), {
      'meta/phase': 'join',
      'meta/prizeAt': shuffledPrizeAt(meta.n, meta.pc),
      'lines/s1': null, 'lines/s2': null,
      'lines/s3': randomMap(meta.n, ROWS[2], 0.28),
      revealed: null
    });
    await set(secret(id), randomMap(meta.n, ROWS[1], 0.45));
  }

  return { createRoom, claimSeat, setName, place, gmToggle, gmRandS2, gmClearS2, gmRandS3, advance, reveal, revealAll, again };
}
