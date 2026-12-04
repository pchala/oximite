const out = [];
await eda.lib_Footprint.openInEditor('2167358dd6e24913', '4733ce801e684980972806423543309c');
await new Promise(r => setTimeout(r, 3500));
for (const p of await eda.pcb_PrimitivePad.getAll()) out.push('pad ' + p.getState_PadNumber() + ' x=' + p.getState_X() + ' y=' + p.getState_Y() + ' hole=' + JSON.stringify(p.getState_Hole()) + ' pad=' + JSON.stringify(p.getState_Pad()));
const ls = await eda.pcb_PrimitiveLine.getAll();
out.push('lines ' + ls.length);
for (const l of ls.slice(0, 12)) out.push('line L' + l.getState_Layer() + ' ' + l.getState_StartX() + ',' + l.getState_StartY() + ' ' + l.getState_EndX() + ',' + l.getState_EndY());
return out;
