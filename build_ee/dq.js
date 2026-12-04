const d = await eda.lib_Device.get('1535891fde4a61ae', '4733ce801e684980972806423543309c').catch(e => String(e && e.message));
const r = await eda.lib_Device.search('Hahn BV EI 305 2W', '4733ce801e684980972806423543309c', undefined, undefined, 3);
return [JSON.stringify(d).slice(0, 800), JSON.stringify(r).slice(0, 800), Object.getOwnPropertyNames(Object.getPrototypeOf(eda.lib_Device))];
