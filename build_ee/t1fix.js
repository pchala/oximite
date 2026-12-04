const out = [];
await eda.lib_Footprint.openInEditor('2167358dd6e24913', '4733ce801e684980972806423543309c');
await new Promise(r => setTimeout(r, 3500));
const m = 1 / 0.0254, PAD = 2.4 * m, D = 1.1 * m;
for (const p of await eda.pcb_PrimitivePolyline.getAll()) await eda.pcb_PrimitivePolyline.delete(p.getState_PrimitiveId());
const spec = { '1': [10, 10, 'RECT'], '2': [10, -10, 'ELLIPSE'], '3': [-10, -5, 'ELLIPSE'], '4': [-10, 5, 'ELLIPSE'] };
const old = await eda.pcb_PrimitivePad.getAll();
const info = old.map(p => p.getState_PadNumber() + ':' + p.getState_X() + ',' + p.getState_Y());
out.push(info.join(' '));
for (const p of old) await eda.pcb_PrimitivePad.delete(p.getState_PrimitiveId());
for (const n of Object.keys(spec)) {
  const s = spec[n];
  const shape = s[2] === 'RECT' ? ['RECT', PAD, PAD, 0] : ['ELLIPSE', PAD, PAD];
  try { const r = await eda.pcb_PrimitivePad.create(11, n, s[0] * m, s[1] * m, 0, shape, '', ['ROUND', D]); out.push('pad ' + n + (r ? ' ok' : ' undef')); } catch (e) { out.push('padERR ' + n + ' ' + String(e && e.message)); }
}
const hx = 13.9 * m, hy = 16.4 * m;
try {
  const poly = eda.pcb_MathPolygon.createPolygon([-hx, -hy, 'L', hx, -hy, hx, hy, -hx, hy, -hx, -hy]);
  const r = await eda.pcb_PrimitivePolyline.create('', 3, poly, 10);
  out.push('poly ' + (r ? 'ok' : 'undef'));
} catch (e) { out.push('polyERR ' + String(e && e.message)); }
for (const p of await eda.pcb_PrimitivePad.getAll()) out.push('pad ' + p.getState_PadNumber() + ' ' + JSON.stringify(p.getState_Pad()) + ' ' + p.getState_X() + ',' + p.getState_Y() + ' L' + p.getState_Layer());
out.push('poly ' + (await eda.pcb_PrimitivePolyline.getAll()).length);
try { out.push(String(await eda.pcb_Document.save())); } catch (e) { out.push('saveERR ' + String(e && e.message)); }
return out;
