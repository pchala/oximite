const t = [];
const o = (await eda.sch_PrimitiveComponent.getAll()).find(x => x.getState_Designator() === 'D1');
let pins = [];
try { pins = Array.from((await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(o.primitiveId)) || []); } catch (e) { t.push('pinerr ' + e); }
const px = pins.map(p => [p.getState_PinNumber(), p.getState_X(), p.getState_Y()]);
t.push(px.map(p => p.join(',')).join(' | '));
let ws = [];
try { ws = Array.from((await eda.sch_PrimitiveWire.getAll()) || []); } catch (e) { t.push('wireerr ' + e); }
for (const w of ws) {
  try {
    const l = w.getState_Line(); const a = Array.isArray(l[0]) ? l.flat() : l;
    const hit = px.filter(([n, x, y]) => a.some((v, i) => i % 2 === 0 && Math.abs(v - x) < 1 && Math.abs(a[i + 1] - y) < 1)).map(p => p[0]);
    if (hit.length) t.push('pin ' + hit + ' net=' + w.getState_Net() + ' line=' + JSON.stringify(a));
  } catch (e) { t.push('werr ' + e); }
}
return t;
