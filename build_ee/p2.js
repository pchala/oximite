await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await new Promise(r => setTimeout(r, 1500));
const at = Array.from(await eda.sch_PrimitiveAttribute.getAll());
const a = at.find(x => { try { return x.getState_Key() === 'Name'; } catch (e) { return false; } }) || at[0];
const proto = Object.getOwnPropertyNames(Object.getPrototypeOf(a)).filter(n => n.startsWith('getState'));
const out = { n: at.length, proto, sample: {} };
for (const m of proto) { try { out.sample[m] = a[m](); } catch (e) {} }
const w = (await eda.sch_PrimitiveWire.getAll())[0];
out.wireProto = Object.getOwnPropertyNames(Object.getPrototypeOf(w)).filter(n => n.startsWith('getState'));
return JSON.stringify(out).slice(0, 2500);
