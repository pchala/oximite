const out = [];
for (const q of ['0603WAF4222T5E', '0603WAF1372T5E', '0603WAF1781T5E', '0603WAF5761T5E', '2.54mm 1x4P pin header', 'PZ254V-11-04P', 'WS2812B-Mini']) {
  try { const r = await eda.lib_Device.search(q, undefined, undefined, undefined, 3); out.push([q, r.map(x => x.name + '|' + (x.supplierId || x.lcsc || ''))]); } catch (e) { out.push([q, String(e && e.message)]); }
}
return out;
