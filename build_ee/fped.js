const LIB = '4733ce801e684980972806423543309c', NEW = '2167358dd6e24913';
const log = [];
await eda.lib_Footprint.openInEditor(NEW, LIB);
await new Promise(r => setTimeout(r, 3000));
try { log.push(await eda.dmt_SelectControl.getCurrentDocumentInfo()); } catch (e) { log.push('cur ' + e); }
log.push(eda.pcb_PrimitivePad.create.toString().slice(0, 500));
log.push(eda.pcb_PrimitivePolyline.create.toString().slice(0, 300));
return log;
