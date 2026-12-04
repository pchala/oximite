import json, re, subprocess, sys
sys.path.insert(0, r'C:\Doc_my\____oximite\build_ee')
import ee
sys.stdout.reconfigure(encoding='utf8', errors='replace')
src = open(ee.DIR + r'\build.js', encoding='utf8').read()
parts_json = re.match(r'\s*const parts = (.*?);\n', src).group(1)
tpl = open(ee.DIR + r'\grp_tpl.js', encoding='utf8').read().replace('__PARTS__', parts_json)
only = [int(a) for a in sys.argv[1:]] or range(10)
for gi in only:
    open(ee.DIR + r'\grp_run.js', 'w', encoding='utf8').write(tpl.replace('__GI__', str(gi)))
    r = ee.invoke(ee.DIR + r'\grp_run.js', 150)
    v = r.get('value')
    print(gi, [x for x in v if ' ok ' not in x or 'MISSING' in x] if isinstance(v, list) else str(r)[:300], flush=True)
