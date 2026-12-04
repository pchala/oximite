const log = [];
const mil = v => v * 39.3701;
const pads = [['1', 10, 10, 'RECT'], ['5', 10, -10, 'ELLIPSE'], ['7', -10, -5, 'ELLIPSE'], ['8', -10, 5, 'ELLIPSE']];
for (const [n, x, y, shape] of pads) {
  try {
    const p = await eda.pcb_PrimitivePad.create(12, n, mil(x), mil(-y), 0, [shape, mil(2.4), mil(2.4)], undefined, ['ROUND', mil(1.1)], 0, 0, 0, true);
    log.push('pad ' + n + ' ' + (p ? 'ok' : 'null'));
  } catch (e) { log.push('pad ' + n + ' ERR ' + e.message); }
}
try { log.push('save ' + await eda.pcb_Document.save()); } catch (e) { log.push('save ERR ' + e.message); }
const all = await eda.pcb_PrimitivePad.getAll();
log.push('pads now ' + all.length);
return log;

