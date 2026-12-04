const c = (await eda.pcb_PrimitiveComponent.getAll()).find(x => x.getState_Designator() === 'T1');
const cm = c.getState_Component();
const d = await eda.lib_Device.get(cm.uuid, cm.libraryUuid);
const fp = c.getState_Footprint();
const fs = String(await eda.lib_Footprint.getDocumentSource(fp.uuid, fp.libraryUuid));
let ss = null;
try {
  const sy = d.association.symbol;
  ss = String(await eda.lib_Symbol.getDocumentSource(sy.uuid, sy.libraryUuid || cm.libraryUuid));
} catch (e) { ss = String(e); }
return { d, fs, ss };
