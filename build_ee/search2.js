const qs = ['DF06S','DF06S-T','B2B-XH-A','fuse holder 5x20 clip','spade 6.35 PCB','Faston 6.3mm tab PCB','X2 22nF 275VAC','MKP 0.022uF 310VAC','EI30 transformer PCB','Raspberry Pi Pico 2 header','2x20 pin header 2.54','S14K275','TVR14471'];
const out = {};
for (const q of qs) {
  try {
    const r = await eda.lib_Device.search(q, undefined, undefined, undefined, 4);
    out[q] = (r || []).slice(0, 4).map(d => [d.name, d.otherProperty?.supplierId, d.footprint?.name || '', d.libraryUuid.slice(0,4)].join('|'));
  } catch (e) { out[q] = 'ERR ' + e.message; }
}
return out;
