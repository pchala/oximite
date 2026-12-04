import json
d = json.load(open('C:/Doc_my/____oximite/build_ee/netlist.json'))
for n, ns in d['nets'].items():
    if n.startswith('/AC') or n in ('/ZC', '/HEAT_CTL', '/PUMP_CTL', '/VALVE_CTL', '/VUNREG'):
        print(n, [x['ref'] + '.' + x['pin'] for x in ns])
