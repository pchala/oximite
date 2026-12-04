await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await new Promise(r => setTimeout(r, 2000));
const out = {};
try { const n = await eda.sch_Netlist.getNetlist(); out.type = typeof n; out.len = n && n.length; out.head = String(typeof n === 'string' ? n : JSON.stringify(n)).slice(0, 700); } catch (e) { out.err = String(e); }
const wires = Array.from(await eda.sch_PrimitiveWire.getAll());
const w = wires.find(x => { const l = x.getState_Line(); return JSON.stringify(l).includes('1533.5'); });
out.w = w ? [w.getState_Line(), w.getState_Net()] : wires.slice(0, 2).map(x => [x.getState_Line(), x.getState_Net()]);
return JSON.stringify(out).slice(0, 2500);
