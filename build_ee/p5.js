await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await new Promise(r => setTimeout(r, 1500));
const n = JSON.parse(await eda.sch_Netlist.getNetlist());
const out = { keys: Object.keys(n) };
const c = n.components[Object.keys(n.components)[0]];
out.compKeys = Object.keys(c);
out.pinInfo = JSON.stringify(c.pinInfoMap).slice(0, 300);
const d1 = Object.values(n.components).find(x => x.props.Designator === 'D1');
out.d1 = JSON.stringify(d1.pinInfoMap);
for (const k of Object.keys(n)) if (!['components', 'version', 'projectId'].includes(k)) { const v = n[k]; out[k] = JSON.stringify(Array.isArray(v) ? v.slice(0, 2) : Object.fromEntries(Object.entries(v).slice(0, 2))).slice(0, 500); }
return JSON.stringify(out).slice(0, 3000);
