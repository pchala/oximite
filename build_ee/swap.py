import re, sys
sys.path.insert(0, r'C:\Doc_my\____oximite\build_ee')
import ee
sys.stdout.reconfigure(encoding='utf8', errors='replace')
src = open(ee.DIR + r'\build.js', encoding='utf8').read()
parts_json = re.match(r'\s*const parts = (.*?);\n', src).group(1)
refs = sys.argv[1:]
js = '''const parts = %s;
const REFS = %s;
const sleep = ms => new Promise(r => setTimeout(r, ms));
await eda.dmt_EditorControl.openDocument('43af0b21ea7d8816');
await sleep(1500);
const log = [];
for (const ref of REFS) {
  try {
    const p = parts.find(x => x.ref === ref);
    const old = Array.from(await eda.sch_PrimitiveComponent.getAll()).filter(x => x.getState_Designator() === ref);
    if (old.length !== 1) { log.push(ref + ' count ' + old.length); continue; }
    const o = old[0], ox = o.getState_X(), oy = o.getState_Y(), rot = o.getState_Rotation();
    const opins = Array.from((await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(o.primitiveId)) || []).map(q => [q.getState_X(), q.getState_Y()]);
    const lp = [];
    for (const w of Array.from(await eda.sch_PrimitiveWire.getAll())) {
      const l = w.getState_Line(); const a = Array.isArray(l[0]) ? l.flat() : l;
      if (opins.some(([x, y]) => a.some((v, i) => i %% 2 === 0 && Math.abs(v - x) < 1 && Math.abs(a[i + 1] - y) < 1))) {
        for (let i = 0; i + 1 < a.length; i += 2) lp.push([a[i], a[i + 1]]);
        await eda.sch_PrimitiveWire.delete(w.primitiveId);
      }
    }
    for (const a of Array.from(await eda.sch_PrimitiveAttribute.getAll())) {
      try { if (a.getState_Key() === 'Name' && lp.some(([x, y]) => Math.abs(a.getState_X() - x) < 3 && Math.abs(a.getState_Y() - y) < 3)) await eda.sch_PrimitiveAttribute.delete(a.primitiveId); } catch (e) {}
    }
    await eda.sch_PrimitiveComponent.delete(o.primitiveId);
    await sleep(300);
    const r = await eda.lib_Device.getByLcscIds([p.lcsc]); const dev = Array.isArray(r) ? r[0] : r;
    const c = await eda.sch_PrimitiveComponent.create({ libraryUuid: dev.libraryUuid, uuid: dev.uuid }, ox, oy);
    await sleep(600);
    await eda.sch_PrimitiveComponent.modify(c.primitiveId, { rotation: rot });
    const bb = await eda.sch_Primitive.getPrimitivesBBox([c.primitiveId]);
    const ob = { cx: ox, cy: oy };
    await eda.sch_PrimitiveComponent.modify(c.primitiveId, { designator: ref });
    for (const pin of Array.from(await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId))) {
      const net = p.pins[pin.getState_PinNumber()]; if (!net) continue;
      const px = pin.getState_X(), py = pin.getState_Y(), rr = ((pin.getState_Rotation() %% 360) + 360) %% 360;
      let dx = 0, dy = 0; if (rr === 0) dx = 10; else if (rr === 180) dx = -10; else if (rr === 90) dy = 10; else dy = -10;
      await eda.sch_PrimitiveWire.create([px, py, px + dx, py + dy]);
      await eda.sch_PrimitiveAttribute.createNetLabel(px + dx, py + dy, net);
    }
    log.push(ref + ' ok ' + dev.name);
  } catch (e) { log.push(ref + ' ERR ' + e.message); }
}
return log;
''' % (parts_json, str(refs))
open(ee.DIR + r'\swap_run.js', 'w', encoding='utf8').write(js)
r = ee.invoke(ee.DIR + r'\swap_run.js', 280)
print(r.get('value') or r)
