const t = [];
const o = (await eda.sch_PrimitiveComponent.getAll()).find(x => x.getState_Designator() === 'R14');
if (o) {
  const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(o.primitiveId);
  const px = pins.map(p => [p.getState_X(), p.getState_Y()]);
  t.push('del ' + await eda.sch_PrimitiveComponent.delete(o.primitiveId));
  for (const w of await eda.sch_PrimitiveWire.getAll()) {
    const l = w.getState_Line(); const a = Array.isArray(l[0]) ? l.flat() : l;
    if (px.some(([x, y]) => a.some((v, i) => i % 2 === 0 && Math.abs(v - x) < 1 && Math.abs(a[i + 1] - y) < 1))) t.push('wire ' + await eda.sch_PrimitiveWire.delete(w.primitiveId));
  }
  for (const a of await eda.sch_PrimitiveAttribute.getAll()) {
    try { if (px.some(([x, y]) => Math.abs(a.getState_X() - (x - 10)) < 12 && Math.abs(a.getState_Y() - y) < 12 && a.getState_Key() === 'Name')) t.push('lab ' + await eda.sch_PrimitiveAttribute.delete(a.primitiveId)); } catch (e) {}
  }
}
t.push((await eda.sch_PrimitiveComponent.getAll()).length);
return t;
