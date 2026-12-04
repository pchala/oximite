const src = String(await eda.lib_Symbol.getDocumentSource('9a135f5f2775eda5', '0819f05c4eef4c71ace90d822a990e87'));
const d = await eda.lib_Device.get('7f5d5995cefb8754', '0819f05c4eef4c71ace90d822a990e87');
const libs = await eda.lib_LibrariesList.getAllLibrariesList();
return { src: src.split('\n').filter(l => !/"LAYER"/.test(l)).map(l => l.slice(0, 500)), d, libs };
