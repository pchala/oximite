const t = [];
const o = (await eda.sch_PrimitiveComponent.getAll()).find(x => x.getState_Designator() === 'D1');
const pins = Array.from((await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(o.primitiveId)) || []);
const px = pins.map(p => [p.getState_X(), p.getState_Y()]);
t.push('del ' + await eda.sch_PrimitiveComponent.delete(o.primitiveId));
for (const w of Array.from(await eda.sch_PrimitiveWire.getAll())) {
  const l = w.getState_Line(); const a = Array.isArray(l[0]) ? l.flat() : l;
  if (px.some(([x, y]) => a.some((v, i) => i % 2 === 0 && Math.abs(v - x) < 1 && Math.abs(a[i + 1] - y) < 1))) t.push('wire ' + await eda.sch_PrimitiveWire.delete(w.getState_PrimitiveId ? w.getState_PrimitiveId() : w.primitiveId));
}
return t;
