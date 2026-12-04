const LIB = '4733ce801e684980972806423543309c';
const out = {};
try { const r = await eda.lib_Device.search('BV EI 305', LIB, undefined, undefined, 5); out.s = r.map(x => ({ u: x.uuid, l: x.libraryUuid, n: x.name })); } catch (e) { out.e1 = String(e && e.message); }
try { out.list = (await eda.lib_Device.getList?.(LIB)); } catch (e) { out.e2 = String(e && e.message); }
try { const d = await eda.lib_Device.get('8cfc01c86ddc9c4b', LIB); out.d = d; } catch (e) { out.e3 = JSON.stringify(e, Object.getOwnPropertyNames(e || {})); }
return out;
