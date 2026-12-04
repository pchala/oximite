const out = [];
await eda.lib_Footprint.openInEditor('2167358dd6e24913', '4733ce801e684980972806423543309c');
await new Promise(r => setTimeout(r, 3500));
const map = { '1': '1', '5': '2', '7': '3', '8': '4' };
const pads = await eda.pcb_PrimitivePad.getAll();
for (const p of pads) {
  const n = p.getState_PadNumber();
  if (map[n] && map[n] !== n) { await eda.pcb_PrimitivePad.modify(p.getState_PrimitiveId(), { padNumber: '_' + map[n] }); }
}
for (const p of await eda.pcb_PrimitivePad.getAll()) {
  const n = p.getState_PadNumber();
  if (n.startsWith('_')) await eda.pcb_PrimitivePad.modify(p.getState_PrimitiveId(), { padNumber: n.slice(1) });
}
for (const p of await eda.pcb_PrimitivePad.getAll()) out.push(p.getState_PadNumber());
try { out.push(await eda.pcb_Document.save()); } catch (e) { out.push(String(e && e.message)); }
return out;
