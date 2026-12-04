"""Run a JS file in the EasyEDA Pro session and print a compact result.

Usage: python ee.py script.js [timeout_s]   (blocks until done)
       python ee.py --build                 (gen.py + build.js, prints only problem lines)
"""
import json, subprocess, sys

sys.stdout.reconfigure(encoding='utf8', errors='replace')

EXE = r'C:\Users\skarneichik\AppData\Local\Programs\easyeda-pro\easyeda-pro.exe'
SID = 'a62255f7-a693-432c-a9e4-62edcffd3640'
DIR = r'C:\Doc_my\____oximite\build_ee'


def invoke(js, timeout=120):
    p = subprocess.run([EXE, 'invoke', '--session', SID, '--code-file', js, '--timeout', str(timeout * 1000)],
                       capture_output=True, text=True, encoding='utf8', errors='replace')
    out = p.stdout.strip()
    try:
        return json.loads(out[out.index('{'):])
    except Exception:
        return {'raw': out[-1500:], 'err': p.stderr.strip()[-800:]}


def show(r):
    v = r.get('value')
    if isinstance(v, list) and v and all(isinstance(x, str) for x in v) and any(' ok ' in x for x in v):
        bad = [x for x in v if ' ok ' not in x or 'MISSING' in x or x.startswith(('T1', 'UNGROUPED'))]
        print(len(v), 'entries; problems:')
        print('\n'.join(bad) if bad else 'none')
    else:
        print(json.dumps(v if v is not None else r, ensure_ascii=False, indent=0)[:4000])


if __name__ == '__main__':
    if sys.argv[1] == '--build':
        subprocess.run([sys.executable, DIR + r'\gen.py'], check=True)
        show(invoke(DIR + r'\build.js', 500))
    else:
        show(invoke(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 120))
