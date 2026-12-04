await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await new Promise(r => setTimeout(r, 2000));
const t = (await eda.sch_PrimitiveComponent.getAll()).find(x => x.getState_Designator() === 'T1');
const o = { keys: Object.getOwnPropertyNames(Object.getPrototypeOf(t)).filter(n => /^get/.test(n)) };
const cm = t.getState_Component(), sy = t.getState_Symbol ? t.getState_Symbol() : null;
o.cm = cm; o.sy = sy;
const d = await eda.lib_Device.get(cm.uuid, cm.libraryUuid);
o.d = d;
const symRef = sy || (d && d.association && d.association.symbol);
if (symRef) {
  const src = String(await eda.lib_Symbol.getDocumentSource(symRef.uuid, symRef.libraryUuid || cm.libraryUuid));
  o.src = src.split('\n').filter(l => !/"LAYER"|"DOCHEAD"/.test(l)).map(l => l.slice(0, 350));
}
return o;
