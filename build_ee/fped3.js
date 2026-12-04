const mil = v => v * 39.3701;
const log = [];
try {
  const p = await eda.pcb_PrimitivePad.create(12, '1', mil(10), mil(-10), 0, ['RECT', mil(2.4), mil(2.4), 0], undefined, ['ROUND', mil(1.1)], 0, 0, 0, true);
  log.push(p ? 'ok' : 'null');
} catch (e) { log.push('ERR ' + e.message); }
log.push('save ' + await eda.pcb_Document.save());
const all = await eda.pcb_PrimitivePad.getAll();
log.push(all.map(p => [p.getState_PadNumber(), p.getState_X(), p.getState_Y()].join(':')));
return log;
