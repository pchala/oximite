const out = [];
for (const u of ['6786f0f40a5844afabb3281cdd2e4786', 'a2ce31447c9249d2b679595c12caa3c4']) {
  try { const p = await eda.sch_PrimitiveComponent; const r = await eda.lib_Symbol.get(u, '0819f05c4eef4c71ace90d822a990e87'); out.push([u, JSON.stringify(r).slice(0, 600)]); } catch (e) { out.push([u, String(e && e.message)]); }
}
return out;
