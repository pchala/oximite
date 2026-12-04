const SYS = '0819f05c4eef4c71ace90d822a990e87', LIB = '4733ce801e684980972806423543309c';
const out = {};
const d = await eda.lib_Device.get('6eb8175dbaef4f1ea4f13f7667001a72', SYS);
const assoc = { symbolType: 2, symbolUuid: '6786f0f40a5844afabb3281cdd2e4786', symbol: { uuid: '6786f0f40a5844afabb3281cdd2e4786', libraryUuid: SYS, type: 2 }, footprintUuid: '2167358dd6e24913', footprint: { uuid: '2167358dd6e24913', libraryUuid: LIB }, images: [] };
const prop = Object.assign({}, d.property, { name: 'Hahn BV EI 305 2W', designator: 'T?', manufacturer: 'Hahn', manufacturerId: 'BV EI 305 8022' });
prop.otherProperty = Object.assign({}, d.property.otherProperty, { Footprint: '2167358dd6e24913', '3D Model': '', '3D Model Title': '' });
try {
  out.created = await eda.lib_Device.create(LIB, 'Hahn BV EI 305 2W', undefined, assoc, 'Hahn BV EI 305 8022 transformer, 2 windings', prop);
} catch (e) { out.err = String(e && e.message || JSON.stringify(e)); }
return out;
