const out = [];
for (const q of ['C54444823', 'C5255305']) {
  const r = await eda.lib_Device.getByLcscIds([q]);
  const d = Array.isArray(r) ? r[0] : r;
  out.push(q + ' ' + (d ? d.name + ' | ' + (d.footprintName || JSON.stringify(d.footprint || d.association && d.association.footprint)) + ' | ' + d.uuid : 'none'));
}
const s = await eda.lib_Device.search('DF06S-T', undefined, undefined, undefined, 5);
out.push('search ' + s.map(x => x.name + '|' + x.supplierId + '|' + x.uuid + '|' + x.footprintName).join(' ; '));
return out;
