import json, urllib.request, sys
sys.stdout.reconfigure(encoding='utf8', errors='replace')
def q(body):
    req = urllib.request.Request('https://jlcpcb.com/api/overseas-pcb-order/v1/shoppingCart/smtGood/selectSmtComponentList/v2',
        data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0'})
    return json.loads(urllib.request.urlopen(req, timeout=20).read().decode())
r = q({'keyword': '100k 0603', 'currentPage': 1, 'pageSize': 3, 'searchSource': 'search', 'componentLibraryType': 'base', 'stockFlag': True, 'firstSortName': 'Resistors'})
l = r['data']['componentPageInfo']['list']
print(r['data']['componentPageInfo']['total'], len(l))
x = l[0]
print({k: (v if not isinstance(v, (list, dict)) else '...') for k, v in x.items()})
print([c.get('productPrice') for c in x['componentPrices'][:2]], x.get('attributes'))
