import json
v = json.load(open('t1e.json', encoding='utf8'))['value']
s = v['fs']
out = []
for l in s.split('\n'):
    if '"LAYER"' in l[:60] or 'LAYER' in l[:50]:
        continue
    out.append(l[:900])
open('fs_view.txt', 'w', encoding='utf8').write('\n'.join(out))
print(len(s), len(out))
