const sleep = ms => new Promise(r => setTimeout(r, ms));
await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await sleep(1500);
const G = ['U2','R3','R4','Q1','R5','J5','R26','C17'];
const comps = Array.from(await eda.sch_PrimitiveComponent.getAll());
const byRef = {};
for (const c of comps) if (G.includes(c.getState_Designator())) (byRef[c.getState_Designator()] ||= []).push(c);
const info = {}; for (const r in byRef) info[r] = byRef[r].map(c => Math.round(c.getState_Y()));
const kill = [];
for (const r in byRef) if (byRef[r].length > 1) { const s = byRef[r].slice().sort((a, b) => a.getState_Y() - b.getState_Y()); kill.push(s[0]); }
const pts = [];
for (const c of kill) for (const p of Array.from((await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId)) || [])) pts.push([p.getState_X(), p.getState_Y()]);
const lps = [];
for (const w of Array.from(await eda.sch_PrimitiveWire.getAll())) {
  const l = w.getState_Line(); const a = Array.isArray(l[0]) ? l.flat() : l;
  if (pts.some(([x, y]) => a.some((v, i) => i % 2 === 0 && Math.abs(v - x) < 1 && Math.abs(a[i + 1] - y) < 1))) {
    for (let i = 0; i + 1 < a.length; i += 2) lps.push([a[i], a[i + 1]]);
    await eda.sch_PrimitiveWire.delete(w.primitiveId);
  }
}
for (const a of Array.from(await eda.sch_PrimitiveAttribute.getAll())) {
  try { if (a.getState_Key() === 'Name' && lps.some(([x, y]) => Math.abs(a.getState_X() - x) < 3 && Math.abs(a.getState_Y() - y) < 3)) await eda.sch_PrimitiveAttribute.delete(a.primitiveId); } catch (e) {}
}
for (const c of kill) await eda.sch_PrimitiveComponent.delete(c.primitiveId);
return { info, killed: kill.length, count: Array.from(await eda.sch_PrimitiveComponent.getAll()).length };
