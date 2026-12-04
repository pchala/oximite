const out = [];
const qs = ['223K 275VAC', 'MPX-223K275VAC', 'X2 22nF 275VAC', '安规电容 223K 275V', 'MKP-X2 0.022uF', '100Ω 1W ±5% 2512', '100Ω 2512 1W', '100R 1W 金属膜', '1217167-1'];
for (const q of qs) {
  try { const r = await eda.lib_Device.search(q, undefined, undefined, undefined, 8); out.push(q + ' => ' + r.map(x => x.name + '|' + (x.supplierId || x.lcsc || '') + '|' + (x.footprintName || '')).join(' ; ')); } catch (e) { out.push(q + ' ERR ' + String(e && e.message)); }
}
return out;
