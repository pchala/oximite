try { await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816'); } catch (e) {}
await new Promise(r => setTimeout(r, 2000));
const ends = [];
for (const w of Array.from((await eda.sch_PrimitiveWire.getAll()) || [])) {
  const l = w.getState_Line(); const a = Array.isArray(l[0]) ? l.flat() : l;
  for (let i = 0; i + 1 < a.length; i += 2) ends.push([a[i], a[i + 1]]);
}
const del = [], keep = [];
for (const a of Array.from((await eda.sch_PrimitiveAttribute.getAll()) || [])) {
  let k, v, x, y, id;
  try { k = a.getState_Key(); v = a.getState_Value(); x = a.getState_X(); y = a.getState_Y(); id = a.getState_PrimitiveId ? a.getState_PrimitiveId() : a.primitiveId; } catch (e) { continue; }
  if (k !== 'Name') continue;
  const near = ends.some(([ex, ey]) => Math.abs(ex - x) < 3 && Math.abs(ey - y) < 3);
  if (near) { keep.push(v); continue; }
  try { if (await eda.sch_PrimitiveAttribute.delete(id)) del.push(v + '@' + Math.round(x) + ',' + Math.round(y)); } catch (e) { del.push('fail ' + v); }
}
return { kept: keep.length, deleted: del };
