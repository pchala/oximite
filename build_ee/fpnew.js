const back = String(await eda.lib_Footprint.getDocumentSource('2167358dd6e24913', '4733ce801e684980972806423543309c'));
return back.split('\n').filter(l => !/"LAYER"/.test(l.slice(0, 60))).map(l => l.slice(0, 260));
