const sleep = ms => new Promise(r => setTimeout(r, ms));
const G = [
  ['Mains entry', ['J1','J2','T1']],
  ['Heater triac', ['U2','R3','R4','Q1','R5','J5','R26','C17']],
  ['Valve triac', ['U3','R7','R8','Q2','R9','J7','R27','C18']],
  ['Pump triac', ['U4','R11','R12','Q3','R13','R25','C4','J9']],
  ['Zero cross', ['U1','R1','D2','R2']],
  ['Power supply', ['D1','C1','C5','U5','C6']],
  ['MCU', ['U6','C7','C16']],
  ['Front panel input', ['J10','R16','R15','C8','D3','R19']],
  ['Snap-off front panel', ['J14','R30','R31','R32','R33','R34','J15','J16','D4','D5']],
  ['Sensors', ['J11','R20','C12','J12','R21','R22','C13','J13','R23','R24','C14','C15']],
];
await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816'); await sleep(1500);
const sc = {};
for (const c of Array.from(await eda.sch_PrimitiveComponent.getAll())) sc[c.getState_Designator()] = [c.getState_X(), c.getState_Y()];
await eda.dmt_EditorControl.openDocument('8a20eefaf240cbfb'); await sleep(2000);
const by = {};
for (const c of await eda.pcb_PrimitiveComponent.getAll()) by[c.getState_Designator()] = c;
const GAP = 60, MAXW = 1800;
const blocks = [];
for (const [name, refs] of G) {
  const items = [];
  for (const r of refs) { const c = by[r]; if (!c) continue; const bb = await eda.pcb_Primitive.getPrimitivesBBox([c.getState_PrimitiveId()]); items.push({ r, c, bb, w: bb.maxX - bb.minX, h: bb.maxY - bb.minY }); }
  items.sort((a, b) => (sc[a.r][1] - sc[b.r][1]) || (sc[a.r][0] - sc[b.r][0]));
  let x = 0, y = 0, rowH = 0, W = 0;
  for (const it of items) {
    if (x > 0 && x + it.w > MAXW) { x = 0; y += rowH + GAP; rowH = 0; }
    it.lx = x; it.ly = y; x += it.w + GAP; rowH = Math.max(rowH, it.h); W = Math.max(W, x - GAP);
  }
  const cx = items.reduce((s, i) => s + sc[i.r][0], 0) / items.length;
  const cy = items.reduce((s, i) => s + sc[i.r][1], 0) / items.length;
  blocks.push({ name, items, W, H: y + rowH, cx, cy });
}
const hit = (k) => { for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
  const a = blocks[i], b = blocks[j];
  if (Math.abs(a.cx - b.cx) * k < (a.W + b.W) / 2 + 150 && Math.abs(a.cy - b.cy) * k < (a.H + b.H) / 2 + 150) return true; } return false; };
let k = 1; while (hit(k) && k < 100) k += 0.25;
const log = ['scale ' + k];
for (const b of blocks) {
  const ox = b.cx * k - b.W / 2, oy = -(b.cy * k) - b.H / 2;
  for (const it of b.items) {
    await eda.pcb_PrimitiveComponent.modify(it.c.getState_PrimitiveId(), { x: it.c.getState_X() + (ox + it.lx - it.bb.minX), y: it.c.getState_Y() + (oy + it.ly - it.bb.minY) });
  }
  log.push(b.name + ' @ ' + Math.round(ox) + ',' + Math.round(oy));
}
return log;
