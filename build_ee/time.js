const t = []; let t0 = Date.now(); const lap = n => { t.push(n + ' ' + (Date.now() - t0)); t0 = Date.now(); };
const c = await eda.sch_PrimitiveComponent.getAll(); lap('getAll ' + c.length);
const w = await eda.sch_PrimitiveWire.getAll(); lap('wires ' + w.length);
const a = await eda.sch_PrimitiveAttribute.getAll(); lap('attrs ' + a.length);
const r = await eda.lib_Device.getByLcscIds(['C7471857']); lap('getByLcsc');
const s = await eda.lib_Device.search('Hahn BV EI 305 2W', '4733ce801e684980972806423543309c', undefined, undefined, 3); lap('searchT1 ' + (s && s.length));
return t;
