await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await new Promise(r => setTimeout(r, 1500));
const out = {};
for (const k of ['sch_PrimitiveRectangle', 'sch_PrimitiveText']) {
  const l = Array.from(await eda[k].getAll()); out[k] = l.length;
  if (l[0]) { const o = {}; for (const m of Object.getOwnPropertyNames(Object.getPrototypeOf(l[0]))) if (m.startsWith('getState')) { try { o[m.slice(9)] = l[0][m](); } catch (e) {} } out[k + 'S'] = o; }
}
const at = Array.from(await eda.sch_PrimitiveAttribute.getAll());
const nl = at.filter(a => { try { return a.getState_Key() === 'NET' || a.getState_Key() === 'Net'; } catch (e) { return false; } });
out.netAttr = nl.length;
return JSON.stringify(out).slice(0, 2000);
