try { await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816'); } catch (e) {}
await new Promise(r => setTimeout(r, 2000));
const t = [];
for (const c of Array.from(await eda.sch_PrimitiveComponent.getAll())) {
  const x = c.getState_X(), y = c.getState_Y();
  if (y < 600 && x < 600) t.push(c.getState_Designator() + '@' + Math.round(x) + ',' + Math.round(y));
}
for (const w of Array.from(await eda.sch_PrimitiveWire.getAll())) {
  const l = w.getState_Line(); const a = Array.isArray(l[0]) ? l.flat() : l;
  if (Math.abs(a[0] - 120.5) < 1 && a[1] > 150 && a[1] < 200) t.push('wire ' + w.getState_Net() + ' ' + JSON.stringify(a));
}
return t;
