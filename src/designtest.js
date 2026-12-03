// 재설계 검증
// 1) 모범 재설계: 12문제 × 단계 — 동작(기본 PB1 2회 / 응용 PB1 · PB2 · PB3) · 릴레이 수 · 트레이너 모범 배선 → 꽂은 선으로 동작
// 2) 식 → 도면 바꾸기: 무작위 식(병렬 중첩 · 근접센서 · b접점)을 도면으로 그린 뒤 넷리스트 논리식이 원래 식과 같은지
// 3) 식 읽기 오류 메시지
const E = require('./engine.js');
const { PROBLEMS } = require('./data.js');
const Wm = require('./wire.js');
const D = require('./design.js');
let all = true;
const fail = msg => { all = false; console.log('  <<<', msg); };

// 1) 모범 재설계: 묶음 방식(기본) · 단계 방식
for (const method of ['group', 'step']) for (const P of PROBLEMS) {
  const models = {};
  for (const st of D.designStages(P)) models[st] = D.modelDesign(P, st, method);
  for (const target of ['fix', 'app']) {
    if (target === 'app' && !P.app) continue;
    const st = target === 'app' && models.app ? 'app' : 'basic';
    const M = models[st];
    const PV = D.stagePV(P, target === 'app' ? 'app' : 'basic');
    const meta = { tsec: P.tsec || 3, cpre: P.cpre || 3 };
    const def = D.designDef(M.rungs, meta).def;
    const other = target === 'app' ? D.designDef(models.basic.rungs, meta).def : (models.app ? D.designDef(models.app.rungs, meta).def : null);
    const panel = Wm.makePanel(PV, def, { union: other ? [other] : [] });
    const aw = Wm.autoWire(panel, def);
    Object.assign(panel.presets, aw.presets);
    const an = Wm.analyze(panel, aw.wires, def, PV);
    const errs = an.items.filter(i => i.sev === 'err');
    const W = Wm.buildWireNet(panel, aw.wires);
    const run = target === 'app' ? E.runAppCheck(PV, { __net: W.net }, { cpre: P.kind === 'pneu' ? panel.refPre.C1 : null, tpre: panel.refPre.T1 }) : E.runCheck(PV, { __net: W.net }, { cycles: 2 });
    const chk = D.checkDesign(P, st, M.rungs);
    const within = M.info.relaysUsed.length <= M.info.lim;
    const ok = !errs.length && run.ok && !Object.keys(aw.overflow).length && chk.ok && within;
    const exact = Wm.mergeExact(def, aw.merges);
    const expl = Array.isArray(M.explain) && M.explain.length >= 4 && M.explain.every(x => x.h && x.p.every(t => typeof t === 'string' && !/undefined|NaN|\[object/.test(t)));
    if (method === 'group' && (!exact || !M.info.ok)) { all = false; console.log('  <<< 접점 공유가 도면과 다름'); }
    if (!expl) { all = false; console.log('  <<< 설명 문장 이상'); }
    console.log(`[${method}] ${P.key} ${target}(${st}): 릴레이 ${M.info.relaysUsed.length}/${M.info.lim} 선 ${aw.wires.length} ${ok ? 'OK' : 'FAIL'}`);
    if (!ok) fail(JSON.stringify({ errs: errs.slice(0, 3).map(e => e.text), overflow: aw.overflow, run: run.ok, chk: chk.errors, within }));
  }
}

// 2) 식 → 도면
let seed = 20261203;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const pick = a => a[Math.floor(rnd() * a.length)];
function genExpr(depth, sens) {
  // 직렬: 1~3개, 병렬: 2~3가지
  const leaf = () => {
    if (sens.length && rnd() < 0.22) return [sens.pop()];
    const n = pick(['K1', 'K2', 'K3', 'K4', 'LS1', 'LS2', 'LS3', 'T1', 'C1']);
    return [rnd() < 0.35 ? '/' + n : n];
  };
  const series = d => { const k = 1 + Math.floor(rnd() * 3), out = []; for (let i = 0; i < k; i++) out.push(...(d > 0 && rnd() < 0.35 ? par(d - 1) : leaf())); return out; };
  const par = d => { const k = 2 + Math.floor(rnd() * 2), out = ['(']; for (let i = 0; i < k; i++) { if (i) out.push('|'); out.push(...series(d)); } out.push(')'); return out; };
  return series(depth);
}
function evalTokens(tokens, asg) {
  const tree = D.parseTokens(tokens);
  const ev = n => n.s ? n.s.every(ev) : n.p ? n.p.some(ev) : (n.kind === 'nc' || n.kind === 'lsnc' ? !asg[n.name] : !!asg[n.name]);
  return ev(tree);
}
let layoutBad = 0, layoutN = 0;
for (let it = 0; it < 400; it++) {
  const rungs = [];
  const sensPool = ['S1', 'S2', 'S3'].sort(() => rnd() - 0.5);
  const nR = 1 + Math.floor(rnd() * 3);
  for (let r = 0; r < nR; r++) rungs.push({ t: genExpr(2, sensPool), o: [pick(['K1', 'K2', 'K3', 'K4']) === 'K1' ? 'Y' + (r + 1) : 'Y' + (r + 1)].concat(rnd() < 0.2 ? ['Y' + (r + 5)] : []) });
  const res = D.designDef(rungs, {});
  if (res.errors.length) { if (res.errors.some(e => !/한 줄에 다 안 들어가요/.test(e.msg))) { layoutBad++; console.log('  parse/layout error', JSON.stringify(rungs), JSON.stringify(res.errors)); } continue; }
  let R;
  try { R = Wm.refFunctions(res.def); } catch (e) { layoutBad++; console.log('  buildNet error', e.message, JSON.stringify(rungs)); continue; }
  layoutN++;
  for (const [ri, r] of rungs.entries()) for (const o of r.o) {
    const f = R.F['sol:' + o];
    if (!f) { layoutBad++; console.log('  출력 없음', o); continue; }
    const vars = [...new Set(r.t.filter(t => !'(|)'.includes(t)).map(t => t.replace('/', '')))];
    for (let m = 0; m < (1 << vars.length); m++) {
      const asg = {}; vars.forEach((v, i) => { asg[v] = !!(m & (1 << i)); });
      const want = evalTokens(r.t, asg);
      const got = f.f.some(t => t.lits.every(l => { const v = l.slice(0, -1); return (v in asg ? asg[v] : false) === l.endsWith('+'); }));
      if (want !== got) { layoutBad++; console.log('  논리 다름', ri, D.exprText(r.t), '→', o, JSON.stringify(asg), 'want', want, 'got', got); break; }
    }
  }
}
console.log(`식 → 도면: ${layoutN}개 설계 확인, 틀림 ${layoutBad}`);
if (layoutBad) all = false;

// 3) 식 읽기 오류
const bad = [[['(', 'PB1', '|', 'K1'], '닫지'], [['PB1', '|'], '∥'.replace('∥', '‖')], [['(', ')'], '빈 괄호'], [['/PB1'], 'a접점'], [['/S1'], 'b접점이 없어요'], [['K1', ')'], '남아요'], [[], '접점이 없어요']];
for (const [t, want] of bad) {
  let msg = '';
  try { D.parseTokens(t); } catch (e) { msg = e.message; }
  const ok = msg.includes(want);
  console.log(`식 ${JSON.stringify(t)} → ${msg} ${ok ? 'OK' : 'FAIL'}`);
  if (!ok) all = false;
}
console.log('ALL DESIGN OK:', all);
