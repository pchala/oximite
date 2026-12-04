import sys, json
sys.stdout.reconfigure(encoding='utf8')
sys.path.insert(0, 'C:/Doc_my/____oximite/tools/easyeda-mcp')
from easyeda_mcp import parts
for q in ('10k 0603', '300R 0603', 'BTA16'):
    for r in parts.search(q, limit=3):
        print(q, '|', r['lcsc'], r['library'], r['package'], r['unit_price_usd'], r['stock'], r['score'])
