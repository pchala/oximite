const out = [];
for (const q of ['transformer 2 winding', 'Transformer_1P_1S', 'EI transformer', '变压器 4P']) {
  try { const r = await eda.lib_Symbol.search(q, undefined, undefined, undefined, 8); out.push([q, r.map(x => x.name + '|' + x.uuid + '|' + x.libraryUuid)]); } catch (e) { out.push([q, String(e && e.message)]); }
}
return out;
