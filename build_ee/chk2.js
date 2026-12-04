const out = [];
await eda.dmt_EditorControl.openDocument('8a20eefaf240cbfb');
await new Promise(r => setTimeout(r, 2500));
for (const c of await eda.pcb_PrimitiveComponent.getAll()) {
  const d = c.getState_Designator();
  if (['C1', 'D1', 'T1'].includes(d)) {
    out.push(d + ' ' + JSON.stringify(c.getState_Footprint && c.getState_Footprint()) + ' ' + (c.getState_Name && c.getState_Name()));
    const pads = await eda.pcb_PrimitivePad.getAll(undefined, undefined, undefined, c.getState_PrimitiveId ? undefined : undefined);
  }
}
const ps = await eda.pcb_PrimitivePad.getAll();
const seen = new Set();
for (const p of ps) { const s = JSON.stringify(p.getState_Pad()); if (s.startsWith('["ELLIPSE"') && !seen.has(s)) { seen.add(s); out.push('ellipse ' + s + ' hole ' + JSON.stringify(p.getState_Hole())); } }
return out;
