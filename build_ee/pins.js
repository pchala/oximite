await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await new Promise(r => setTimeout(r, 2000));
const t = (await eda.sch_PrimitiveComponent.getAll()).find(x => x.getState_Designator() === 'T1');
const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(t.getState_PrimitiveId());
return pins.map(p => [p.getState_PinNumber(), p.getState_PinName && p.getState_PinName(), p.getState_X(), p.getState_Y()]);
