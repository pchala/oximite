const out = [];
const ps = await eda.pcb_PrimitivePad.getAll();
for (const p of ps) out.push('pad ' + p.getState_PadNumber() + ' ' + JSON.stringify(p.getState_Pad()) + ' ' + JSON.stringify(p.getState_Hole()) + ' ' + p.getState_X() + ',' + p.getState_Y() + ' L' + p.getState_Layer());
out.push('n=' + ps.length + ' poly=' + (await eda.pcb_PrimitivePolyline.getAll()).length);
const pl = await eda.pcb_PrimitivePolyline.getAll();
for (const p of pl) out.push('poly L' + p.getState_Layer() + ' ' + JSON.stringify(p.getState_Polygon && p.getState_Polygon().polygon || p.getState_Polygon()));
return out;
