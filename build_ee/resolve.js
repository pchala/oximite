const ids = {
  R1k0603: 'C21190', R10k: 'C25804', R100k: 'C25803', R1k8: 'C4177', R330: 'C23138',
  R120: 'C17437', R100_1206: 'C17901', R300: 'C17887', R1k1206: 'C4410',
  C100n: 'C14663', C1n: 'C1588', C10n: 'C57112', D1: 'C54444823', D2: 'C5875723',
  Q: 'C9100', U1: 'C20612591', U2: 'C410939', U4: 'C19864', U5: 'C53183920',
  C1: 'C45068', RV1: 'C2839517', J10: 'C157972', J11: 'C144394'
};
const out = {};
const r = await eda.lib_Device.getByLcscIds(Object.values(ids));
const arr = Array.isArray(r) ? r : [r];
for (const d of arr) {
  if (!d) continue;
  out[d.otherProperty?.supplierId || d.name] = { name: d.name, uuid: d.uuid, lib: d.libraryUuid, sym: d.symbol, fp: d.footprint };
}
return { sys: await eda.lib_LibrariesList.getSystemLibraryUuid(), out };
