const log = [];
await eda.lib_Footprint.openInEditor('2167358dd6e24913', '4733ce801e684980972806423543309c');
await new Promise(r => setTimeout(r, 3500));
const mil = v => v * 39.3701;
const pads = [['1', 10, 10, 'RECT'], ['2', 10, -10, 'ELLIPSE'], ['3', -10, -5, 'ELLIPSE'], ['4', -10, 5, 'ELLIPSE']];
for (const [n, x, y, shape] of pads) {
  const dim = shape === 'RECT' ? [shape, mil(2.4), mil(2.4), 0] : [shape, mil(2.4), mil(2.4)];
  try {
    const p = await eda.pcb_PrimitivePad.create(12, n, mil(x), mil(-y), 0, dim, undefined, ['ROUND', mil(1.1)], 0, 0, 0, true);
    log.push('pad ' + n + ' ' + (p ? 'ok' : 'null'));
  } catch (e) { log.push('pad ' + n + ' ERR ' + e.message); }
}
try { log.push('save ' + await eda.pcb_Document.save()); } catch (e) { log.push('save ERR ' + e.message); }
for (const p of await eda.pcb_PrimitivePad.getAll()) log.push(p.getState_PadNumber() + ' ' + JSON.stringify(p.getState_Pad()) + ' ' + p.getState_X() + ',' + p.getState_Y());
return log;
