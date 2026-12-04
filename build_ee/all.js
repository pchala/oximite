try { await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816'); } catch (e) {}
await new Promise(r => setTimeout(r, 2000));
return Array.from(await eda.sch_PrimitiveComponent.getAll()).map(c => c.getState_Designator() + '@' + Math.round(c.getState_X()) + ',' + Math.round(c.getState_Y())).sort().join(' ');
