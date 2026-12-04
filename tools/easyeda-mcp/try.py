import sys, json
sys.stdout.reconfigure(encoding='utf8')
sys.path.insert(0, 'C:/Doc_my/____oximite/tools/easyeda-mcp')
from easyeda_mcp import server as s, client, js
name = sys.argv[1]
args = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
if name == 'probe':
    print(client.run_js(js.SCH_NETLIST_PROBE, doc='sch'))
else:
    r = getattr(s, name)(**args)
    print(json.dumps(r, ensure_ascii=False)[:3000])
