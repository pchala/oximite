const out = [];
await eda.dmt_EditorControl.openDocument('8a20eefaf240cbfb');
await new Promise(r => setTimeout(r, 2500));
try { out.push('sync ' + await eda.pcb_Document.importChanges(undefined, true)); } catch (e) { out.push('syncERR ' + e.message); }
for (const c of await eda.pcb_PrimitiveComponent.getAll()) {
  if (c.getState_Designator() === 'T1') {
    const id = c.getState_PrimitiveId();
    const pads = (await eda.pcb_PrimitivePad.getAll()).filter(p => p.getState_ParentComponentPrimitiveId && p.getState_ParentComponentPrimitiveId() === id);
    out.push('T1 pads ' + pads.map(p => p.getState_PadNumber() + JSON.stringify(p.getState_Pad())).join(' '));
  }
}
return out;
