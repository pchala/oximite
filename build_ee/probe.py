import subprocess, sys
sys.stdout.reconfigure(encoding='utf8', errors='replace')
EXE = r'C:\Users\skarneichik\AppData\Local\Programs\easyeda-pro\easyeda-pro.exe'
for q in ('DRC', 'Gerber', 'screenshot', 'exportBom'):
    p = subprocess.run([EXE, 'doc', 'api', '--search', q], capture_output=True, text=True, encoding='utf8', errors='replace')
    print('==', q); print((p.stdout or p.stderr)[:900])
