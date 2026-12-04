try { await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816'); } catch (e) {}
await new Promise(r => setTimeout(r, 2000));
const r = {};
try {
  const nl = await eda.sch_Netlist.getNetlist();
  const s = typeof nl === 'string' ? nl : JSON.stringify(nl);
  r.len = s.length;
  r.vun = (s.match(/.{0,200}VUNREG.{0,200}/) || [''])[0];
  r.sample = s.slice(0, 400);
} catch (e) { r.err = String(e); }
const labs = [];
try {
  for (const a of Array.from((await eda.sch_PrimitiveAttribute.getAll()) || [])) {
    const k = a.getState_Key && a.getState_Key(); const v = a.getState_Value && a.getState_Value();
    if (k === 'Name' && ['L', 'VUNREG', 'TR_SEC_A'].includes(v)) labs.push(v + '@' + Math.round(a.getState_X()) + ',' + Math.round(a.getState_Y()));
  }
} catch (e) { labs.push('laberr ' + e); }
r.labs = labs;
return r;
