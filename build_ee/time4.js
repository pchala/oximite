const t = [];
const cs = await eda.sch_PrimitiveComponent.getAll();
for (const o of cs.slice(0, 6)) {
  const id = o.primitiveId; const d = o.getState_Designator();
  let r1, r2;
  try { r1 = await eda.sch_PrimitiveComponent.delete(id); } catch (e) { r1 = 'E:' + e.message; }
  try { r2 = await eda.sch_PrimitiveComponent.delete([id]); } catch (e) { r2 = 'E:' + e.message; }
  t.push(d + ' ' + id + ' ' + r1 + ' ' + r2);
}
t.push((await eda.sch_PrimitiveComponent.getAll()).length);
return t;
