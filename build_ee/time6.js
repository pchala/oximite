const t = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
try { t.push('close ' + await eda.dmt_EditorControl.closeDocument('43af0b21ea7d8816')); } catch (e) { t.push('closeERR ' + e.message); }
await sleep(2000);
await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await sleep(4000);
const cs = await eda.sch_PrimitiveComponent.getAll();
t.push('n ' + cs.length);
t.push('del ' + await eda.sch_PrimitiveComponent.delete(cs[0].primitiveId));
t.push('after ' + (await eda.sch_PrimitiveComponent.getAll()).length);
return t;
