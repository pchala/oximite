
const parts = [{"ref": "C1", "value": "3300uF/25V", "lcsc": "C45068", "pins": {"2": "GND", "1": "VUNREG"}}, {"ref": "C4", "value": "22nF X2", "lcsc": "C281966", "pins": {"2": "PUMP_MT1", "1": "PUMP_SNUB"}}, {"ref": "D1", "value": "DF06S-T", "q": "DF06S-T", "pins": {"2": "TR_SEC_A", "4": "TR_SEC_B", "3": "GND", "1": "VUNREG"}}, {"ref": "D2", "value": "APT1608SURCK", "lcsc": "C5875723", "pins": {"2": "TR_SEC_B", "1": "ZC_LED_A"}}, {"ref": "J1", "value": "L in", "lcsc": "C5167016", "pins": {"1": "L", "2": "L"}}, {"ref": "J2", "value": "N in", "lcsc": "C5167016", "pins": {"1": "N", "2": "N"}}, {"ref": "J5", "value": "HEAT switched", "lcsc": "C5167016", "pins": {"1": "HEAT_MT1", "2": "HEAT_MT1"}}, {"ref": "J7", "value": "VALVE switched", "lcsc": "C5167016", "pins": {"1": "VALVE_MT1", "2": "VALVE_MT1"}}, {"ref": "J9", "value": "PUMP switched", "lcsc": "C5167016", "pins": {"1": "PUMP_MT1", "2": "PUMP_MT1"}}, {"ref": "Q1", "value": "BTA16-600BWRG", "lcsc": "C7471857", "pins": {"3": "HEAT_GATE", "1": "HEAT_MT1", "2": "L"}}, {"ref": "Q2", "value": "BTA16-600BWRG", "lcsc": "C7471857", "pins": {"3": "VALVE_GATE", "1": "VALVE_MT1", "2": "L"}}, {"ref": "Q3", "value": "BTA16-600BWRG", "lcsc": "C7471857", "pins": {"3": "PUMP_GATE", "1": "PUMP_MT1", "2": "L"}}, {"ref": "R1", "value": "1k", "lcsc": "C21190", "pins": {"1": "TR_SEC_A", "2": "ZC_LED_A"}}, {"ref": "R2", "value": "10k", "lcsc": "C25804", "pins": {"2": "+3V3", "1": "ZC"}}, {"ref": "R3", "value": "120R", "lcsc": "C22787", "pins": {"2": "HEAT_OPTO_LED_A", "1": "HEAT_CTL"}}, {"ref": "R4", "value": "300R", "lcsc": "C23025", "pins": {"2": "HEAT_OPTO_MT", "1": "L"}}, {"ref": "R5", "value": "100R", "lcsc": "C22775", "pins": {"1": "HEAT_GATE", "2": "HEAT_MT1"}}, {"ref": "R7", "value": "120R", "lcsc": "C22787", "pins": {"2": "VALVE_OPTO_LED_A", "1": "VALVE_CTL"}}, {"ref": "R8", "value": "300R", "lcsc": "C23025", "pins": {"2": "VALVE_OPTO_MT", "1": "L"}}, {"ref": "R9", "value": "100R", "lcsc": "C22775", "pins": {"1": "VALVE_GATE", "2": "VALVE_MT1"}}, {"ref": "R11", "value": "120R", "lcsc": "C22787", "pins": {"2": "PUMP_OPTO_LED_A", "1": "PUMP_CTL"}}, {"ref": "R12", "value": "300R", "lcsc": "C23025", "pins": {"2": "PUMP_OPTO_MT", "1": "L"}}, {"ref": "R13", "value": "100R", "lcsc": "C22775", "pins": {"1": "PUMP_GATE", "2": "PUMP_MT1"}}, {"ref": "R25", "value": "100R 1W", "lcsc": "C2842988", "pins": {"1": "L", "2": "PUMP_SNUB"}}, {"ref": "T1", "value": "BV EI 305 8022", "q": "IF-30-12", "pins": {"2": "N", "3": "TR_SEC_A", "4": "TR_SEC_B", "1": "L"}}, {"ref": "U1", "value": "PC817", "lcsc": "C20612591", "pins": {"2": "TR_SEC_B", "1": "ZC_LED_A", "3": "GND", "4": "ZC"}}, {"ref": "U2", "value": "MOC3062SR2M", "lcsc": "C22469446", "pins": {"4": "HEAT_GATE", "1": "HEAT_OPTO_LED_A", "6": "HEAT_OPTO_MT", "2": "GND"}}, {"ref": "U3", "value": "MOC3062SR2M", "lcsc": "C22469446", "pins": {"4": "VALVE_GATE", "1": "VALVE_OPTO_LED_A", "6": "VALVE_OPTO_MT", "2": "GND"}}, {"ref": "U4", "value": "MOC3052SR2M", "lcsc": "C3014301", "pins": {"4": "PUMP_GATE", "1": "PUMP_OPTO_LED_A", "6": "PUMP_OPTO_MT", "2": "GND"}}, {"ref": "C5", "value": "100nF", "lcsc": "C14663", "pins": {"2": "GND", "1": "VUNREG"}}, {"ref": "C6", "value": "100nF", "lcsc": "C14663", "pins": {"1": "+5V", "2": "GND"}}, {"ref": "C7", "value": "100nF", "lcsc": "C14663", "pins": {"1": "+3V3", "2": "GND"}}, {"ref": "C8", "value": "1nF", "lcsc": "C1588", "pins": {"2": "GND", "1": "BTN_LADDER"}}, {"ref": "C12", "value": "1nF", "lcsc": "C1588", "pins": {"1": "PRESSURE", "2": "GND"}}, {"ref": "C13", "value": "1nF", "lcsc": "C1588", "pins": {"1": "NTC_SENSE", "2": "GND"}}, {"ref": "C14", "value": "10nF", "lcsc": "C57112", "pins": {"1": "FLOW_CONN", "2": "GND"}}, {"ref": "C15", "value": "1nF", "lcsc": "C1588", "pins": {"1": "FLOW", "2": "GND"}}, {"ref": "C16", "value": "100nF", "lcsc": "C14663", "pins": {"1": "+3V3", "2": "GND"}}, {"ref": "J10", "value": "Front panel 4P", "q": "HX-XH2.54-4PZZ", "pins": {"1": "+5V", "3": "WS2812_DATA_CONN", "2": "GND", "4": "BTN_LADDER_CONN"}}, {"ref": "J11", "value": "Pressure", "lcsc": "C42391661", "pins": {"1": "+3V3", "2": "PRESSURE_CONN", "3": "GND"}}, {"ref": "J12", "value": "NTC 100k", "q": "HX-XH2.54-2PZZ", "pins": {"1": "NTC_CONN", "2": "GND"}}, {"ref": "J13", "value": "Flow", "lcsc": "C42391661", "pins": {"1": "+3V3", "2": "FLOW_CONN", "3": "GND"}}, {"ref": "R15", "value": "10k", "lcsc": "C25804", "pins": {"1": "+3V3", "2": "BTN_LADDER"}}, {"ref": "R16", "value": "1k", "lcsc": "C21190", "pins": {"1": "BTN_LADDER_CONN", "2": "BTN_LADDER"}}, {"ref": "R19", "value": "330R", "lcsc": "C23138", "pins": {"1": "WS2812_DATA", "2": "WS2812_DATA_CONN"}}, {"ref": "R20", "value": "1k", "lcsc": "C21190", "pins": {"2": "PRESSURE", "1": "PRESSURE_CONN"}}, {"ref": "R21", "value": "100k", "lcsc": "C25803", "pins": {"1": "+3V3", "2": "NTC_CONN"}}, {"ref": "R22", "value": "1k", "lcsc": "C21190", "pins": {"1": "NTC_CONN", "2": "NTC_SENSE"}}, {"ref": "R23", "value": "1k8", "lcsc": "C4177", "pins": {"1": "+3V3", "2": "FLOW_CONN"}}, {"ref": "R24", "value": "1k", "lcsc": "C21190", "pins": {"2": "FLOW", "1": "FLOW_CONN"}}, {"ref": "U5", "value": "TSR 1-2450", "lcsc": "C19188491", "pins": {"3": "+5V", "2": "GND", "1": "VUNREG"}}, {"ref": "U6", "value": "Pico Plus 2 W", "q": "Raspberry Pi Pico 2W", "pins": {"36": "+3V3", "39": "+5V", "20": "FLOW", "32": "NTC_SENSE", "31": "PRESSURE", "12": "WS2812_DATA", "13": "GND", "18": "GND", "23": "GND", "28": "GND", "3": "GND", "33": "GND", "38": "GND", "8": "GND", "4": "HEAT_CTL", "1": "PUMP_CTL", "5": "VALVE_CTL", "14": "ZC", "34": "BTN_LADDER"}}, {"ref": "D3", "value": "SMF5.0A", "q": "SMF5.0A_C19077497", "pins": {"2": "GND", "1": "BTN_LADDER_CONN"}}, {"ref": "R30", "value": "100k", "lcsc": "C25803", "pins": {"2": "GND", "1": "BTN_LADDER_CONN"}}, {"ref": "R31", "value": "42.2k", "lcsc": "C23167", "pins": {"1": "BTN_LADDER_CONN", "2": "SW_POWER"}}, {"ref": "R32", "value": "13.7k", "lcsc": "C22793", "pins": {"1": "BTN_LADDER_CONN", "2": "SW_STEAM"}}, {"ref": "R33", "value": "5.76k", "lcsc": "C23070", "pins": {"1": "BTN_LADDER_CONN", "2": "SW_FLUSH"}}, {"ref": "R34", "value": "1.78k", "lcsc": "C22849", "pins": {"1": "BTN_LADDER_CONN", "2": "SW_BREW"}}, {"ref": "D4", "value": "WS2812B-Mini", "q": "WS2812B-Mini", "pins": {"1": "+5V", "4": "WS2812_DATA_CONN", "3": "GND", "2": "LED_CHAIN"}}, {"ref": "D5", "value": "WS2812B-Mini", "q": "WS2812B-Mini", "pins": {"1": "+5V", "3": "GND", "4": "LED_CHAIN"}}, {"ref": "J14", "value": "Panel pads 4P", "q": "PZ254V-11-04P", "pins": {"1": "+5V", "3": "WS2812_DATA_CONN", "2": "GND", "4": "BTN_LADDER_CONN"}}, {"ref": "J15", "value": "Switch pads 3P", "q": "2.54mm 1x3 pin header", "pins": {"2": "GND", "1": "SW_POWER", "3": "SW_STEAM"}}, {"ref": "J16", "value": "Switch pads 3P", "q": "2.54mm 1x3 pin header", "pins": {"2": "GND", "1": "SW_FLUSH", "3": "SW_BREW"}}, {"ref": "R26", "value": "100R 1W", "lcsc": "C2842988", "pins": {"1": "L", "2": "HEAT_SNUB"}}, {"ref": "R27", "value": "100R 1W", "lcsc": "C2842988", "pins": {"1": "L", "2": "VALVE_SNUB"}}, {"ref": "C17", "value": "22nF X2", "lcsc": "C281966", "pins": {"2": "HEAT_MT1", "1": "HEAT_SNUB"}}, {"ref": "C18", "value": "22nF X2", "lcsc": "C281966", "pins": {"2": "VALVE_MT1", "1": "VALVE_SNUB"}}];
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
        let dx = 0, dy = 0; const rr = ((rot % 360) + 360) % 360;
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
      let dx = 0, dy = 0; const rr = ((rot % 360) + 360) % 360;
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
