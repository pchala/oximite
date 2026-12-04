const t = []; let t0 = Date.now();
const cs = await eda.sch_PrimitiveComponent.getAll();
for (const o of cs.slice(0, 3)) { await eda.sch_PrimitiveComponent.delete(o.primitiveId); t.push('comp ' + (Date.now() - t0)); t0 = Date.now(); }
const ws = await eda.sch_PrimitiveWire.getAll();
for (const o of ws.slice(0, 5)) { await eda.sch_PrimitiveWire.delete(o.primitiveId); t.push('wire ' + (Date.now() - t0)); t0 = Date.now(); }
const at = await eda.sch_PrimitiveAttribute.getAll();
for (const o of at.slice(0, 5)) { try { await eda.sch_PrimitiveAttribute.delete(o.primitiveId); } catch (e) { t.push('attrERR'); } t.push('attr ' + (Date.now() - t0)); t0 = Date.now(); }
t.push((await eda.sch_PrimitiveComponent.getAll()).length + ' ' + (await eda.sch_PrimitiveWire.getAll()).length + ' ' + (await eda.sch_PrimitiveAttribute.getAll()).length);
return t;
