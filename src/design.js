/* 재설계 — 릴레이 개수는 그대로 두고 전기 회로를 새로 짜기
   · 줄 식(접점 → 출력) ↔ 도면(세로 줄 cols/links): 시뮬레이터 · 도면 그리기 · 배선 연습이 그대로 씀
   · 모범 재설계: 단계 릴레이(스텝) 방식 + 설계 순서 설명
   · 설계 검사: 릴레이 수 · 트레이너 접점 수 · 동작(기본 2회 / 응용)
   브라우저와 Node 테스트에서 같이 씀 */
(function (root) {
'use strict';
const NODE = typeof module !== 'undefined' && module.exports && typeof require !== 'undefined';
const E = NODE ? require('./engine.js') : root.HSIM;
const WIRE = NODE ? require('./wire.js') : root.HSIM.WIRE;
const H = E.H, ELH = E.ELH;
const num = s => parseInt(String(s).replace(/\D+/g, ''), 10) || 0;
const byNum = (a, b) => num(a) - num(b) || (a < b ? -1 : a > b ? 1 : 0);
const DIGIT_BAT = { 0: 1, 1: 1, 2: 0, 3: 1, 4: 0, 5: 0, 6: 1, 7: 1, 8: 1, 9: 0 };   // 영 일 이 삼 사 오 육 칠 팔 구
const DIGIT_L = { 1: 1, 7: 1, 8: 1 };   // ㄹ 받침 (→ '로')
function lastSound(w) {
  const ch = w[w.length - 1], c = w.charCodeAt(w.length - 1);
  if (c >= 0xAC00 && c <= 0xD7A3) { const j = (c - 0xAC00) % 28; return { bat: j !== 0, l: j === 8 }; }
  if (/\d/.test(ch)) return { bat: !!DIGIT_BAT[ch], l: !!DIGIT_L[ch] };
  if (/[LMNRlmnr]/.test(ch)) return { bat: true, l: /[Ll]/.test(ch) };
  return { bat: false, l: false };
}
const josa = (w, a, b) => w + (lastSound(w).bat ? a : b);
const jp = (w, a, b) => (lastSound(w).bat ? a : b);   // 조사만 (괄호 뒤에 붙일 때)
const ro = w => { const s = lastSound(w); return w + (s.bat && !s.l ? '으로' : '로'); };

/* ======================================================================
   토큰
   접점: PB1 · K3 · /K3 · LS2 · /LS2 · S1 · T1 · /T1 · C1 · /C1     구조: ( | )
   출력: K1(릴레이 코일) · Y1(솔레노이드) · T1(타이머 코일) · C1(카운터 입력) · C1R(카운터 리셋)
   ====================================================================== */
function contactOf(tok) {
  const b = tok[0] === '/', n = b ? tok.slice(1) : tok;
  if (/^PB\d+$/.test(n)) return b ? { err: josa(n, '은', '는') + ' a접점(누르면 닫힘)으로만 써요' } : { kind: 'pb', name: n };
  if (/^K\d+$/.test(n)) return { kind: b ? 'nc' : 'no', name: n };
  if (/^LS\d+$/.test(n)) return { kind: b ? 'lsnc' : 'lsno', name: n };
  if (/^S\d+$/.test(n)) return b ? { err: n + ' 근접센서는 b접점이 없어요' } : { kind: 'sen', name: n };
  if (/^[TC]\d+$/.test(n)) return { kind: b ? 'nc' : 'no', name: n };
  return { err: '모르는 기호 ' + tok };
}
function loadOf(tok) {
  if (/^K\d+$/.test(tok)) return { kind: 'coil', name: tok };
  if (/^Y\d+$/.test(tok)) return { kind: 'sol', name: tok };
  if (/^T\d+$/.test(tok)) return { kind: 'tmr', name: tok };
  if (/^C\d+R$/.test(tok)) return { kind: 'crst', name: tok.slice(0, -1) };
  if (/^C\d+$/.test(tok)) return { kind: 'cnt', name: tok };
  return null;
}
const isB = t => t[0] === '/';
const tokName = t => (t[0] === '/' ? t.slice(1) : t);
function loadLabel(tok) {
  const l = loadOf(tok); if (!l) return tok;
  return l.kind === 'coil' ? tok + ' 코일' : l.kind === 'sol' ? tok + ' 솔레노이드' : l.kind === 'tmr' ? '타이머 ' + tok : l.kind === 'cnt' ? '카운터 ' + tok + ' 입력' : '카운터 ' + l.name + ' 리셋';
}

/* ---------- 식 읽기: 직렬이 병렬(‖)보다 먼저 묶임 ---------- */
function DesignError(msg, at) { const e = new Error(msg); e.design = true; e.at = at; return e; }
function parseTokens(tokens) {
  let i = 0;
  function expr() {
    const brs = [series()];
    while (tokens[i] === '|') { i++; brs.push(series()); }
    return brs.length > 1 ? { p: brs } : brs[0];
  }
  function series() {
    const items = [];
    while (i < tokens.length && tokens[i] !== '|' && tokens[i] !== ')') {
      const t = tokens[i];
      if (t === '(') {
        const at = i; i++;
        const e = expr();
        if (tokens[i] !== ')') throw DesignError('여는 괄호 ( 를 닫지 않았어요', at);
        i++; items.push(e);
      } else {
        const c = contactOf(t); if (c.err) throw DesignError(c.err, i);
        items.push(c); i++;
      }
    }
    if (!items.length) {
      const prev = tokens[i - 1], next = tokens[i];
      throw DesignError(prev === '|' || next === '|' ? '‖ 앞이나 뒤에 접점이 없어요' : prev === '(' && next === ')' ? '빈 괄호 ( ) 가 있어요' : '접점이 없어요', i);
    }
    return items.length > 1 ? { s: items } : items[0];
  }
  if (!tokens || !tokens.length) throw DesignError('접점이 없어요', 0);
  const e = expr();
  if (i < tokens.length) throw DesignError('닫는 괄호 ) 가 남아요', i);
  return norm(e);
}
function norm(n) {
  if (n.s) { const out = []; for (const c of n.s.map(norm)) { if (c.s) out.push(...c.s); else out.push(c); } return out.length > 1 ? { s: out } : out[0]; }
  if (n.p) { const out = []; for (const c of n.p.map(norm)) { if (c.p) out.push(...c.p); else out.push(c); } return out.length > 1 ? { p: out } : out[0]; }
  return n;
}

/* ======================================================================
   식 → 도면 (세로 줄)
   · 직렬은 한 세로 줄에 위에서 아래로, 병렬 가지는 오른쪽 새 줄 (위·아래 가로선으로 이음)
   · 근접센서: 갈색(+)은 위쪽 접점 쪽, 파랑은 그 줄 그대로 0V, 검정(출력)은 오른쪽 새 줄로 이어 감
   ====================================================================== */
const LAY = [
  { top: 0.55, gap: 0.3, loadY: 8.7, brDx: 1.0, jogDx: 1.3, ldDx: 1.25, rungDx: 1.25 },
  { top: 0.3, gap: 0.12, loadY: 8.7, brDx: 1.0, jogDx: 1.3, ldDx: 1.25, rungDx: 1.25 },
];
const SEN_H = ELH.sen / 2;
const r3 = v => Math.round(v * 1000) / 1000;
function hasSen(t) { return t.kind === 'sen' || (t.s || t.p || []).some(hasSen); }

function layoutRung(tree, loads, x0, L, ri, meta) {
  const cols = [], links = [];
  let maxX = x0, n = 0, tall = false;
  const col = (x, y0) => { const c = { id: 'd' + ri + '_' + (n++), x: r3(x), y0: r3(y0), y1: null, els: [] }; cols.push(c); if (x > maxX) maxX = x; return c; };
  const alloc = dx => r3(maxX + dx);
  const room = L.loadY - (loads.length > 1 ? 0.75 + 0.1 : ELH[loads[0].kind] / 2 + 0.12);
  function ser(node, cur, y) {
    const items = node.s || [node];
    for (const it of items) {
      if (it.p) {
        const yS = y === 0 ? 0 : r3(y + L.gap);
        const brs = it.p.slice().sort((a, b) => hasSen(b) - hasSen(a));   // 센서가 든 가지를 왼쪽(본 줄)에
        const res = [];
        brs.forEach((br, k) => { const st = k ? col(alloc(L.brDx), yS) : cur; const r = ser(br, st, yS); res.push({ st, end: r.cur, y: r.y }); });
        const yE = r3(Math.max(...res.map(r => r.y)) + L.gap);
        for (let k = 1; k < res.length; k++) res[k].end.y1 = yE;
        const xs = res.slice(1);
        if (yS > 0) links.push({ y: yS, x1: res[0].st.x, x2: Math.max(...xs.map(r => r.st.x)) });
        links.push({ y: yE, x1: res[0].end.x, x2: Math.max(...xs.map(r => r.end.x)) });
        cur = res[0].end; y = yE;
      } else if (it.kind === 'sen') {
        const ys = r3(y + (y === 0 ? L.top : L.gap) + SEN_H);
        if (ys + SEN_H > H - 0.15) tall = true;
        cur.els.push(['sen', it.name, ys]);
        cur.y1 = H;                                    // 파랑(−)은 이 줄 그대로 0V
        const nc = col(alloc(L.jogDx), ys);
        links.push({ y: ys, sen: it.name, x2: nc.x });  // 검정(출력) → 다음 줄
        cur = nc; y = r3(ys + SEN_H);
      } else {
        const h = ELH[it.kind];
        const yc = r3(y + (y === 0 ? L.top : L.gap) + h / 2);
        cur.els.push([it.kind, it.name, yc]);
        y = r3(yc + h / 2);
      }
    }
    return { cur, y };
  }
  const main = col(x0, 0);
  const r = ser(tree, main, 0);
  if (r.y > room + 1e-6) tall = true;
  const lm = l => (l.kind === 'tmr' ? { pre: meta.tsec } : l.kind === 'cnt' ? { pre: meta.cpre } : null);
  const cur = r.cur;
  cur.els.push([loads[0].kind, loads[0].name, L.loadY, lm(loads[0])]); cur.y1 = H;
  if (loads.length > 1) {
    const ySp = r3(L.loadY - 0.75);
    let xl = cur.x;
    for (let k = 1; k < loads.length; k++) { const c = col(alloc(L.ldDx), ySp); c.els.push([loads[k].kind, loads[k].name, L.loadY, lm(loads[k])]); c.y1 = H; xl = c.x; }
    links.push({ y: ySp, x1: cur.x, x2: xl });
  }
  for (const c of cols) { if (c.y1 == null) c.y1 = H; c.els = c.els.map(e => (e[3] ? e : e.slice(0, 3))); }
  return { cols, links, maxX, tall };
}

/* 설계(줄 목록) → 도면 정의. 틀린 줄은 빼고 그림 */
function designDef(rungs, meta) {
  meta = Object.assign({ tsec: 3, cpre: 3 }, meta || {});
  const cols = [], links = [], errors = [], spans = [];
  let x = 1;
  (rungs || []).forEach((r, ri) => {
    let tree;
    try { tree = parseTokens(r.t || []); } catch (e) { if (!e.design) throw e; errors.push({ ri, msg: e.message, at: e.at }); return; }
    const lds = (r.o || []).map(loadOf);
    if (!lds.length) { errors.push({ ri, msg: '출력(코일 · 솔레노이드)을 골라요' }); return; }
    if (lds.some(l => !l)) { errors.push({ ri, msg: '모르는 출력이 있어요' }); return; }
    let out = null;
    for (const L of LAY) { out = layoutRung(tree, lds, x, L, ri, meta); if (!out.tall) break; }
    if (out.tall) { errors.push({ ri, msg: '접점이 너무 많아 한 줄에 다 안 들어가요 — 릴레이로 나눠 보세요' }); return; }
    cols.push(...out.cols); links.push(...out.links);
    spans.push({ ri, ids: out.cols.map(c => c.id), x0: x, x1: out.maxX });
    x = r3(out.maxX + LAY[0].rungDx);
  });
  return { def: { cols, links }, errors, spans };
}

/* 줄 식을 글로 (설명 · 목록용): (PB1 ‖ K1) · K6b → K1 */
function exprText(tokens) {
  const out = [];
  tokens.forEach((t, i) => {
    const prev = tokens[i - 1];
    if (t === '|') { out.push(' ‖ '); return; }
    if (t === ')') { out.push(')'); return; }
    if (i > 0 && prev !== '(' && prev !== '|') out.push(' · ');
    out.push(t === '(' ? '(' : isB(t) ? tokName(t) + 'b' : t);
  });
  return out.join('');
}
function rungText(r) { return exprText(r.t) + ' → ' + r.o.map(o => (/R$/.test(o) ? o.slice(0, -1) + ' 리셋' : o)).join(' · '); }

/* ======================================================================
   문제 · 단계 정보
   ====================================================================== */
function stagePV(P, stage) { return stage === 'app' && P.app ? Object.assign({}, P, { acts: P.app.acts || P.acts, isApp: true }) : P; }
function drawingDef(P, stage) { return stage === 'app' && P.app && P.app.ladder ? E.normalizeDef(P.app.ladder) : E.applyPatches(P.ladder, P.fix).def; }
const relaysOf = net => [...new Set(net.els.filter(e => /^K\d+$/.test(e.name) && (e.type === 'coil' || e.type === 'no' || e.type === 'nc')).map(e => e.name))].sort(byNum);
/* 주어진 릴레이 개수 = 그 단계 도면(정정 · 응용)의 릴레이 수 */
function relayLimit(P, stage) { return relaysOf(E.buildNet(drawingDef(P, stage))).length; }
/* 재설계 단계: 공압은 ① 기본 · ② 응용, 유압 응용은 유압 회로만 바뀌어 전기는 기본과 같음 */
function designStages(P) { return P.kind === 'pneu' && P.app ? ['basic', 'app'] : ['basic']; }

/* 이 문제 · 단계에서 쓸 수 있는 기기 (팔레트) */
function palette(P, stage) {
  const PV = stagePV(P, stage), lim = relayLimit(P, stage), app = stage === 'app';
  const ls = [], sen = [], sols = [];
  for (const a of PV.acts) {
    if (a.type === 'cyl') for (const s of a.sens) (/^LS/.test(s) ? ls : sen).push(s);
    const v = a.valve;
    for (const k of ['sol', 'l', 'r']) if (v[k]) sols.push(v[k]);
    if (a.supply) sols.push(a.supply.sol);
  }
  const relays = []; for (let i = 1; i <= lim; i++) relays.push('K' + i);
  return { relays, pbs: app ? ['PB1', 'PB2', 'PB3'] : ['PB1'], ls: ls.sort(byNum), sen: sen.sort(byNum), sols: [...new Set(sols)].sort(byNum), timer: app, counter: app, limit: lim };
}

/* ======================================================================
   설계 검사: 식 · 이름 · 개수 · 트레이너 접점 수 · 동작
   ====================================================================== */
function checkDesign(P, stage, rungs, opt) {
  opt = opt || {};
  const PV = stagePV(P, stage), pal = palette(P, stage);
  const meta = { tsec: P.tsec || 3, cpre: P.cpre || 3 };
  const D = designDef(rungs, meta);
  const res = { errors: D.errors.slice(), warns: [], def: D.def, spans: D.spans, relays: [], limit: pal.limit, usage: {}, sim: null, ok: false };
  if (!rungs || !rungs.length) { res.errors.push({ ri: -1, msg: '줄이 없어요 — "+ 줄 추가"로 시작해요' }); return res; }
  const known = new Set([...pal.relays, ...pal.pbs, ...pal.ls, ...pal.sen, ...pal.sols, 'PB1', 'PB2', 'PB3', 'T1', 'C1']);
  const coilAt = {};
  rungs.forEach((r, ri) => {
    for (const t of r.t || []) {
      if (t === '(' || t === '|' || t === ')') continue;
      const n = tokName(t);
      if (!known.has(n)) res.errors.push({ ri, msg: /^K\d+$/.test(n) ? `${n}: 주어진 릴레이는 K1~K${pal.limit}(${pal.limit}개)예요` : `${n}: 이 문제에 없는 기기예요` });
      if ((n === 'PB2' || n === 'PB3' || n === 'T1' || n === 'C1') && stage !== 'app') res.warns.push({ ri, msg: josa(n, '은', '는') + ' 응용 동작에서 쓰는 기기예요' });
    }
    for (const o of r.o || []) {
      const l = loadOf(o); if (!l) continue;
      const key = l.kind + ':' + l.name;
      if (coilAt[key] != null) res.errors.push({ ri, msg: `${josa(loadLabel(o), '이', '가')} ${coilAt[key] + 1}번 줄에도 있어요 — 출력은 한 번만 (조건은 ‖로 묶어요)` });
      else coilAt[key] = ri;
      if (l.kind === 'coil' && !pal.relays.includes(l.name)) res.errors.push({ ri, msg: `${l.name}: 주어진 릴레이는 K1~K${pal.limit}(${pal.limit}개)예요` });
      if (l.kind === 'sol' && !pal.sols.includes(l.name)) res.errors.push({ ri, msg: `${l.name}: 이 ${stage === 'app' ? '응용 ' : ''}회로에 없는 솔레노이드예요` });
    }
  });
  // 중복 메시지 정리
  const uniq = list => { const s = new Set(); return list.filter(e => { const k = e.ri + '|' + e.msg; if (s.has(k)) return false; s.add(k); return true; }); };
  res.errors = uniq(res.errors); res.warns = uniq(res.warns);
  if (!D.def.cols.length) return res;
  let net;
  try { net = E.buildNet(D.def); } catch (e) { res.errors.push({ ri: -1, msg: '도면을 만들 수 없어요: ' + e.message }); return res; }
  res.relays = relaysOf(net);
  // 코일 · 접점 짝
  const coils = new Set(net.els.filter(e => e.type === 'coil').map(e => e.name));
  for (const k of res.relays) if (!coils.has(k)) res.warns.push({ ri: -1, msg: `${k} 접점은 있는데 코일이 없어요` });
  const usedC = new Set(net.els.filter(e => e.type === 'no' || e.type === 'nc').map(e => e.name));
  for (const k of coils) if (!usedC.has(k)) res.warns.push({ ri: -1, msg: `${k} 코일만 있고 접점은 안 썼어요` });
  for (const s of pal.sols) if (!net.els.some(e => e.type === 'sol' && e.name === s)) res.warns.push({ ri: -1, msg: `${s} 솔레노이드 줄이 없어요` });
  // 접점 수(트레이너): 릴레이 c접점 4 · 타이머 a2 b2 · 카운터 c1 · 리밋스위치 c1 · 근접센서 1 · 버튼 2
  const use = {};
  for (const e of net.els) if (E.isContact(e.type) || e.type === 'sen') { const u = use[e.name] = use[e.name] || { a: 0, b: 0 }; if (e.type === 'nc' || e.type === 'lsnc') u.b++; else u.a++; }
  res.usage = use;
  if (res.errors.length) return res;
  // 실제 트레이너에 꽂을 수 있는지 (모범 배선이 나오는지)
  try {
    const panel = WIRE.makePanel(PV, D.def);
    const aw = WIRE.autoWire(panel, D.def);
    for (const n in aw.overflow) {
      const d = panel.dev[n], k = d ? d.kind : '';
      const why = k === 'relay' ? '릴레이 한 개에 c접점이 4개예요' : k === 'tmr' ? '타이머는 a접점 2개 · b접점 2개예요' : k === 'cnt' ? '카운터 출력은 c접점 1개예요' : k === 'ls' ? '리밋스위치는 c접점 1개라 한 곳에만 써요(같은 자리에서 a · b로 나누는 건 돼요)' : k === 'pbs' ? '버튼 한 개에 접점이 2개예요' : '';
      res.errors.push({ ri: -1, msg: `${n} 접점이 모자라요 — ${why}. 여러 곳에 필요하면 릴레이로 받아서 써요` });
    }
    for (const n of aw.fail || []) res.errors.push({ ri: -1, msg: `${n}: 트레이너에 없는 기기예요` });
  } catch (e) { res.warns.push({ ri: -1, msg: '배선 확인을 못 했어요: ' + e.message }); }
  // 근접센서는 한 곳에만 (갈색 · 검정이 하나)
  const senCount = {};
  for (const e of net.els) if (e.type === 'sen') senCount[e.name] = (senCount[e.name] || 0) + 1;
  for (const n in senCount) if (senCount[n] > 1) res.errors.push({ ri: -1, msg: `${n} 근접센서를 ${senCount[n]}곳에 썼어요 — 센서 출력은 한 곳에만 (여러 곳이면 릴레이로 받아요)` });
  if (res.errors.length || opt.noSim) return res;
  // 동작 확인
  if (stage === 'app' && P.app) {
    const r = E.runAppCheck(PV, D.def, {});
    res.sim = { kind: 'app', ok: r.ok, steps: r.steps, groups: r.groups, expected: r.expected };
  } else {
    const r = E.runCheck(PV, D.def, { cycles: 2 });
    res.sim = { kind: 'basic', ok: r.ok, cycles: r.cycles, groups: r.groups, expected: r.expected, state: r.state, p: r.p, osc: r.osc, short: r.short, conflicts: r.conflicts };
  }
  res.ok = res.sim.ok && !res.errors.length;
  return res;
}

/* ======================================================================
   모범 재설계: 단계 릴레이(스텝) 방식
   ① 변위단계선도를 동작 묶음(단계)으로 나눔 → 단계마다 릴레이 1개
   ② K1 = (PB1 ‖ K1) · 리셋,  Ki = (앞 단계 끝 센서 ‖ Ki) · K(i-1)
   ③ 마지막 단계가 끝나면 K1을 끊음 → 뒤 릴레이가 줄줄이 떨어짐
   ④ 솔레노이드: 켜지는 단계 a접점 · 꺼지는 단계 b접점
   ====================================================================== */
const DIRW = { ext: '전진', ret: '후진', cw: '정회전', ccw: '역회전', stop: '정지' };
const MARK = { ext: '+', ret: '-' };
function stepsOf(P) {
  return E.expectedGroups(P).filter(g => Object.keys(g).some(k => g[k] !== 'stop'));
}
function motionText(P, g) {
  return Object.keys(g).map(id => { const a = P.acts.find(x => x.id === id); return a.type === 'cyl' ? id + MARK[g[id]] : id + ' ' + DIRW[g[id]]; }).join(' · ');
}
function doneSensors(PV, g) {
  const out = [];
  for (const a of PV.acts) if (a.type === 'cyl' && (g[a.id] === 'ext' || g[a.id] === 'ret')) out.push(a.sens[g[a.id] === 'ext' ? 1 : 0]);
  return out.sort((x, y) => (/^S\d/.test(y) ? 1 : 0) - (/^S\d/.test(x) ? 1 : 0));   // 근접센서 먼저(갈색을 +쪽에)
}
function sensorWhere(PV, s) {
  for (const a of PV.acts) if (a.type === 'cyl') { const i = a.sens.indexOf(s); if (i >= 0) return `${a.id} ${i ? '전진 끝' : '후진 끝'}`; }
  return s;
}
const VKIND = { '52s': '5/2 단동 솔레노이드', '52d': '5/2 복동 솔레노이드', '42s': '4/2 단동 솔레노이드', '42d': '4/2 복동 솔레노이드', '43': '4/3 솔레노이드 · 스프링 센터', '22': '2/2 솔레노이드' };

/* 솔레노이드마다 켜지는 구간: start(단계 번호), ends: 끌 수 있는 단계 후보(번호 또는 'none' = 사이클 끝까지) */
function outputPlan(P, PV, steps) {
  const m = steps.length, outs = [];
  const range = (a, b) => { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; };
  for (const a of PV.acts) {
    const v = a.valve;
    if (a.type === 'cyl') {
      const mv = [];
      steps.forEach((g, i) => { if (g[a.id] === 'ext' || g[a.id] === 'ret') mv.push({ s: i + 1, d: g[a.id] }); });
      mv.forEach((x, k) => {
        const nx = mv[k + 1] ? mv[k + 1].s : null;
        if (v.kind === '52s' || v.kind === '42s') {
          if (x.d === v.onDir) outs.push({ sol: v.sol, act: a.id, d: x.d, s: x.s, ends: [nx || 'none'], fixed: true, vk: v.kind });
        } else if (v.kind === '52d' || v.kind === '42d' || v.kind === '43') {
          const sol = x.d === v.lDir ? v.l : v.r;
          outs.push({ sol, act: a.id, d: x.d, s: x.s, ends: nx ? range(x.s + 1, nx) : range(x.s + 1, m).concat(['none']), vk: v.kind });
        }
      });
      if (a.supply && mv.length) outs.push({ sol: a.supply.sol, act: a.id, d: 'supply', s: mv[0].s, ends: ['none'], fixed: true, vk: 'supply' });
    } else {
      // 모터: 단계마다 회전 상태
      let run = 'stop';
      const iv = [];
      steps.forEach((g, i) => { if (g[a.id] !== undefined && g[a.id] !== run) { run = g[a.id]; iv.push({ s: i + 1, run }); } });
      const segs = [];
      iv.forEach((x, k) => { if (x.run !== 'stop') segs.push({ s: x.s, e: iv[k + 1] ? iv[k + 1].s : 'none', run: x.run }); });
      if (v.kind === '22') for (const sg of segs) outs.push({ sol: v.sol, act: a.id, d: sg.run, s: sg.s, ends: [sg.e], fixed: true, vk: '22' });
      else if (v.kind === '42s') {
        // 방향 솔레노이드: onDir로 도는 동안. 같은 방향이 이어지는 구간은 합침
        for (const sg of segs) if (sg.run === v.onDir) outs.push({ sol: v.sol, act: a.id, d: sg.run, s: sg.s, ends: [sg.e], fixed: true, vk: '42s' });
      }
      if (a.supply && segs.length) {
        // 공급 밸브: 도는 동안 계속 (멈춤 단계까지)
        const s0 = segs[0].s; let e = segs[segs.length - 1].e;
        for (let k = 1; k < segs.length; k++) if (segs[k].s !== segs[k - 1].e) { e = segs[k - 1].e; break; }
        outs.push({ sol: a.supply.sol, act: a.id, d: 'supply', s: s0, ends: [e], fixed: true, vk: 'supply' });
      }
    }
  }
  return outs;
}

function modelDesignStep(P, stage) {
  const app = stage === 'app' && P.kind === 'pneu' && !!P.app;
  stage = app ? 'app' : 'basic';
  const PV = stagePV(P, stage), steps = stepsOf(P), m = steps.length, lim = relayLimit(P, stage);
  const K = i => 'K' + i;
  const done = i => doneSensors(PV, steps[i - 1]);
  for (let i = 1; i <= m; i++) if (!done(i).length) throw new Error(P.key + ': ' + i + '단계에 끝을 확인할 센서가 없어요');
  const last = done(m);
  let next = m + 1;
  const resetRelay = !(last.length === 1 && /^LS/.test(last[0])) ? K(next++) : null;
  const kc = app ? K(next++) : null;
  const delay = app && P.app.delay ? P.app.delay : null;
  let sd = 0, alone = false;
  if (delay) { sd = steps.findIndex(g => g[delay.act] === delay.dir) + 1; alone = Object.keys(steps[sd - 1]).length === 1; }
  const relay = [];   // 릴레이 · 타이머 · 카운터 줄
  const role = {};
  // K1
  const start = ['(', 'PB1', '|', K(1)].concat(kc ? ['|', kc] : []).concat([')']);
  const rst = resetRelay ? ['/' + resetRelay] : ['(', '/' + K(m), '|', '/' + last[0], ')'];
  relay.push({ t: start.concat(rst), o: [K(1)], kind: 'step', i: 1 });
  role[K(1)] = '1단계 ' + motionText(P, steps[0]);
  for (let i = 2; i <= m; i++) {
    if (delay && alone && i === sd) relay.push({ t: done(i - 1).concat([K(i - 1)]), o: ['T1'], kind: 'timer', i });
    const set = delay && alone && i === sd ? ['T1'] : done(i - 1);
    relay.push({ t: ['('].concat(set, ['|', K(i), ')', K(i - 1)]), o: [K(i)], kind: 'step', i });
    role[K(i)] = i + '단계 ' + motionText(P, steps[i - 1]);
    if (delay && !alone && i === sd) relay.push({ t: [K(i)], o: ['T1'], kind: 'timer', i });
  }
  if (delay && !alone && sd === 1) relay.push({ t: [K(1)], o: ['T1'], kind: 'timer', i: 1 });
  if (resetRelay) { relay.push({ t: last.concat([K(m)]), o: [resetRelay], kind: 'reset' }); role[resetRelay] = '리셋 (사이클 끝)'; }
  if (kc) { relay.push({ t: ['(', 'PB2', '|', kc, ')', '/C1'], o: [kc], kind: 'cont' }); role[kc] = '연속 운전'; }

  // 출력 후보
  const outs = outputPlan(P, PV, steps);
  if (delay && !alone) for (const o of outs) if (o.act === delay.act && o.d === delay.dir && o.s === sd) o.timer = true;
  const startOf = o => (o.timer ? 'T1' : K(o.s));
  // 접점 수 세기 (릴레이 줄은 고정)
  const baseUse = {};
  const addUse = (u, n) => { u[n] = (u[n] || 0) + 1; };
  for (const r of relay) for (const t of r.t) if (/^\/?K\d+$/.test(t)) addUse(baseUse, tokName(t));
  const flex = outs.filter(o => o.ends.length > 1);
  const choice = outs.map(o => o.ends[0]);
  let best = null;
  const evalPlan = ends => {
    const groups = new Map();
    outs.forEach((o, k) => { const key = startOf(o) + '|' + ends[k]; if (!groups.has(key)) groups.set(key, { start: startOf(o), end: ends[k], sols: [], s: o.s }); groups.get(key).sols.push(o.sol); });
    const u = Object.assign({}, baseUse);
    for (const g of groups.values()) { if (/^K/.test(g.start)) addUse(u, g.start); if (g.end !== 'none') addUse(u, K(g.end)); }
    // 카운터는 연속 릴레이 · 단계 릴레이 하나
    let cnt = null;
    if (kc) {
      addUse(u, kc);
      const order = [1, m].concat(Array.from({ length: m }, (_, i) => i + 1)).filter((v, i, a) => a.indexOf(v) === i);
      for (const i of order) if ((u[K(i)] || 0) < 4) { cnt = K(i); break; }
      if (cnt) addUse(u, cnt);
    }
    const over = Object.keys(u).reduce((s, k) => s + Math.max(0, u[k] - 4), 0) + (kc && !cnt ? 1 : 0);
    let pen = 0;
    outs.forEach((o, k) => { const e = ends[k]; if (!o.fixed && e !== 'none' && e !== o.s + 1) pen += e - (o.s + 1); });
    const cost = over * 1000 + groups.size * 3 + pen;
    return { cost, groups: [...groups.values()], use: u, cnt, over };
  };
  const idx = flex.map(o => outs.indexOf(o));
  const walk = k => {
    if (k === idx.length) { const r = evalPlan(choice); if (!best || r.cost < best.cost) best = Object.assign(r, { ends: choice.slice() }); return; }
    for (const e of outs[idx[k]].ends) { choice[idx[k]] = e; walk(k + 1); }
  };
  walk(0);
  // 출력 줄
  const outRungs = best.groups.map(g => {
    const sols = g.sols.slice().sort(byNum);
    return { t: [g.start].concat(g.end === 'none' ? [] : ['/' + K(g.end)]), o: sols, kind: 'out', start: g.start, end: g.end, s: g.s };
  }).sort((a, b) => byNum(a.o[0], b.o[0]));
  const cntRungs = kc ? [{ t: [kc, best.cnt || K(1)], o: ['C1'], kind: 'count' }, { t: ['PB3'], o: ['C1R'], kind: 'creset' }] : [];
  const rungs = relay.concat(cntRungs, outRungs);
  // 줄마다 짧은 설명 (모범 목록 옆에 표시)
  const outNote = sol => outs.filter(o => o.sol === sol).map(o => (o.d === 'supply' ? o.act + ' 공급' : MARK[o.d] ? o.act + MARK[o.d] : o.act + ' ' + DIRW[o.d])).join(' · ') || sol;
  for (const r of rungs) {
    r.note = r.kind === 'step' ? `${r.i}단계 ${motionText(P, steps[r.i - 1])}` + (r.i === 1 ? ' · 시작' : '')
      : r.kind === 'timer' ? `타이머 ${P.tsec || 3}초` : r.kind === 'reset' ? '사이클 끝 리셋' : r.kind === 'cont' ? '연속 운전 (PB2)'
      : r.kind === 'count' ? '카운터 세기' : r.kind === 'creset' ? '카운터 리셋 (PB3)' : r.o.map(outNote).join(' / ');
  }
  // 그래도 접점이 4개를 넘는 릴레이: 남는 릴레이를 같은 줄에 코일 병렬로 달아(보조 릴레이) 접점을 나눠 씀
  const countUse = () => { const u = {}; for (const r of rungs) for (const t of r.t) if (/^\/?K\d+$/.test(t)) addUse(u, tokName(t)); return u; };
  const aux = {};
  let use = countUse();
  for (const k of Object.keys(use).sort(byNum)) {
    if (use[k] <= 4 || next > lim) continue;
    const ka = K(next++); aux[k] = ka; role[ka] = k + ' 보조 (접점 늘리기)';
    const cr = relay.find(r => r.o.includes(k)); cr.o.push(ka);
    let extra = use[k] - 4;
    const movable = cntRungs.concat(outRungs);
    for (let j = movable.length - 1; j >= 0 && extra > 0; j--) movable[j].t = movable[j].t.map(t => { if (extra > 0 && tokName(t) === k) { extra--; return (isB(t) ? '/' : '') + ka; } return t; });
    use = countUse();
  }
  best.use = use; best.over = Object.keys(use).reduce((s, k) => s + Math.max(0, use[k] - 4), 0);
  const used = new Set();
  for (const r of rungs) { for (const t of r.t) if (/^\/?K\d+$/.test(t)) used.add(tokName(t)); for (const o of r.o) if (/^K\d+$/.test(o)) used.add(o); }
  const info = { P, PV, stage, steps, m, lim, resetRelay, kc, delay, sd, alone, last, role, outs, plan: best, aux, relaysUsed: [...used].sort(byNum) };
  return { method: 'step', rungs: rungs.map(r => ({ t: r.t, o: r.o })), meta: rungs, info, explain: explainModel(info, rungs) };
}

/* ---------- 설계 순서 설명 ---------- */
function explainModel(I, rungs) {
  const { P, PV, steps, m, lim, resetRelay, kc, delay, sd, alone, last, plan } = I;
  const K = i => 'K' + i;
  const sec = [];
  const nUsed = I.relaysUsed.length;
  // 1. 단계 나누기
  const table = steps.map((g, k) => {
    const i = k + 1;
    const on = i === 1 ? 'PB1' + (kc ? ' 또는 ' + kc + '(연속)' : '') : (delay && alone && i === sd ? `T1 (${done(k).join(' · ')} 후 ${P.tsec || 3}초)` : done(k).join(' · '));
    return { i, relay: K(i), on, act: motionText(P, g), end: done(i).map(s => s + '(' + sensorWhere(PV, s) + ')').join(' · ') };
    function done(j) { return doneSensors(PV, steps[j - 1]); }
  });
  sec.push({ h: '단계 나누기', p: [
    `변위단계선도 "${P.seqText}"를 동시에 움직이는 것끼리 묶으면 ${m}단계예요. 단계마다 릴레이 1개 → ${K(1)}~${K(m)}.`,
    `다음 단계로 넘어가는 신호는 앞 단계 동작이 끝났다는 센서예요(아래 표 "끝 확인").`,
  ], table });
  // 2. 단계 릴레이
  const sp = [
    `${K(1)} = (PB1 ‖ ${K(1)}${kc ? ' ‖ ' + kc : ''}) · 리셋 — PB1을 누르면 켜지고 ${K(1)} a접점으로 자기유지해요.`,
    `K(i) = (앞 단계 끝 센서 ‖ K(i)) · K(i-1) — 앞 단계 릴레이가 켜져 있고 앞 동작이 끝나야 켜져요. 켜지면 자기유지.`,
    `K(i-1) a접점이 직렬이라 ${K(1)}만 끊으면 뒤 릴레이가 줄줄이 같이 떨어져요(리셋이 한 곳으로 끝남).`,
  ];
  if (steps.some((g, k) => doneSensors(PV, g).length > 1)) sp.push('두 실린더가 같이 움직이는 단계는 두 센서를 직렬로 넣어서 둘 다 끝나야 넘어가요.');
  if (PV.acts.some(a => a.type === 'cyl' && a.prox)) sp.push('근접센서(S)는 갈색 +24V · 파랑 0V · 검정 출력이라, 도면에서 센서 출력이 오른쪽 줄로 이어져요. 센서 하나는 한 곳에만 써요.');
  sec.push({ h: '단계 릴레이 회로', p: sp });
  // 3. 리셋
  if (resetRelay) {
    const why = last.some(s => /^S\d/.test(s)) ? `${last.filter(s => /^S\d/.test(s)).join(' · ')} 근접센서는 b접점이 없어서` : '끝 확인 센서가 두 개라서';
    sec.push({ h: '사이클 끝 리셋', p: [
      `마지막 ${m}단계가 끝나면(${last.join(' · ')}) 사이클이 끝난 거예요. ${why} 리셋 릴레이 ${resetRelay}(= ${last.join(' · ')} · ${K(m)})${jp(resetRelay, '을', '를')} 하나 더 쓰고, ${K(1)} 회로에 ${resetRelay} b접점을 넣었어요.`,
      `${josa(resetRelay, '이', '가')} 켜지면 ${K(1)} → ${K(m)}까지 떨어지고, ${josa(K(m), '이', '가')} 떨어지면 ${resetRelay}도 풀려서 다음 PB1을 기다려요.`,
    ] });
  } else {
    sec.push({ h: '사이클 끝 리셋', p: [
      `마지막 ${m}단계가 끝나면 ${last[0]}(${sensorWhere(PV, last[0])})${jp(last[0], '이', '가')} 들어와요. ${K(1)} 회로에 (${K(m)} b ‖ ${last[0]} b)를 넣으면 "${josa(K(m), '이', '가')} 켜져 있고 ${last[0]}도 눌림"일 때만 둘 다 열려서 ${K(1)}이 떨어져요.`,
      `처음 대기 때는 ${josa(K(m), '이', '가')} 꺼져 있어서(${K(m)} b 닫힘) ${josa(last[0], '이', '가')} 눌려 있어도 PB1로 시작돼요. 리셋 릴레이가 따로 필요 없어서 릴레이를 하나 아껴요.`,
    ] });
  }
  // 4. 출력
  const op = [];
  const byAct = {};
  for (const o of I.outs) (byAct[o.act] = byAct[o.act] || []).push(o);
  const endOf = o => { const k = I.outs.indexOf(o); return plan.ends[k]; };
  for (const a of PV.acts) {
    const os = byAct[a.id] || []; if (!os.length) continue;
    const v = a.valve, vk = VKIND[v.kind] || v.kind;
    const parts = os.map(o => {
      const e = endOf(o), st = o.timer ? 'T1' : K(o.s);
      return `${o.sol} = ${st}${e === 'none' ? '' : ' · ' + K(e) + 'b'}`;
    });
    let why = '';
    if (v.kind === '52s' || v.kind === '42s') why = a.type === 'cyl' ? `스프링 복귀라 ${DIRW[v.onDir]}하는 동안 계속 켜 둬요: ${DIRW[v.onDir]} 시작 단계 a접점 · 반대로 움직이는 단계 b접점.` : `방향 밸브라 ${DIRW[v.onDir]}하는 단계 동안만 켜요(끄면 ${DIRW[v.offDir]}).`;
    else if (v.kind === '52d' || v.kind === '42d') why = '복동(메모리) 밸브라 잠깐만 켜도 위치를 기억해요. 반대쪽 솔레노이드가 켜지기 전에만 꺼지면 돼서, 다음 단계 b접점으로 끄거나 마지막 동작은 사이클 끝까지 켜 둬요.';
    else if (v.kind === '43') why = '스프링 센터라 움직이는 동안 계속 켜야 해요. 다음 단계는 동작이 끝나야 켜지니까 다음 단계 b접점으로 꺼도 돼요(끄면 가운데 위치에서 멈춤).';
    else if (v.kind === '22') why = '모터가 도는 단계 동안 켜요.';
    if (a.supply) why += ` 공급 밸브 ${josa(a.supply.sol, '은', '는')} ${a.type === 'cyl' ? '실린더가 움직일 때 압력이 가야 해서 사이클 내내' : '모터가 도는 동안'} 켜 둬요.`;
    op.push(`${a.type === 'cyl' ? '실린더' : '모터'} ${a.id} (${vk}): ${parts.join(', ')} — ${why}`);
  }
  if (plan.groups.some(g => g.sols.length > 1)) op.push('켜는 조건이 같은 솔레노이드는 한 줄에 같이 달았어요(접점 절약).');
  const moved = I.outs.filter(o => !o.fixed && endOf(o) !== 'none' && endOf(o) !== o.s + 1);
  if (moved.length) op.push(`${josa(moved.map(o => o.sol).join(' · '), '은', '는')} 끄는 단계를 조금 늦췄어요 — 메모리 · 4/3 밸브는 반대쪽이 켜지기 전이면 언제 꺼도 같아서, 릴레이 한 개의 접점이 4개를 넘지 않게 골랐어요.`);
  sec.push({ h: '출력(솔레노이드) 회로', p: op });
  // 5. 응용
  if (kc) {
    const ap = [
      `연속 3회: ${kc} = (PB2 ‖ ${kc}) · C1b — PB2로 켜고 자기유지, 카운터가 3을 세면 C1 b접점이 열려 풀려요.`,
      `${K(1)} 시작 조건에 ${kc} a접점을 PB1과 병렬로 넣었어요. 사이클 끝에 리셋되면 ${josa(kc, '이', '가')} 켜져 있는 동안 바로 다음 사이클이 시작돼요.`,
      `카운터 C1 = ${kc} · ${plan.cnt} — 연속 운전 중 사이클마다 한 번(${josa(plan.cnt, '이', '가')} 켜질 때) 세요. PB1로 돌릴 때는 ${josa(kc, '이', '가')} 꺼져 있어서 안 세요. PB3 → C1 리셋.`,
    ];
    if (delay) {
      const an = PV.acts.find(a => a.id === delay.act);
      ap.push(alone
        ? `타이머: ${sd}단계(${delay.act}${MARK[delay.dir] || ''})는 앞 단계 끝 센서 대신 T1로 넘어가요. T1 코일 = ${doneSensors(PV, steps[sd - 2]).join(' · ')} · ${K(sd - 1)} → ${P.tsec || 3}초 뒤 T1 a접점으로 ${K(sd)}.`
        : `타이머: ${sd}단계가 시작되면(T1 코일 = ${K(sd)}) 같은 단계의 다른 동작은 바로, ${delay.act} ${DIRW[delay.dir]}만 ${P.tsec || 3}초 뒤 T1 a접점으로 켜요(${I.outs.filter(o => o.timer).map(o => o.sol).join(' · ')}).`);
      if (an) void an;
    }
    const chg = (P.app.valveNotes || []).map(n => `${n.act} → ${n.text}`);
    if (chg.length) ap.push('밸브 변경: ' + chg.join(', ') + ' — 출력 회로를 바뀐 밸브에 맞춰 위 규칙대로 다시 짰어요.');
    sec.push({ h: '응용 회로 더하기', p: ap });
  }
  // 6. 개수 확인
  const u = plan.use;
  const busy = Object.keys(u).filter(k => /^K/.test(k)).sort(byNum).map(k => `${k} ${u[k]}`).join(' · ');
  const cp = [
    `릴레이 ${I.relaysUsed.join(' · ')} = ${nUsed}개 — 주어진 ${lim}개 안이에요${nUsed < lim ? ` (${lim - nUsed}개 남음)` : ''}.`,
    `릴레이 한 개에 c접점 4개: ${busy} (모두 4개 이하).`,
  ];
  for (const k in I.aux) cp.push(`${k} 접점이 5개 필요해서 남는 ${josa(I.aux[k], '을', '를')} ${k} 코일과 같은 줄에 병렬로 달았어요(보조 릴레이). ${josa(I.aux[k], '은', '는')} ${josa(k, '과', '와')} 똑같이 켜지고 꺼지니까 ${k} 대신 써도 돼요.`);
  cp.push('리밋스위치 · 근접센서는 한 곳에만 썼어요(c접점 · 출력이 하나).');
  sec.push({ h: '개수 확인', p: cp });
  return sec;
}

/* ======================================================================
   모범 재설계 ② 묶음 방식 (기본)
   ① 같은 실린더가 두 번 움직이기 전에 끊어서 묶음으로 나눔
   ② 묶음 첫 릴레이만 자기유지: (앞 센서 · 앞 릴레이 ‖ 자기) · 다음 묶음 릴레이 b
      마지막 묶음은 끝 센서 b접점으로 바로 끊음 (근접센서면 리셋 릴레이)
   ③ 묶음 안 릴레이는 자기유지 없이 "앞 동작 끝 센서 · 앞 릴레이"
      (그 실린더가 묶음 안에서 다시 안 움직여서 센서가 묶음 끝까지 눌려 있음)
   ④ 출력: 한 번에 한 묶음만 켜져 있어서 대부분 릴레이 a접점 하나.
      여러 묶음에 걸치면(단동 밸브) 묶음마다 맡는 릴레이를 병렬로 · 끄는 단계 b접점
   ====================================================================== */
function groupsOf(steps) {
  const out = []; let cur = null, moved = null;
  steps.forEach((g, i) => {
    const ids = Object.keys(g);
    if (!cur || ids.some(id => moved.has(id))) { cur = { no: out.length + 1, steps: [] }; out.push(cur); moved = new Set(); }
    cur.steps.push(i + 1); ids.forEach(id => moved.add(id));
  });
  for (const G of out) { G.first = G.steps[0]; G.last = G.steps[G.steps.length - 1]; }
  return out;
}
/* 솔레노이드마다 단계별로 켜야(1) · 꺼야(0) · 상관없음('-') */
function solReqs(P, PV, steps) {
  const m = steps.length, out = [];
  const row = id => P.seq.rows.find(r => r.id === id);
  for (const a of PV.acts) {
    const v = a.valve;
    const add = (sol, kind, f, d) => { const r = [null]; for (let k = 1; k <= m; k++) r.push(f(k)); out.push({ sol, act: a.id, kind, r, d }); };
    if (a.type === 'cyl') {
      const mv = k => { const x = steps[k - 1][a.id]; return x === 'ext' || x === 'ret' ? x : null; };
      const at = k => (row(a.id).pos[k - 1] ? 'ext' : 'ret');   // 단계 k가 시작할 때 위치
      if (v.kind === '52s' || v.kind === '42s') add(v.sol, 'spring', k => (mv(k) ? (mv(k) === v.onDir ? 1 : 0) : a.supply ? '-' : (at(k) === v.onDir ? 1 : 0)), v.onDir);
      else if (v.kind === '52d' || v.kind === '42d' || v.kind === '43') {
        const kd = v.kind === '43' ? 'center' : 'memory';
        add(v.l, kd, k => (mv(k) ? (mv(k) === v.lDir ? 1 : 0) : at(k) === v.lDir ? '-' : 0), v.lDir);
        add(v.r, kd, k => (mv(k) ? (mv(k) === v.rDir ? 1 : 0) : at(k) === v.rDir ? '-' : 0), v.rDir);
      }
      if (a.supply) add(a.supply.sol, 'supply', k => (mv(k) ? 1 : 0), 'supply');
    } else {
      const run = [null]; let st = 'stop';
      for (let k = 1; k <= m; k++) { if (steps[k - 1][a.id] !== undefined) st = steps[k - 1][a.id]; run.push(st); }
      if (v.kind === '22') add(v.sol, 'motor', k => (run[k] === v.onDir ? 1 : 0), v.onDir);
      else if (v.kind === '42s') add(v.sol, 'motordir', k => (run[k] === v.onDir ? 1 : run[k] === v.offDir ? 0 : '-'), v.onDir);
      if (a.supply) add(a.supply.sol, 'supply', k => (run[k] !== 'stop' ? 1 : 0), 'supply');
    }
  }
  return out;
}
/* 켜야 하는 단계를 묶음별 릴레이로 덮기: 묶음마다 처음 켜야 하는 단계의 릴레이(묶음 끝까지 켜짐), 묶음 안에서 꺼야 하면 그 단계 릴레이 b */
function coverReq(q, G) {
  const m = q.r.length - 1, terms = [];
  for (let k = 1; k <= m;) {
    if (q.r[k] === 0) { k++; continue; }
    let b = k; while (b < m && q.r[b + 1] !== 0) b++;
    for (const grp of G) {
      const lo = Math.max(k, grp.first), hi = Math.min(b, grp.last);
      let s0 = 0; for (let s = lo; s <= hi; s++) if (q.r[s] === 1) { s0 = s; break; }
      if (!s0) continue;
      terms.push({ g: grp.no, s: s0, start: q.timerAt === s0 ? 'T1' : 'K' + s0, end: b < grp.last ? 'K' + (b + 1) : null });
    }
    k = b + 1;
  }
  return terms;
}
function termsTokens(terms) {
  const starts = terms.map(t => t.start), ends = [...new Set(terms.filter(t => t.end).map(t => t.end))];
  const par = []; starts.forEach((x, i) => { if (i) par.push('|'); par.push(x); });
  return (starts.length > 1 && ends.length ? ['('].concat(par, [')']) : par).concat(ends.map(e => '/' + e));
}
/* 모범 배선에서 릴레이 접점(극)을 어떻게 쓰는지: 극 수 · 한 극을 여러 줄이 같이 쓰는 곳 */
function contactShare(PV, rungs, meta) {
  const D = designDef(rungs, meta), out = {};
  let aw;
  try { aw = WIRE.autoWire(WIRE.makePanel(PV, D.def), D.def); } catch (e) { return out; }
  const net = E.buildNet(D.def);
  for (const e of net.els) {
    if (!(e.type === 'no' || e.type === 'nc') || !/^K\d+$/.test(e.name)) continue;
    const asg = aw.assign[e.id]; if (!asg) continue;
    const m = /^d(\d+)_/.exec(e.col || ''), row = m ? +m[1] + 1 : 0;
    const o = out[e.name] = out[e.name] || { uses: 0, poles: new Map() };
    o.uses++;
    if (!o.poles.has(asg.jacks[0])) o.poles.set(asg.jacks[0], []);
    o.poles.get(asg.jacks[0]).push({ row, b: e.type === 'nc' });
  }
  for (const k in out) {
    const o = out[k], parts = [];
    for (const list of o.poles.values()) {
      if (list.length < 2) continue;
      const rb = [...new Set(list.filter(x => x.b).map(x => x.row))], ra = [...new Set(list.filter(x => !x.b).map(x => x.row))];
      if (rb.length && ra.length) parts.push(`${rb.join('·')}번 줄 b접점과 ${ra[0]}번 줄 a접점은 c접점 하나(공통 COM)로 나눠 써요.` + (ra.length > 1 ? ` 그 a접점에서 ${ra.slice(1).join('·')}번 줄도 같이 받아요.` : ''));
      else if (ra.length > 1) parts.push(`${ra.join('·')}번 줄은 a접점 하나를 같이 써요(한 접점 뒤에서 갈라짐).`);
      else if (rb.length > 1) parts.push(`${rb.join('·')}번 줄은 b접점 하나를 같이 써요.`);
    }
    o.n = o.poles.size; o.text = parts;
  }
  return out;
}
/* 트레이너에 꽂을 수 있는지(접점 수) — 모범 배선이 넘치는 기기 */
function overflowOf(PV, rungs, meta) {
  const D = designDef(rungs, meta);
  if (D.errors.length) return { bad: true, ov: {} };
  try {
    const aw = WIRE.autoWire(WIRE.makePanel(PV, D.def), D.def);
    // 접점을 나눠 써야 맞으면, 나눠 쓴 배선이 도면과 똑같이 동작할 때만 (자기유지 점 공유처럼 조건이 달라지는 공유는 안 씀)
    return { bad: !!(aw.fail && aw.fail.length) || !WIRE.mergeExact(D.def, aw.merges), ov: aw.overflow || {} };
  } catch (e) { return { bad: true, ov: {} }; }
}

function modelDesignGroup(P, stage) {
  const app = stage === 'app' && P.kind === 'pneu' && !!P.app;
  stage = app ? 'app' : 'basic';
  const PV = stagePV(P, stage), steps = stepsOf(P), m = steps.length, lim = relayLimit(P, stage);
  const meta = { tsec: P.tsec || 3, cpre: P.cpre || 3 };
  const G = groupsOf(steps), n = G.length;
  const K = i => 'K' + i;
  const done = i => doneSensors(PV, steps[i - 1]);
  for (let i = 1; i <= m; i++) if (!done(i).length) throw new Error(P.key + ': ' + i + '단계에 끝을 확인할 센서가 없어요');
  if (n < 2) throw new Error(P.key + ': 묶음이 하나뿐이에요');
  const last = done(m);
  let next = m + 1;
  const resetRelay = !(last.length === 1 && /^LS/.test(last[0])) ? K(next++) : null;
  const kc = app ? K(next++) : null;
  const delay = app && P.app.delay ? P.app.delay : null;
  let sd = 0, alone = false;
  if (delay) { sd = steps.findIndex(g => g[delay.act] === delay.dir) + 1; alone = Object.keys(steps[sd - 1]).length === 1; if (alone && sd === 1) throw new Error(P.key + ': 1단계 지연은 아직 못 그려요'); }
  // 출력: 요구표 → 묶음별 덮기
  const reqs = solReqs(P, PV, steps);
  if (delay && !alone) { const q = reqs.find(q => q.act === delay.act && q.r[sd] === 1 && q.d === delay.dir); if (!q) throw new Error(P.key + ': 지연 동작 솔레노이드를 못 찾았어요'); q.timerAt = sd; }
  const outMap = new Map();
  for (const q of reqs) {
    const terms = coverReq(q, G); if (!terms.length) continue;
    const t = termsTokens(terms), key = t.join(' ');
    if (!outMap.has(key)) outMap.set(key, { t, o: [], qs: [], terms });
    const x = outMap.get(key); x.o.push(q.sol); x.qs.push(q);
  }
  const outRungs = [...outMap.values()].map(x => ({ t: x.t, o: x.o.slice().sort(byNum), qs: x.qs, terms: x.terms })).sort((a, b) => byNum(a.o[0], b.o[0]));
  const restart = !kc ? null : n <= 2 ? [kc] : [kc].concat(G.slice(2).map(g => '/' + K(g.first)));
  // opt.pairTop: 다음 묶음 b접점을 맨 위에 둘 묶음 번호들 · opt.relayFirst: 묶음 안 릴레이를 "앞 릴레이 · 센서" 순서로(앞 릴레이 a접점을 다른 줄과 같이 쓸 수 있게)
  const build = (opt, cnt) => {
    const pairTop = opt.pairTop, chain = i => (opt.relayFirst ? [K(i - 1)].concat(done(i - 1)) : done(i - 1).concat([K(i - 1)]));
    const rungs = [];
    for (const grp of G) {
      const j = grp.no, i0 = grp.first;
      const tmr = delay && alone && sd === i0;
      if (tmr) rungs.push({ t: done(i0 - 1).concat([K(i0 - 1)]), o: ['T1'], kind: 'timer', i: i0 });
      const setT = j === 1 ? ['PB1'] : (tmr ? ['T1'] : done(i0 - 1)).concat([K(i0 - 1)]);
      const par = ['('].concat(setT, ['|', K(i0)]);
      if (j === 1 && restart) par.push('|', ...restart);
      par.push(')');
      const rst = j < n ? ['/' + K(G[j].first)] : resetRelay ? ['/' + resetRelay] : ['/' + last[0]];
      rungs.push({ t: pairTop.has(j) ? rst.concat(par) : par.concat(rst), o: [K(i0)], kind: 'group', i: i0, g: j });
      if (delay && !alone && sd === i0) rungs.push({ t: [K(i0)], o: ['T1'], kind: 'timer', i: i0 });
      for (const i of grp.steps.slice(1)) {
        const tm = delay && alone && sd === i;
        if (tm) rungs.push({ t: done(i - 1).concat([K(i - 1)]), o: ['T1'], kind: 'timer', i });
        rungs.push({ t: tm ? ['T1', K(i - 1)] : chain(i), o: [K(i)], kind: 'step', i, g: j });
        if (delay && !alone && sd === i) rungs.push({ t: [K(i)], o: ['T1'], kind: 'timer', i });
      }
    }
    if (resetRelay) rungs.push({ t: last.concat([K(m)]), o: [resetRelay], kind: 'reset' });
    if (kc) {
      rungs.push({ t: ['(', 'PB2', '|', kc, ')', '/C1'], o: [kc], kind: 'cont' });
      rungs.push({ t: [kc, cnt], o: ['C1'], kind: 'count' });
      rungs.push({ t: ['PB3'], o: ['C1R'], kind: 'creset' });
    }
    for (const x of outRungs) rungs.push({ t: x.t.slice(), o: x.o.slice(), kind: 'out', qs: x.qs, terms: x.terms });
    return { rungs, aux: {}, pairTop, relayFirst: !!opt.relayFirst, cnt, next };
  };
  // 남는 릴레이를 접점이 모자란 릴레이 코일과 병렬로(보조 릴레이) — 출력 · 카운터 쪽 접점을 옮김
  const withAux = (R, ov) => {
    const rungs = R.rungs.map(r => Object.assign({}, r, { t: r.t.slice(), o: r.o.slice() }));
    let nx = R.next; const aux = {};
    for (const k of Object.keys(ov).filter(k => /^K\d+$/.test(k)).sort(byNum)) {
      if (nx > lim) return null;
      const ka = K(nx++); aux[k] = ka;
      const cr = rungs.find(r => r.kind !== 'out' && r.o.includes(k)); if (!cr) return null;
      cr.o.push(ka);
      let extra = ov[k];
      const mov = rungs.filter(r => r.kind === 'out' || r.kind === 'count');
      for (let j = mov.length - 1; j >= 0 && extra > 0; j--) mov[j].t = mov[j].t.map(t => { if (extra > 0 && tokName(t) === k) { extra--; return (isB(t) ? '/' : '') + ka; } return t; });
      if (extra > 0) return null;
    }
    return Object.assign({}, R, { rungs, aux, next: nx });
  };
  const cands = kc ? [1, m].concat(Array.from({ length: m }, (_, i) => i + 1)).filter((v, i, a) => a.indexOf(v) === i).map(K) : [null];
  let chosen = null, lastTry = null;
  // 접점을 4개 넘게 쓰는 릴레이 (모범 배선이 공유로 맞춰 버려도 보이게 직접 셈)
  const overUse = R => { const u = {}; for (const r of R.rungs) for (const t of r.t) if (/^\/?K\d+$/.test(t)) u[tokName(t)] = (u[tokName(t)] || 0) + 1; const o = {}; for (const k in u) if (u[k] > 4) o[k] = u[k] - 4; return o; };
  const tryR = R => {
    if (!R) return false; lastTry = R;
    const o = overflowOf(PV, R.rungs, meta);
    R.ov = Object.assign({}, overUse(R), o.ov);
    if (!o.bad && !Object.keys(o.ov).length) { chosen = R; return true; }
    return false;
  };
  // 후보를 모두 만들어서 간단한 순서대로 확인: 보조 릴레이 안 씀 → 접점 넘침 적음 → 원래 순서
  const plans = [];
  const ptOf = ov => { const pt = new Set(); for (const k in ov) { const grp = G.find(g => K(g.first) === k); if (grp && grp.no > 1) pt.add(grp.no - 1); } return pt; };
  for (const relayFirst of [false, true]) for (const cnt of cands) {
    const base = build({ pairTop: new Set(), relayFirst }, cnt), ov = overUse(base);
    plans.push(base);
    const pt = ptOf(ov);
    const top = pt.size ? build({ pairTop: pt, relayFirst }, cnt) : null;
    if (top) plans.push(top);
    const a1 = withAux(base, ov); if (a1) plans.push(a1);
    if (top) { const a2 = withAux(top, overUse(top)); if (a2) plans.push(a2); }
  }
  const est = R => { const o = overUse(R); for (const j of R.pairTop) { const k = K(G[j].first); if (o[k]) o[k]--; } return Object.values(o).reduce((x, v) => x + Math.max(0, v), 0); };
  const order = plans.map((R, i) => ({ R, i, na: Object.keys(R.aux).length, e: est(R) })).sort((a, b) => a.na - b.na || a.e - b.e || a.i - b.i);
  for (const p of order) if (tryR(p.R)) break;
  const R = chosen || lastTry;
  const rungs = R.rungs;
  // 줄 설명
  const outNote = q => (q.kind === 'supply' ? q.act + ' 공급' : MARK[q.d] ? q.act + MARK[q.d] : q.act + ' ' + DIRW[q.d]);
  for (const r of rungs) {
    r.note = r.kind === 'group' ? `${r.i}단계 ${motionText(P, steps[r.i - 1])} · 묶음 ${r.g} 시작` : r.kind === 'step' ? `${r.i}단계 ${motionText(P, steps[r.i - 1])}`
      : r.kind === 'timer' ? `타이머 ${P.tsec || 3}초` : r.kind === 'reset' ? '사이클 끝 리셋' : r.kind === 'cont' ? '연속 운전 (PB2)'
      : r.kind === 'count' ? '카운터 세기' : r.kind === 'creset' ? '카운터 리셋 (PB3)' : (r.qs || []).map(outNote).join(' / ');
  }
  const use = {}; for (const r of rungs) for (const t of r.t) if (/^\/?K\d+$/.test(t)) use[tokName(t)] = (use[tokName(t)] || 0) + 1;
  const used = new Set();
  for (const r of rungs) { for (const t of r.t) if (/^\/?K\d+$/.test(t)) used.add(tokName(t)); for (const o of r.o) if (/^K\d+$/.test(o)) used.add(o); }
  const share = contactShare(PV, rungs, meta);
  const info = { P, PV, stage, steps, m, n, G, lim, resetRelay, kc, delay, sd, alone, last, restart, reqs, outRungs, cnt: R.cnt, aux: R.aux, pairTop: [...R.pairTop], relayFirst: R.relayFirst, use, share, ok: !!chosen, relaysUsed: [...used].sort(byNum) };
  return { method: 'group', rungs: rungs.map(r => ({ t: r.t, o: r.o })), meta: rungs, info, explain: explainGroup(info, rungs) };
}

function explainGroup(I, rungs) {
  const { P, PV, steps, m, n, G, lim, resetRelay, kc, delay, sd, alone, last } = I;
  const K = i => 'K' + i;
  const done = i => doneSensors(PV, steps[i - 1]);
  const where = s => s + '(' + sensorWhere(PV, s) + ')';
  const sec = [];
  const gText = grp => grp.steps.map(i => motionText(P, steps[i - 1])).join(' → ');
  // 1. 묶음 나누기
  const table = steps.map((g, k) => {
    const i = k + 1, grp = G.find(x => x.steps.includes(i)), head = grp.first === i;
    let on;
    if (i === 1) on = 'PB1' + (kc ? ' 또는 ' + kc + '(연속)' : '') + ' · 자기유지';
    else if (delay && alone && sd === i) on = `T1 (${done(i - 1).join(' · ')} 후 ${P.tsec || 3}초) · ${K(i - 1)}` + (head ? ' · 자기유지' : '');
    else on = done(i - 1).join(' · ') + ' · ' + K(i - 1) + (head ? ' · 자기유지' : '');
    return { i, relay: K(i), grp: grp.no, head, on, act: motionText(P, g), end: done(i).map(where).join(' · ') };
  });
  sec.push({ h: '묶음 나누기', p: [
    `변위단계선도 "${P.seqText}"를 ${m}단계로 나누고, 같은 실린더가 두 번째로 움직이기 전에 끊으면 ${n}묶음이에요: ` + G.map(grp => `묶음 ${grp.no} (${gText(grp)})`).join(', ') + '.',
    `단계마다 릴레이 1개 → ${K(1)}~${K(m)}. 묶음의 첫 릴레이(${G.map(g => K(g.first)).join(' · ')})만 자기유지해요.`,
  ], table });
  // 2. 묶음 릴레이
  const gp = [];
  gp.push(`${K(1)} = (PB1 ‖ ${K(1)}${kc ? ' ‖ ' + I.restart.map(t => (isB(t) ? tokName(t) + 'b' : t)).join(' · ') : ''}) · ${K(G[1].first)}b — PB1로 켜지고 자기유지, 다음 묶음 릴레이 ${josa(K(G[1].first), '이', '가')} 켜지면 b접점이 열려서 끊겨요.`);
  for (const grp of G.slice(1)) {
    const i0 = grp.first, set = (delay && alone && sd === i0 ? ['T1'] : done(i0 - 1)).concat([K(i0 - 1)]).join(' · ');
    const rst = grp.no < n ? `${K(G[grp.no].first)}b` : resetRelay ? `${resetRelay}b` : `${last[0]}b`;
    gp.push(`${K(i0)} = (${set} ‖ ${K(i0)}) · ${rst} — 앞 묶음 마지막 릴레이(${K(i0 - 1)})가 켜져 있고 앞 동작이 끝나면(${done(i0 - 1).join(' · ')}) 켜져서 자기유지.` + (grp.no < n ? ` 다음 묶음(${K(G[grp.no].first)})이 시작되면 끊겨요.` : ''));
  }
  gp.push('묶음 릴레이가 켜지면 그 b접점이 앞 묶음 릴레이를 끊고, 앞 묶음 안의 릴레이들은 줄줄이 같이 꺼져요. 그래서 한 번에 한 묶음만 켜져 있어요.');
  sec.push({ h: '묶음 릴레이 — 자기유지 · 다음 묶음이 끊기', p: gp });
  // 3. 묶음 안 릴레이
  const inner = [];
  for (const grp of G) for (const i of grp.steps.slice(1)) inner.push(`${K(i)} = ${(delay && alone && sd === i ? ['T1'] : done(i - 1)).concat([K(i - 1)]).join(' · ')}`);
  if (inner.length) sec.push({ h: '묶음 안 릴레이 — 자기유지 없음', p: [
    inner.join(', ') + '.',
    '한 묶음 안에서는 같은 실린더가 다시 움직이지 않아서, 켜 준 센서가 묶음이 끝날 때까지 계속 눌려 있어요. 그래서 자기유지가 없어도 안 꺼지고, 묶음 릴레이가 꺼지면 같이 꺼져요.',
  ] });
  // 4. 마지막 묶음 끊기
  const gl = G[n - 1];
  if (resetRelay) {
    const why = last.some(s => /^S\d/.test(s)) ? `${last.filter(s => /^S\d/.test(s)).join(' · ')} 근접센서는 b접점이 없어서` : '끝 확인 센서가 두 개라서';
    sec.push({ h: '사이클 끝 — 마지막 묶음 끊기', p: [
      `${why} 리셋 릴레이 ${resetRelay}(= ${last.join(' · ')} · ${K(m)})${jp(resetRelay, '을', '를')} 쓰고, 마지막 묶음 릴레이 ${K(gl.first)} 줄에 ${resetRelay} b접점을 넣었어요.`,
      `${last.map(where).join(' · ')}에 닿으면 ${resetRelay} → ${josa(K(gl.first), '이', '가')} 끊기고 묶음 안 릴레이가 같이 꺼져요. ${josa(K(m), '이', '가')} 꺼지면 ${resetRelay}도 풀려요.`,
    ] });
  } else {
    sec.push({ h: '사이클 끝 — 마지막 묶음 끊기', p: [
      `마지막 묶음 릴레이 ${K(gl.first)} 줄에 ${last[0]} b접점을 바로 넣었어요. ${where(last[0])}에 닿는 순간 ${josa(K(gl.first), '이', '가')} 끊기고, 묶음 안 릴레이가 같이 꺼지면서 사이클이 끝나요.`,
      `${josa(K(gl.first), '이', '가')} 켜지는 ${gl.first}단계에는 ${josa(last[0], '이', '가')} 떨어져 있어서(그 실린더가 아직 안 돌아옴) b접점만으로 끊어도 돼요. 대기 때 ${josa(last[0], '이', '가')} 눌려 있어도 ${K(1)}은 PB1로 켜지니까 상관없어요.`,
    ] });
  }
  // 5. 출력
  const op = [];
  const byAct = {};
  for (const x of rungs.filter(r => r.kind === 'out')) for (const q of x.qs || []) (byAct[q.act] = byAct[q.act] || []).push({ q, x });
  for (const a of PV.acts) {
    const list = byAct[a.id]; if (!list) continue;
    const v = a.valve, vk = VKIND[v.kind] || v.kind;
    const parts = list.map(({ q, x }) => `${q.sol} = ${exprText(x.t)}`);
    let why;
    const span = list.some(({ x }) => x.terms.length > 1);
    if ((v.kind === '52s' || v.kind === '42s') && a.type === 'cyl' && !a.supply) why = `스프링 복귀라 ${DIRW[v.onDir]}해 있는 동안 계속 켜야 해요.` + (span ? ' 그 구간이 여러 묶음에 걸쳐서 묶음마다 맡는 릴레이를 병렬로 묶고, 반대로 움직이는 단계 b접점으로 끊어요.' : ' 한 묶음 안에서 끝나서 그 단계 릴레이 하나면 돼요(묶음이 끝나면 같이 꺼짐).');
    else if (v.kind === '52d' || v.kind === '42d') why = '복동(메모리) 밸브라 움직이는 단계 릴레이로 켜기만 하면 돼요. 묶음이 끝나면 같이 꺼지고, 반대쪽은 다른 묶음이라 겹치지 않아요.';
    else if (v.kind === '43') why = '스프링 센터라 움직이는 동안 켜져 있어야 하는데, 그 단계 릴레이가 묶음 끝까지 켜져 있어서 돼요. 반대쪽은 다른 묶음이라 겹치지 않아요.';
    else if (v.kind === '22') why = '모터가 도는 단계 동안 켜요.';
    else why = a.type === 'cyl' ? '움직이는 단계에 맞춰 켜요.' : `${DIRW[v.onDir]} 단계 동안만 켜요(끄면 ${DIRW[v.offDir]}).`;
    if (a.supply) why += ` 공급 밸브 ${josa(a.supply.sol, '은', '는')} ${a.type === 'cyl' ? '실린더가 움직이는 단계에만 켜서, 나머지 단계는 막아서 제자리에 세워요(그래서 방향 밸브는 그때 상관없음)' : '모터가 도는 동안 켜요'}.`;
    op.push(`${a.type === 'cyl' ? '실린더' : '모터'} ${a.id} (${vk}): ${parts.join(', ')} — ${why}`);
  }
  if (rungs.some(x => x.kind === 'out' && x.o.length > 1)) op.push('켜는 조건이 같은 솔레노이드는 한 줄에 같이 달았어요.');
  sec.push({ h: '출력(솔레노이드) 회로', p: op });
  // 6. 응용
  if (kc) {
    const ap = [`연속 3회: ${kc} = (PB2 ‖ ${kc}) · C1b — PB2로 켜고 자기유지, 카운터가 3을 세면 C1 b접점이 열려 풀려요.`];
    if (n <= 2) ap.push(`${K(1)} 시작에 ${kc} a접점을 PB1과 병렬로 넣었어요. 마지막 묶음이 끊기면 ${K(G[1].first)} b접점이 다시 닫혀서, ${josa(kc, '이', '가')} 켜져 있는 동안 바로 다음 사이클이 시작돼요.`);
    else ap.push(`${K(1)} 시작에 "${kc} · ${G.slice(2).map(g => K(g.first) + 'b').join(' · ')}"를 PB1과 병렬로 넣었어요. ${josa(K(G[1].first), '은', '는')} 원래 ${K(1)} 줄에 b접점으로 있고, 나머지 묶음 릴레이 b접점까지 같이 넣어야 묶음이 모두 꺼진 사이클 끝에만 다시 시작돼요.`);
    ap.push(`카운터 C1 = ${kc} · ${I.cnt} — 연속 운전 중 사이클마다 한 번(${josa(I.cnt, '이', '가')} 켜질 때) 세요. PB1로 돌릴 때는 ${josa(kc, '이', '가')} 꺼져 있어서 안 세요. PB3 → C1 리셋.`);
    if (delay) {
      ap.push(alone
        ? `타이머: ${sd}단계(${delay.act}${MARK[delay.dir] || ''})는 앞 동작 끝 센서 대신 T1로 켜요. T1 코일 = ${done(sd - 1).join(' · ')} · ${K(sd - 1)} → ${P.tsec || 3}초 뒤 T1 a접점으로 ${K(sd)}.`
        : `타이머: ${sd}단계가 시작되면(T1 코일 = ${K(sd)}) 같은 단계의 다른 동작은 바로, ${delay.act} ${DIRW[delay.dir]}만 ${P.tsec || 3}초 뒤 T1 a접점으로 켜요.`);
    }
    const chg = (P.app.valveNotes || []).map(x => `${x.act} → ${x.text}`);
    if (chg.length) ap.push('밸브 변경: ' + chg.join(', ') + ' — 출력 회로를 바뀐 밸브에 맞춰 같은 규칙으로 다시 짰어요.');
    sec.push({ h: '응용 회로 더하기', p: ap });
  }
  // 7. 개수 확인
  const nUsed = I.relaysUsed.length, S = I.share || {};
  const poles = Object.keys(S).sort(byNum).map(k => `${k} ${S[k].n}`).join(' · ');
  const cp = [
    `릴레이 ${I.relaysUsed.join(' · ')} = ${nUsed}개 — 주어진 ${lim}개 안이에요${nUsed < lim ? ` (${lim - nUsed}개 남음)` : ''}.`,
    `릴레이마다 쓰는 c접점: ${poles} (한 개에 4개까지).`,
  ];
  for (const k of Object.keys(S).sort(byNum)) if (S[k].text.length) cp.push(`${k}: ${S[k].uses}곳에 쓰지만 접점은 ${S[k].n}개예요. ${S[k].text.join(' ')}`);
  for (const j of I.pairTop) { const k = K(G[j].first); cp.push(`그래서 ${K(G[j - 1].first)} 줄은 ${k} b접점을 맨 위(+24V 쪽)에 그렸어요. 공통(COM)을 +24V에 물리고 NO는 ${k} 자기유지, NC는 ${K(G[j - 1].first)} 쪽으로 꽂아요.`); }
  for (const k in I.aux) cp.push(`${k} 접점이 모자라서 남는 ${josa(I.aux[k], '을', '를')} ${k} 코일과 같은 줄에 병렬로 달았어요(보조 릴레이). ${josa(I.aux[k], '은', '는')} ${josa(k, '과', '와')} 똑같이 켜지고 꺼져요.`);
  cp.push('리밋스위치 · 근접센서는 한 곳에만 썼어요(c접점 · 출력이 하나).');
  sec.push({ h: '개수 확인', p: cp });
  return sec;
}

/* 모범 재설계: 묶음 방식(기본) · 단계 방식 */
function modelDesign(P, stage, method) { return method === 'step' ? modelDesignStep(P, stage) : modelDesignGroup(P, stage); }

/* ======================================================================
   저장 형식 정리 (localStorage에서 읽은 값 확인)
   ====================================================================== */
function cleanRungs(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(r => r && Array.isArray(r.t) && Array.isArray(r.o)).map(r => ({ t: r.t.filter(t => typeof t === 'string' && t.length < 8), o: r.o.filter(t => typeof t === 'string' && t.length < 8) })).slice(0, 40);
}

const API = { parseTokens, designDef, exprText, rungText, loadOf, contactOf, loadLabel, palette, relayLimit, designStages, stagePV, drawingDef, checkDesign, modelDesign, modelDesignStep, modelDesignGroup, groupsOf, stepsOf, motionText, cleanRungs, josa, ro };
if (NODE) module.exports = API;
root.HSIM = Object.assign(root.HSIM || {}, { DESIGN: API });
})(typeof window !== 'undefined' ? window : globalThis);
