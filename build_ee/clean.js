const t0 = Date.now();
const ids = (await eda.sch_PrimitiveComponent.getAll()).map(o => o.primitiveId);
try { await eda.sch_PrimitiveComponent.delete(ids); } catch (e) { for (const id of ids) await eda.sch_PrimitiveComponent.delete(id); }
const ws = (await eda.sch_PrimitiveWire.getAll()).map(o => o.primitiveId);
try { await eda.sch_PrimitiveWire.delete(ws); } catch (e) {}
for (const k of ['sch_PrimitiveRectangle', 'sch_PrimitiveText']) {
  try { const x = (await eda[k].getAll()).map(o => o.primitiveId); if (x.length) await eda[k].delete(x); } catch (e) {}
}
return [Date.now() - t0, (await eda.sch_PrimitiveComponent.getAll()).length, (await eda.sch_PrimitiveWire.getAll()).length, (await eda.sch_PrimitiveAttribute.getAll()).length];
