const sleep = ms => new Promise(r => setTimeout(r, ms));
await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await sleep(1500);
const t = [];
const KILL = ['D6', 'C2', 'C3', 'U7', 'C9', 'C10', 'C11', 'U8', 'C19', 'D1'];
const comps = Array.from(await eda.sch_PrimitiveComponent.getAll());
const pts = [];
for (const c of comps) {
  if (!KILL.includes(c.getState_Designator())) continue;
  for (const p of Array.from((await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId)) || [])) pts.push([p.getState_X(), p.getState_Y()]);
}
const labelPts = [];
for (const w of Array.from(await eda.sch_PrimitiveWire.getAll())) {
  const l = w.getState_Line(); const a = Array.isArray(l[0]) ? l.flat() : l;
  if (pts.some(([x, y]) => a.some((v, i) => i % 2 === 0 && Math.abs(v - x) < 1 && Math.abs(a[i + 1] - y) < 1))) {
    for (let i = 0; i + 1 < a.length; i += 2) labelPts.push([a[i], a[i + 1]]);
    await eda.sch_PrimitiveWire.delete(w.primitiveId);
  }
}
for (const a of Array.from(await eda.sch_PrimitiveAttribute.getAll())) {
  try {
    if (a.getState_Key() !== 'Name') continue;
    if (labelPts.some(([x, y]) => Math.abs(a.getState_X() - x) < 3 && Math.abs(a.getState_Y() - y) < 3)) await eda.sch_PrimitiveAttribute.delete(a.primitiveId);
  } catch (e) {}
}
for (const c of comps) if (KILL.includes(c.getState_Designator())) t.push(c.getState_Designator() + ' ' + await eda.sch_PrimitiveComponent.delete(c.primitiveId));
await sleep(500);
// Recreate D1 left of C1.
const c1 = Array.from(await eda.sch_PrimitiveComponent.getAll()).find(x => x.getState_Designator() === 'C1');
const bb1 = await eda.sch_Primitive.getPrimitivesBBox([c1.primitiveId]);
const r = await eda.lib_Device.search('DF06S-T', undefined, undefined, undefined, 3);
const dev = r[0];
const c = await eda.sch_PrimitiveComponent.create({ libraryUuid: dev.libraryUuid, uuid: dev.uuid }, 140, bb1.minY);
await sleep(700);
const bb = await eda.sch_Primitive.getPrimitivesBBox([c.primitiveId]);
await eda.sch_PrimitiveComponent.modify(c.primitiveId, { x: c.x + (140 - bb.minX), y: c.y + (bb1.minY - bb.minY) });
await sleep(300);
await eda.sch_PrimitiveComponent.modify(c.primitiveId, { designator: 'D1' });
const NETS = { '1': 'VUNREG', '2': 'TR_SEC_A', '3': 'GND', '4': 'TR_SEC_B' };
for (const pin of Array.from(await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId))) {
  const net = NETS[pin.getState_PinNumber()];
  const px = pin.getState_X(), py = pin.getState_Y(), rr = ((pin.getState_Rotation() % 360) + 360) % 360;
  let dx = 0, dy = 0; if (rr === 0) dx = 10; else if (rr === 180) dx = -10; else if (rr === 90) dy = 10; else dy = -10;
  await eda.sch_PrimitiveWire.create([px, py, px + dx, py + dy]);
  await eda.sch_PrimitiveAttribute.createNetLabel(px + dx, py + dy, net);
}
t.push('count ' + Array.from(await eda.sch_PrimitiveComponent.getAll()).length);
return t;
