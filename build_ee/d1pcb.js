try { await eda.dmt_EditorControl.openDocument('8a20eefaf240cbfb'); } catch (e) {}
await new Promise(r => setTimeout(r, 2000));
const out = [];
const all = await eda.pcb_PrimitiveComponent.getAll();
if (!all) return 'no pcb comps';
for (const c of Array.from(all)) {
  const d = c.getState_Designator();
  if (!['D1', 'C1', 'U5', 'T1', 'R1', 'C5'].includes(d)) continue;
  try {
    const pads = Array.from((await eda.pcb_PrimitiveComponent.getAllPinsByPrimitiveId(c.getState_PrimitiveId())) || []);
    out.push(d + ' ' + pads.map(p => p.getState_PadNumber() + ':' + p.getState_Net()).join(' '));
  } catch (e) { out.push(d + ' err ' + e); }
}
return out;
