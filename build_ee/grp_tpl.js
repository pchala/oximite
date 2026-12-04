const parts = __PARTS__;
const GI = __GI__;
const sleep = ms => new Promise(r => setTimeout(r, ms));
await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await sleep(1500);
const log = [];
async function findDev(p) {
  if (p.ref === 'T1') { const r = await eda.lib_Device.search('Hahn BV EI 305 2W', '4733ce801e684980972806423543309c', undefined, undefined, 3); if (r && r[0]) return r[0]; }
  if (p.lcsc) { const r = await eda.lib_Device.getByLcscIds([p.lcsc]); const d = Array.isArray(r) ? r[0] : r; if (d) return d; }
  const q = p.q || p.lcsc; const r = await eda.lib_Device.search(q, undefined, undefined, undefined, 3);
  return r && r[0];
}
if (GI === 0) {
  for (const o of await eda.sch_PrimitiveWire.getAll()) await eda.sch_PrimitiveWire.delete(o.primitiveId);
  for (const o of await eda.sch_PrimitiveAttribute.getAll()) { try { await eda.sch_PrimitiveAttribute.delete(o.primitiveId); } catch (e) {} }
  for (const o of await eda.sch_PrimitiveComponent.getAll()) await eda.sch_PrimitiveComponent.delete(o.primitiveId);
  for (const k of ['sch_PrimitiveRectangle', 'sch_PrimitiveText', 'sch_PrimitivePolygon', 'sch_PrimitiveLine']) {
    try { for (const o of await eda[k].getAll()) await eda[k].delete(o.primitiveId); } catch (e) {}
  }
  globalThis.__gy = 100;
}
const GROUPS = [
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
const byRef = Object.fromEntries(parts.map(p => [p.ref, p]));
const MAXX = 1300, GAP = 70, PAD = 40, TOPPAD = 60;
let gy = globalThis.__gy || 100;
const [gname, refs] = GROUPS[GI];
let cx = 100 + PAD, cy = gy + TOPPAD, rowH = 0, maxRight = cx, bottom = cy;
for (const ref of refs) {
  const p = byRef[ref]; if (!p) continue;
  try {
    const dev = await findDev(p);
    if (!dev) { log.push(p.ref + ' NODEV'); continue; }
    const c = await eda.sch_PrimitiveComponent.create({ libraryUuid: dev.libraryUuid, uuid: dev.uuid }, cx, cy);
    await sleep(700);
    const bb = await eda.sch_Primitive.getPrimitivesBBox([c.primitiveId]);
    const w = bb.maxX - bb.minX, h = bb.maxY - bb.minY;
    if (cx + w > MAXX && cx > 100 + PAD) { cx = 100 + PAD; cy += rowH + GAP; rowH = 0; }
    await eda.sch_PrimitiveComponent.modify(c.primitiveId, { x: c.x + (cx - bb.minX), y: c.y + (cy - bb.minY) });
    maxRight = Math.max(maxRight, cx + w); cx += w + GAP; rowH = Math.max(rowH, h); bottom = Math.max(bottom, cy + h);
    await sleep(300);
    await eda.sch_PrimitiveComponent.modify(c.primitiveId, { designator: p.ref });
    const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId);
    const have = new Set();
    for (const pin of pins) {
      const n = pin.getState_PinNumber(); have.add(n);
      const net = p.pins[n]; if (!net) continue;
      const px = pin.getState_X(), py = pin.getState_Y(), rot = pin.getState_Rotation();
      let dx = 0, dy = 0; const rr = ((rot % 360) + 360) % 360;
      if (rr === 0) dx = 10; else if (rr === 180) dx = -10; else if (rr === 90) dy = 10; else dy = -10;
      await eda.sch_PrimitiveWire.create([px, py, px + dx, py + dy]);
      await eda.sch_PrimitiveAttribute.createNetLabel(px + dx, py + dy, net);
    }
    if (p.ref === 'T1') log.push('T1PINS ' + pins.map(x => x.getState_PinNumber() + ':' + x.getState_PinName()).join(','));
    const miss = Object.keys(p.pins).filter(k => !have.has(k));
    log.push(p.ref + ' ok ' + dev.name + (miss.length ? ' MISSINGPINS ' + miss.join(',') : ''));
  } catch (e) { log.push(p.ref + ' ERR ' + e.message); }
}
const gx0 = 100, gw = maxRight + PAD - gx0, gh = bottom + PAD - gy;
await eda.sch_PrimitiveRectangle.create(gx0, gy + gh, gw, gh, 0, 0, '#0000FF', null, 2);
await eda.sch_PrimitiveText.create(gx0 + 10, gy + 25, gname, 0, '#0000FF', null, 24, true);
globalThis.__gy = gy + gh + 120;
return log;
