await eda.dmt_EditorControl.openDocument('8a20eefaf240cbfb');
await new Promise(r => setTimeout(r, 1000));
const a = await eda.pcb_PrimitiveComponent.getAll();
const reg = await eda.pcb_PrimitiveRegion.getAll();
let maxX = -1e9, minX = 1e9;
for (const c of a) { maxX = Math.max(maxX, c.getState_X()); minX = Math.min(minX, c.getState_X()); }
return { parts: a.length, regions: reg.length, minX, maxX, sample: a.slice(0, 8).map(c => c.getState_Designator() + ' ' + Math.round(c.getState_X()) + ',' + Math.round(c.getState_Y())) };
