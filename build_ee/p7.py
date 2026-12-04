import json, urllib.request, sys
sys.stdout.reconfigure(encoding='utf8', errors='replace')
def get(u):
    try:
        return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=20).read().decode()[:600]
    except Exception as e:
        return 'ERR ' + str(e)
print(get('https://jlcsearch.tscircuit.com/api/search?q=1k+0603&limit=3&package=0603'))
print(get('https://jlcsearch.tscircuit.com/resistors/list.json?package=0603&resistance=1000&is_basic=true&limit=2')[:400])
req = urllib.request.Request('https://jlcpcb.com/api/overseas-pcb-order/v1/shoppingCart/smtGood/selectSmtComponentList/v2',
    data=json.dumps({'keyword': 'C21190', 'currentPage': 1, 'pageSize': 2, 'searchSource': 'search'}).encode(),
    headers={'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0'})
try:
    print(urllib.request.urlopen(req, timeout=20).read().decode()[:700])
except Exception as e:
    print('JLC ERR', e)
