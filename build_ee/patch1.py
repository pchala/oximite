s = open('gen.py', encoding='utf8').read()
for a, b in [("'C9100'", "'C7471857'"), ("'C410939'", "'C22469446'"), ("'C19864'", "'C3014301'"),
             ("'Pressure': 'C144394', 'Flow': 'C144394'", "'Pressure': 'C42391661', 'Flow': 'C42391661'"),
             ("'C2897119'", "'C2842988'"),
             ("'Front panel 4P': 'B4B-XH-A(LF)(SN)'", "'Front panel 4P': 'HX-XH2.54-4PZZ'"),
             ("'NTC 100k': 'B2B-XH-A'", "'NTC 100k': 'HX-XH2.54-2PZZ'"),
             ("'SMF5.0A': 'SMF5.0A'", "'SMF5.0A': 'SMF5.0A_C19077497'")]:
    assert a in s, a
    s = s.replace(a, b)
open('gen.py', 'w', encoding='utf8').write(s)
print('patched')
