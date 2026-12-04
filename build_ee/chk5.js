const out = [];
const ids = ['C22469446','C3014301','C48641712','C42391661','C42391660','C2691448','C7471857','C2842988','C20626100','C5255305','C54444823','C42391662','C19077497','C22371519','C3025164','C2907569'];
for (const q of ids) {
  try { const r = await eda.lib_Device.getByLcscIds([q]); const d = Array.isArray(r) ? r[0] : r; out.push(q + ' ' + (d ? 'OK ' + d.name : 'none')); } catch (e) { out.push(q + ' ERR ' + e.message); }
}
return out;
