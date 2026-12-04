const c = await eda.sch_PrimitiveComponent.getAll();
const ds = c.map(x => x.getState_Designator()).sort();
return c.length + ' ' + ds.join(',');
