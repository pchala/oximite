import json
from collections import defaultdict
d = json.load(open('C:/Doc_my/____oximite/build_ee/netlist.json'))
p = defaultdict(set)
for n, ns in d['nets'].items():
    for x in ns:
        p[x['ref']].add(x['pin'])
for r in ['C1', 'C4', 'D1', 'D2', 'F1', 'J1', 'J10', 'J11', 'J12', 'Q1', 'RV1', 'T1', 'U1', 'U2', 'U4', 'U5', 'U6']:
    print(r, sorted(p[r], key=lambda s: (len(s), s)))
print(list(d['nets'])[:70])
