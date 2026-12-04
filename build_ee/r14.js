const t = [];
const cs = await eda.sch_PrimitiveComponent.getAll();
t.push('n ' + cs.length);
const r = cs.filter(x => ['R14','R11','R12','R25','U4','C4','D2','R2'].includes(x.getState_Designator()));
t.push('found ' + r.map(x => x.getState_Designator()).join(','));
for (const o of cs.filter(x => x.getState_Designator() === 'R14')) {
  const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(o.primitiveId);
  t.push(pins.map(p => p.getState_PinNumber() + '@' + p.getState_X() + ',' + p.getState_Y()).join(' '));
}
const w = await eda.sch_PrimitiveWire.getAll(); t.push('wires ' + w.length);
return t;
