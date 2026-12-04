const t = [];
const cs = await eda.sch_PrimitiveComponent.getAll();
const o = cs.find(x => x.getState_Designator() === 'R14');
const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(o.primitiveId);
const ws = await eda.sch_PrimitiveWire.getAll();
const at = await eda.sch_PrimitiveAttribute.getAll();
for (const p of pins) {
  const x = p.getState_X(), y = p.getState_Y();
  const near = ws.filter(w => { const l = w.getState_Line(); const a = Array.isArray(l[0]) ? l.flat() : l; return a.some((v, i) => i % 2 === 0 && Math.abs(v - x) < 15 && Math.abs(a[i + 1] - y) < 15); });
  t.push('pin ' + p.getState_PinNumber() + ' wires ' + near.length + ' ' + JSON.stringify(near.map(w => w.getState_Net && w.getState_Net())));
  const labs = at.filter(a => { try { return Math.abs(a.getState_X() - x) < 25 && Math.abs(a.getState_Y() - y) < 25; } catch (e) { return false; } });
  t.push(' labels ' + labs.map(a => a.getState_Key() + '=' + a.getState_Value()).join('|'));
}
return t;
