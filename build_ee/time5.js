const t = [];
const cs = await eda.sch_PrimitiveComponent.getAll();
const o = cs[0];
t.push(Object.getOwnPropertyNames(Object.getPrototypeOf(o)).filter(n => /Lock|Locked/i.test(n)).join(','));
try { t.push('lock ' + o.getState_PrimitiveLock()); } catch (e) { t.push('lockERR ' + e.message); }
try { t.push('mods ' + JSON.stringify(await eda.sys_Environment.getEditorCurrentVersion())); } catch (e) {}
try { const r = await eda.sch_PrimitiveComponent.modify(o.primitiveId, { designator: 'J1' }); t.push('modify ' + (r && r.getState_Designator ? r.getState_Designator() : r)); } catch (e) { t.push('modERR ' + e.message); }
try { t.push('sel ' + await eda.sch_SelectControl.doSelectPrimitives([o.primitiveId])); t.push('delSel ' + await eda.sch_SelectControl.doDeleteSelected?.()); } catch (e) { t.push('selERR ' + e.message); }
t.push((await eda.sch_PrimitiveComponent.getAll()).length);
return t;
