import json
d = json.load(open('C:/Doc_my/____oximite/build_ee/netlist.json'))
for n, ns in d['nets'].items():
    if any(x['ref'] == 'J10' or x['ref'] in ('R15','R16','R17','R18','R19','R20','R21','R22','R23','R24') for x in ns) or 'BTN' in n or 'WS2812' in n:
        print(n, [x['ref'] + '.' + x['pin'] for x in ns])
