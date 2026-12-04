const r = {
  w: eda.lib_Symbol.generateSymbolByWizard.toString().slice(0, 1200),
  s: eda.lib_Symbol.create.toString().slice(0, 500),
  g: eda.lib_Footprint.get.toString().slice(0, 300),
  ss: eda.lib_Symbol.search.toString().slice(0, 300),
};
const l = await eda.lib_Footprint.get('63aefb78f63ac565', '4733ce801e684980972806423543309c');
r.fp = l;
return r;
