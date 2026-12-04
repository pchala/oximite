try { await eda.dmt_EditorControl.openDocument('8a20eefaf240cbfb'); } catch (e) {}
await new Promise(r => setTimeout(r, 2000));
// Mains groups sit above the no-wire zone, low voltage groups below it.
// Only the optocouplers and T1 straddle the zone.
const MAINS = [
  ['Mains entry', ['J1','J2','T1']],
  ['Heater triac', ['U2','R3','R4','Q1','R5','J5','R26','C17']],
  ['Valve triac', ['U3','R7','R8','Q2','R9','J7','R27','C18']],
  ['Pump triac', ['U4','R11','R12','Q3','R13','R25','C4','J9']],
];
const LOW = [
  ['Zero cross', ['U1','R1','D2','R2']],
  ['Power supply', ['D1','C1','C5','U5','C6']],
  ['MCU', ['U6','C7','C16']],
  ['Front panel input', ['J10','R16','R15','C8','D3','R19']],
  ['Snap-off front panel', ['J14','R30','R31','R32','R33','R34','J15','J16','D4','D5']],
  ['Sensors', ['J11','R20','C12','J12','R21','R22','C13','J13','R23','R24','C14','C15']],
];
const BRIDGES = new Set(['T1','U1','U2','U3','U4']);
const ZH = 240, GAP = 100, GGAP = 400, MAXW = 3000;
const all = await eda.pcb_PrimitiveComponent.getAll();
const byRef = {};
for (const c of all) byRef[c.getState_Designator()] = c;
const log = [];
async function put(ref, x0, y0, anchorTop) {
  // Places the part with its bbox corner at x0 and, for anchorTop, its min Y at y0, else its max Y at y0.
  const c = byRef[ref]; if (!c) { log.push('missing ' + ref); return null; }
  const id = c.getState_PrimitiveId();
  const bb = await eda.pcb_Primitive.getPrimitivesBBox([id]);
  const w = bb.maxX - bb.minX, h = bb.maxY - bb.minY;
  const dy = anchorTop === 'mid' ? (y0 - (bb.minY + h / 2)) : anchorTop ? (y0 - bb.minY) : (y0 - bb.maxY);
  await eda.pcb_PrimitiveComponent.modify(id, { x: c.getState_X() + (x0 - bb.minX), y: c.getState_Y() + dy });
  return { w, h };
}
let totalW = 0;
async function side(groups, up) {
  let gx = 0;
  for (const [name, refs] of groups) {
    let cx = gx, cy = up ? ZH / 2 + GAP : -ZH / 2 - GAP, rowH = 0, right = gx;
    for (const ref of refs) {
      if (BRIDGES.has(ref)) continue;
      const c = byRef[ref]; if (!c) { log.push('missing ' + ref); continue; }
      const bb = await eda.pcb_Primitive.getPrimitivesBBox([c.getState_PrimitiveId()]);
      const w = bb.maxX - bb.minX, h = bb.maxY - bb.minY;
      if (cx + w - gx > MAXW && cx > gx) { cx = gx; cy += (up ? 1 : -1) * (rowH + GAP); rowH = 0; }
      await put(ref, cx, cy, up);
      cx += w + GAP; rowH = Math.max(rowH, h); right = Math.max(right, cx);
    }
    for (const ref of refs) {
      if (!BRIDGES.has(ref)) continue;
      const r = await put(ref, right, 0, 'mid');
      if (r) right += r.w + GAP;
    }
    log.push(name + ' x ' + gx + '..' + right);
    gx = right + GGAP;
  }
  totalW = Math.max(totalW, gx);
}
await side(MAINS, true);
await side(LOW, false);
try {
  const ex = (await eda.pcb_PrimitiveRegion.getAll()).filter(r => r.getState_RegionName && r.getState_RegionName() === 'MAINS_ISOLATION');
  for (const r of ex) await eda.pcb_PrimitiveRegion.delete(r.getState_PrimitiveId());
  const poly = eda.pcb_MathPolygon.createPolygon([-GGAP, -ZH / 2, 'L', totalW, -ZH / 2, totalW, ZH / 2, -GGAP, ZH / 2, -GGAP, -ZH / 2]);
  const reg = await eda.pcb_PrimitiveRegion.create(12, poly, [2], 'MAINS_ISOLATION', 0);
  log.push('region ' + (reg ? 'ok' : 'null'));
} catch (e) { log.push('region err ' + e); }
return log;

