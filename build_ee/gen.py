import json, subprocess, sys
EXE = r'C:\Users\skarneichik\AppData\Local\Programs\easyeda-pro\easyeda-pro.exe'
SID = 'a62255f7-a693-432c-a9e4-62edcffd3640'
d = json.load(open('C:/Doc_my/____oximite/build_ee/netlist.json'))
comps, nets = d['comps'], d['nets']

# Resistor ladder (D-19): 4-wire panel, one ADC line on GP42 (U6 pin 34).
for r in ('R17', 'R18', 'C9', 'C10', 'C11'):
    del comps[r]
comps['J10'].update(value='Front panel 4P')
comps['R15']['value'] = '10k'
comps['R16']['value'] = '1k'
comps['D3'] = {'ref': 'D3', 'value': 'SMF5.0A', 'footprint': 'SOD-123F'}
LADDER = {
    '/Control/+5V': [('J10', '1'), ('C6', '1'), ('U5', '3'), ('U6', '39')],
    '/GND': [('J10', '2')],
    '/Control/WS2812_DATA_CONN': [('J10', '3'), ('R19', '2')],
    '/Control/BTN_LADDER_CONN': [('J10', '4'), ('R16', '1'), ('D3', '1')],
    '/Control/BTN_LADDER': [('R16', '2'), ('R15', '2'), ('C8', '1'), ('U6', '34')],
    '/+3V3': [('R15', '1')],
}
DROP = {'R17', 'R18', 'C9', 'C10', 'C11'}
for n in list(nets):
    if n in ('/Control/BTN_BREW', '/Control/BTN_BREW_CONN', '/Control/BTN_FLUSH', '/Control/BTN_FLUSH_CONN',
             '/Control/BTN_PWR', '/Control/BTN_PWR_CONN', '/Control/BTN_STEAM', '/Control/BTN_STEAM_CONN'):
        del nets[n]
        continue
    nets[n] = [x for x in nets[n] if x['ref'] not in DROP and not (x['ref'] == 'J10' or (x['ref'] in ('R15', 'R16', 'R19') and n != '/Control/WS2812_DATA'))]
for n, items in LADDER.items():
    nets.setdefault(n, [])
    for ref, pin in items:
        if not any(x['ref'] == ref and x['pin'] == pin for x in nets[n]):
            nets[n].append({'ref': ref, 'pin': pin, 'fn': ''})
nets['/GND'].append({'ref': 'D3', 'pin': '2', 'fn': ''})
nets['/Control/WS2812_DATA'] = [x for x in nets['/Control/WS2812_DATA'] if x['ref'] != 'R19' or True]
nets['/Control/WS2812_DATA'].append({'ref': 'R19', 'pin': '1', 'fn': ''}) if not any(x['ref'] == 'R19' and x['pin'] == '1' for x in nets['/Control/WS2812_DATA']) else None
# Snap-off front panel: Rref, four position resistors, two chained LEDs, wire pads.
for ref, val in (('R30', '100k'), ('R31', '42.2k'), ('R32', '13.7k'), ('R33', '5.76k'), ('R34', '1.78k')):
    comps[ref] = {'ref': ref, 'value': val, 'footprint': 'R_0603'}
for ref in ('D4', 'D5'):
    comps[ref] = {'ref': ref, 'value': 'WS2812B-Mini', 'footprint': 'LED'}
for ref, val in (('J14', 'Panel pads 4P'), ('J15', 'Switch pads 3P'), ('J16', 'Switch pads 3P')):
    comps[ref] = {'ref': ref, 'value': val, 'footprint': 'Pads'}
LAD, GND = '/Control/BTN_LADDER_CONN', '/GND'
PANEL = {
    LAD: [('R30', '1'), ('R31', '1'), ('R32', '1'), ('R33', '1'), ('R34', '1'), ('J14', '4')],
    GND: [('R30', '2'), ('J14', '2'), ('D4', '3'), ('D5', '3'), ('J15', '2'), ('J16', '2')],
    '/Control/+5V': [('J14', '1'), ('D4', '1'), ('D5', '1')],
    '/Control/WS2812_DATA_CONN': [('J14', '3'), ('D4', '4')],
    '/Panel/LED_CHAIN': [('D4', '2'), ('D5', '4')],
    '/Panel/SW_POWER': [('R31', '2'), ('J15', '1')],
    '/Panel/SW_STEAM': [('R32', '2'), ('J15', '3')],
    '/Panel/SW_FLUSH': [('R33', '2'), ('J16', '1')],
    '/Panel/SW_BREW': [('R34', '2'), ('J16', '3')],
}
for n, items in PANEL.items():
    nets.setdefault(n, []).extend({'ref': r, 'pin': p, 'fn': ''} for r, p in items)
del comps['F1']
del comps['RV1']
nets['/AC_Mains/L'] = nets.pop('/AC_Mains/L_FUSED') + nets.pop('/AC_Mains/L_IN')
# Both spade pins carry the same net.
for n in list(nets):
    for x in list(nets[n]):
        if x['ref'] in ('J1', 'J2', 'J5', 'J7', 'J9'):
            nets[n].append({'ref': x['ref'], 'pin': '2', 'fn': ''})
# T1 uses the 4-pin 2-winding symbol: 1,5 primary -> 1,2; 7,9 secondary -> 3,4.
T1MAP = {'1': '1', '5': '2', '7': '3', '9': '4'}
for n in nets:
    for x in nets[n]:
        if x['ref'] == 'T1':
            x['pin'] = T1MAP[x['pin']]
# D1 symbol: 1 = +, 2 = AC, 3 = -, 4 = AC (KiCad numbered the pins differently).
D1MAP = {'1': '1', '2': '3', '3': '2', '4': '4'}
for n in nets:
    for x in nets[n]:
        if x['ref'] == 'D1':
            x['pin'] = D1MAP[x['pin']]
# Snubber (100R + 22nF X2) across MT2(L) and MT1 of each triac, same as the pump.
nets.pop('/AC_Mains/PUMP_SNUB_R', None)
nets.pop('/AC_Mains/PUMP_SNUB', None)
comps.pop('R14', None)
for ref in ('R26', 'R27'):
    comps[ref] = {'ref': ref, 'value': '100R', 'footprint': 'R_Axial'}
for ref in ('C17', 'C18'):
    comps[ref] = {'ref': ref, 'value': '22nF X2', 'footprint': 'C_Film'}
for rr, cc, mt1 in (('R25', 'C4', 'PUMP'), ('R26', 'C17', 'HEAT'), ('R27', 'C18', 'VALVE')):
    comps[rr]['value'] = '100R 1W'
    comps[cc]['value'] = '22nF X2'
    nets['/AC_Mains/L'].append({'ref': rr, 'pin': '1', 'fn': ''})
    nets['/AC_Mains/%s_SNUB' % mt1] = [{'ref': rr, 'pin': '2', 'fn': ''}, {'ref': cc, 'pin': '1', 'fn': ''}]
    nets['/AC_Mains/%s_MT1' % mt1] = [x for x in nets['/AC_Mains/%s_MT1' % mt1] if x['ref'] != cc] + [{'ref': cc, 'pin': '2', 'fn': ''}]
for n in list(nets):
    nets[n] = [x for x in nets[n] if x['ref'] in comps]

BY_VALUE = {'42.2k': 'C23167', '13.7k': 'C22793', '1.78k': 'C22849', '5.76k': 'C23070', '10k': 'C25804', '100k': 'C25803', '1k8': 'C4177', '330R': 'C23138', '120R': 'C22787',
            '300R': 'C23025', '100R': 'C22775', '100nF': 'C14663', '1nF': 'C1588', '10nF': 'C57112',
            'APT1608SURCK': 'C5875723', 'BTA16-600BWRG': 'C7471857', 'PC817': 'C20612591',
            'MOC3062SR2M': 'C22469446', 'MOC3052SR2M': 'C3014301', 'TSR 1-2450': 'C19188491',
            'S14K275': 'C2839517', 'Pressure': 'C42391661', 'Flow': 'C42391661',
            '3300uF/25V': 'C45068', '100R 1W': 'C2842988', '22nF X2': 'C281966'}
BY_SEARCH = {'Front panel 4P': 'HX-XH2.54-4PZZ', 'SMF5.0A': 'SMF5.0A_C19077497', 'DF06S-T': 'DF06S-T', 'NTC 100k': 'HX-XH2.54-2PZZ',
             'T4A 250V': '5x20 ?? ????', 'Pico Plus 2 W': 'Raspberry Pi Pico 2W',
             'BV EI 305 8022': 'IF-30-12', 'WS2812B-Mini': 'WS2812B-Mini',
             '42.2k': '42.2k 0603 1%', '13.7k': '13.7k 0603 1%', '5.76k': '5.76k 0603 1%', '1.78k': '1.78k 0603 1%',
             'Panel pads 4P': 'PZ254V-11-04P', 'Switch pads 3P': '2.54mm 1x3 pin header'}
parts = []
for ref, c in comps.items():
    v, fp = c['value'], c['footprint']
    spec = {'ref': ref, 'value': v}
    if v == '1k':
        spec['lcsc'] = 'C21190'
    elif v in BY_VALUE:
        spec['lcsc'] = BY_VALUE[v]
    elif v in BY_SEARCH:
        spec['q'] = BY_SEARCH[v]
    elif 'Spade' in fp:
        spec['lcsc'] = 'C5167016'
    else:
        print('UNMAPPED', ref, v)
    pn = {}
    for n, ns in nets.items():
        if n.startswith('unconnected'):
            continue
        for x in ns:
            if x['ref'] == ref:
                pn[x['pin']] = n.split('/')[-1] if n.startswith('/') else n
    spec['pins'] = pn
    parts.append(spec)

JS = r'''
const parts = %s;
const sleep = ms => new Promise(r => setTimeout(r, ms));
await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await sleep(2500);
const log = [];
async function findDev(p) {
  if (p.ref === 'T1') { const r = await eda.lib_Device.search('Hahn BV EI 305 2W', '4733ce801e684980972806423543309c', undefined, undefined, 3); if (r && r[0]) return r[0]; }
  if (p.lcsc) { const r = await eda.lib_Device.getByLcscIds([p.lcsc]); const d = Array.isArray(r) ? r[0] : r; if (d) return d; }
  const q = p.q || p.lcsc; const r = await eda.lib_Device.search(q, undefined, undefined, undefined, 3);
  return r && r[0];
}
for (const o of await eda.sch_PrimitiveWire.getAll()) await eda.sch_PrimitiveWire.delete(o.primitiveId);
for (const o of await eda.sch_PrimitiveAttribute.getAll()) { try { await eda.sch_PrimitiveAttribute.delete(o.primitiveId); } catch (e) {} }
for (const o of await eda.sch_PrimitiveComponent.getAll()) await eda.sch_PrimitiveComponent.delete(o.primitiveId);
for (const k of ['sch_PrimitiveRectangle', 'sch_PrimitiveText', 'sch_PrimitivePolygon', 'sch_PrimitiveLine']) {
  try { for (const o of await eda[k].getAll()) await eda[k].delete(o.primitiveId); } catch (e) {}
}
const GROUPS = [
  ['Mains entry', ['J1','J2','T1']],
  ['Heater triac', ['U2','R3','R4','Q1','R5','J5','R26','C17']],
  ['Valve triac', ['U3','R7','R8','Q2','R9','J7','R27','C18']],
  ['Pump triac', ['U4','R11','R12','Q3','R13','R25','C4','J9']],
  ['Zero cross', ['U1','R1','D2','R2']],
  ['Power supply', ['D1','C1','C5','U5','C6']],
  ['MCU', ['U6','C7','C16']],
  ['Front panel input', ['J10','R16','R15','C8','D3','R19']],
  ['Snap-off front panel', ['J14','R30','R31','R32','R33','R34','J15','J16','D4','D5']],
  ['Sensors', ['J11','R20','C12','J12','R21','R22','C13','J13','R23','R24','C14','C15']],
];
const byRef = Object.fromEntries(parts.map(p => [p.ref, p]));
const MAXX = 1300, GAP = 70, PAD = 40, TOPPAD = 60;
let gy = 100, i = 0;
for (const [gname, refs] of GROUPS) {
  let cx = 100 + PAD, cy = gy + TOPPAD, rowH = 0, maxRight = cx, bottom = cy;
  for (const ref of refs) {
    const p = byRef[ref]; if (!p) continue; i++;
    try {
      const dev = await findDev(p);
      if (!dev) { log.push(p.ref + ' NODEV'); continue; }
      const c = await eda.sch_PrimitiveComponent.create({ libraryUuid: dev.libraryUuid, uuid: dev.uuid }, cx, cy);
      await sleep(700);
      const bb = await eda.sch_Primitive.getPrimitivesBBox([c.primitiveId]);
      const w = bb.maxX - bb.minX, h = bb.maxY - bb.minY;
      if (cx + w > MAXX && cx > 100 + PAD) { cx = 100 + PAD; cy += rowH + GAP; rowH = 0; }
      await eda.sch_PrimitiveComponent.modify(c.primitiveId, { x: c.x + (cx - bb.minX), y: c.y + (cy - bb.minY) });
      maxRight = Math.max(maxRight, cx + w); cx += w + GAP; rowH = Math.max(rowH, h); bottom = Math.max(bottom, cy + h);
      await sleep(300);
      await eda.sch_PrimitiveComponent.modify(c.primitiveId, { designator: p.ref });
      const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId);
      const have = new Set();
      for (const pin of pins) {
        const n = pin.getState_PinNumber(); have.add(n);
        const net = p.pins[n]; if (!net) continue;
        const px = pin.getState_X(), py = pin.getState_Y(), rot = pin.getState_Rotation();
        let dx = 0, dy = 0; const rr = ((rot %% 360) + 360) %% 360;
        if (rr === 0) dx = 10; else if (rr === 180) dx = -10; else if (rr === 90) dy = 10; else dy = -10;
        await eda.sch_PrimitiveWire.create([px, py, px + dx, py + dy]);
        await eda.sch_PrimitiveAttribute.createNetLabel(px + dx, py + dy, net);
      }
      if (p.ref === 'T1') log.push('T1PINS ' + pins.map(x => x.getState_PinNumber() + ':' + x.getState_PinName()).join(','));
      const miss = Object.keys(p.pins).filter(k => !have.has(k));
      log.push(p.ref + ' ok ' + dev.name + (miss.length ? ' MISSINGPINS ' + miss.join(',') : ''));
    } catch (e) { log.push(p.ref + ' ERR ' + e.message); }
  }
  const gx0 = 100, gw = maxRight + PAD - gx0, gh = bottom + PAD - gy;
  await eda.sch_PrimitiveRectangle.create(gx0, gy + gh, gw, gh, 0, 0, '#0000FF', null, 2);
  await eda.sch_PrimitiveText.create(gx0 + 10, gy + 25, gname, 0, '#0000FF', null, 24, true);
  gy += gh + 120;
}
const grouped = new Set(GROUPS.flatMap(g => g[1]));
log.push('UNGROUPED ' + parts.filter(p => !grouped.has(p.ref)).map(p => p.ref).join(','));
return log;
const UNUSED = async () => {
for (const p of parts) {
  i++;
  try {
    const dev = await findDev(p);
    if (!dev) { log.push(p.ref + ' NODEV'); continue; }
    let c = await eda.sch_PrimitiveComponent.create({ libraryUuid: dev.libraryUuid, uuid: dev.uuid }, cx, cy);
    await sleep(700);
    const bb = await eda.sch_Primitive.getPrimitivesBBox([c.primitiveId]);
    const w = bb ? bb.maxX - bb.minX : 40, h = bb ? bb.maxY - bb.minY : 40;
    const ox = bb ? bb.minX : cx, oy = bb ? bb.minY : cy;
    if (cx + w > MAXX && cx > 100) {
      cx = 100; cy += rowH + GAP; rowH = 0;
      await eda.sch_PrimitiveComponent.modify(c.primitiveId, { x: cx + (c.x - ox), y: cy + (c.y - oy) });
    } else {
      await eda.sch_PrimitiveComponent.modify(c.primitiveId, { x: c.x + (cx - ox), y: c.y + (cy - oy) });
    }
    cx += w + GAP; rowH = Math.max(rowH, h);
    await sleep(300);
    await eda.sch_PrimitiveComponent.modify(c.primitiveId, { designator: p.ref });
    const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId);
    const have = new Set();
    for (const pin of pins) {
      const n = pin.getState_PinNumber(); have.add(n);
      const net = p.pins[n]; if (!net) continue;
      const px = pin.getState_X(), py = pin.getState_Y(), rot = pin.getState_Rotation();
      let dx = 0, dy = 0; const rr = ((rot %% 360) + 360) %% 360;
      if (rr === 0) dx = 10; else if (rr === 180) dx = -10; else if (rr === 90) dy = 10; else dy = -10;
      await eda.sch_PrimitiveWire.create([px, py, px + dx, py + dy]);
      await eda.sch_PrimitiveAttribute.createNetLabel(px + dx, py + dy, net);
    }
    const miss = Object.keys(p.pins).filter(k => !have.has(k));
    log.push(p.ref + ' ok ' + dev.name + (miss.length ? ' MISSINGPINS ' + miss.join(',') : ''));
  } catch (e) { log.push(p.ref + ' ERR ' + e.message); }
}
return log;
};
'''
open('C:/Doc_my/____oximite/build_ee/build.js', 'w', encoding='utf-8').write(JS % json.dumps(parts))
print(len(parts))

