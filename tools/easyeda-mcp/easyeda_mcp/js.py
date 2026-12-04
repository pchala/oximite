"""JS bodies run inside EasyEDA Pro. Args arrive as A, ids as A.schId / A.pcbId."""

SCH_LIST = r"""
const comps = Array.from(await eda.sch_PrimitiveComponent.getAll());
const out = [];
for (const c of comps) {
  let pins = []; try { pins = Array.from(await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.getState_PrimitiveId())); } catch (e) {}
  out.push([c.getState_Designator(), c.getState_PrimitiveId(), c.getState_X(), c.getState_Y(), pins.length]);
}
return JSON.stringify(out);
"""

NETLIST = r"""
const n = JSON.parse(await eda.sch_Netlist.getNetlist());
const out = {};
for (const [id, c] of Object.entries(n.components)) {
  const d = c.props && c.props.Designator; if (!d) continue;
  const pins = {};
  for (const [pin, v] of Object.entries(c.pinInfoMap || {})) pins[pin] = v.net || '';
  out[d] = pins;
}
return JSON.stringify(out);
"""

SCH_NETLIST_PROBE = r"""
const n = JSON.parse(await eda.sch_Netlist.getNetlist());
const k = Object.keys(n.components)[0];
return JSON.stringify(n.components[k]).slice(0, 700);
"""

PCB_NETS = r"""
const out = {};
for (const c of await eda.pcb_PrimitiveComponent.getAll()) {
  const ref = c.getState_Designator(); const pins = {};
  for (const p of await eda.pcb_PrimitiveComponent.getAllPinsByPrimitiveId(c.getState_PrimitiveId())) pins[p.getState_PadNumber()] = p.getState_Net() || '';
  out[ref] = pins;
}
return JSON.stringify(out);
"""

PCB_SYNC = r"""
const r = await eda.pcb_Document.importChanges(undefined, true);
return JSON.stringify({ result: String(r) });
"""

PCB_POSITIONS = r"""
const out = {};
for (const c of await eda.pcb_PrimitiveComponent.getAll())
  out[c.getState_Designator()] = [c.getState_X(), c.getState_Y(), c.getState_Rotation(), c.getState_Layer()];
return JSON.stringify(out);
"""

PCB_RESTORE = r"""
const snap = A.snapshot; let n = 0; const miss = [];
const byRef = {};
for (const c of await eda.pcb_PrimitiveComponent.getAll()) byRef[c.getState_Designator()] = c;
for (const [ref, v] of Object.entries(snap)) {
  const c = byRef[ref]; if (!c) { miss.push(ref); continue; }
  await eda.pcb_PrimitiveComponent.modify(c.getState_PrimitiveId(), { x: v[0], y: v[1], rotation: v[2] }); n++;
}
return JSON.stringify({ restored: n, missing: miss });
"""

PCB_MOVE = r"""
const log = [];
const byRef = {};
for (const c of await eda.pcb_PrimitiveComponent.getAll()) byRef[c.getState_Designator()] = c;
for (const m of A.moves) {
  const c = byRef[m.ref]; if (!c) { log.push(m.ref + ' missing'); continue; }
  const p = {};
  if (m.x !== undefined) p.x = m.x;
  if (m.y !== undefined) p.y = m.y;
  if (m.rotation !== undefined) p.rotation = m.rotation;
  await eda.pcb_PrimitiveComponent.modify(c.getState_PrimitiveId(), p);
}
return JSON.stringify({ moved: A.moves.length - log.length, errors: log });
"""

# A.parts: {ref: {value, lcsc?, q?, pins}}, A.groups: [{name, refs}], A.refs: refs to build or null, A.dry
SCH_BUILD = r"""
const GAP = 70, PAD = 40, TOPPAD = 60, MAXX = 1300, X0 = 100;
const have = {};
for (const c of await eda.sch_PrimitiveComponent.getAll()) have[c.getState_Designator()] = c;
const want = A.refs ? new Set(A.refs) : new Set(Object.keys(A.parts));
const todo = Object.keys(A.parts).filter(r => want.has(r) && !have[r]);
if (A.dry) return JSON.stringify({ would_create: todo, existing: Object.keys(have).filter(r => A.parts[r]).length,
  orphans: Object.keys(have).filter(r => !A.parts[r]) });
async function findDev(ref, p) {
  if (p.dev) { const r = await eda.lib_Device.search(p.dev.q, p.dev.lib, undefined, undefined, 3); if (r && r[0]) return r[0]; }
  if (p.lcsc) { const r = await eda.lib_Device.getByLcscIds([p.lcsc]); const d = Array.isArray(r) ? r[0] : r; if (d) return d; }
  const q = p.q || p.lcsc; const r = await eda.lib_Device.search(q, undefined, undefined, undefined, 3);
  return r && r[0];
}
const rects = Array.from(await eda.sch_PrimitiveRectangle.getAll());
const texts = Array.from(await eda.sch_PrimitiveText.getAll());
let nextY = 100;
for (const r of rects) nextY = Math.max(nextY, r.getState_TopLeftY() + r.getState_Height() + 120);
const log = [];
async function bbox(id) { const b = await eda.sch_Primitive.getPrimitivesBBox([id]); return b; }
async function place(ref, p, cx, cy) {
  const dev = await findDev(ref, p);
  if (!dev) { log.push(ref + ' NODEV'); return null; }
  const c = await eda.sch_PrimitiveComponent.create({ libraryUuid: dev.libraryUuid, uuid: dev.uuid }, cx, cy);
  await sleep(700);
  const bb = await bbox(c.primitiveId);
  await eda.sch_PrimitiveComponent.modify(c.primitiveId, { x: c.x + (cx - bb.minX), y: c.y + (cy - bb.minY), designator: ref });
  await sleep(300);
  const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId);
  const seen = new Set();
  for (const pin of pins) {
    const n = pin.getState_PinNumber(); seen.add(n);
    const net = p.pins[n]; if (!net) continue;
    const px = pin.getState_X(), py = pin.getState_Y(), rr = ((pin.getState_Rotation() % 360) + 360) % 360;
    const dx = rr === 0 ? 10 : rr === 180 ? -10 : 0, dy = rr === 90 ? 10 : rr === 270 ? -10 : 0;
    await eda.sch_PrimitiveWire.create([px, py, px + dx, py + dy]);
    await eda.sch_PrimitiveAttribute.createNetLabel(px + dx, py + dy, net);
  }
  const miss = Object.keys(p.pins).filter(k => !seen.has(k));
  log.push(ref + ' ok ' + dev.name + (miss.length ? ' MISSINGPINS ' + miss.join(',') : ''));
  return { w: bb.maxX - bb.minX, h: bb.maxY - bb.minY, id: c.primitiveId };
}
for (const g of A.groups) {
  const refs = g.refs.filter(r => todo.includes(r));
  if (!refs.length) continue;
  const label = texts.find(t => t.getState_Content() === g.name);
  const frame = label && rects.find(r => Math.abs(r.getState_TopLeftX() - (label.getState_X() - 10)) < 2 && r.getState_TopLeftY() <= label.getState_Y());
  let gy, cx, cy, rowH = 0, maxRight, bottom;
  if (frame) {
    gy = frame.getState_TopLeftY();
    cx = X0 + PAD; cy = gy + frame.getState_Height() + 10; maxRight = X0 + frame.getState_Width(); bottom = cy;
  } else { gy = nextY; cx = X0 + PAD; cy = gy + TOPPAD; maxRight = cx; bottom = cy; }
  for (const ref of refs) {
    try {
      const w0 = await findDev(ref, A.parts[ref]);
      const r = await place(ref, A.parts[ref], cx, cy);
      if (!r) continue;
      if (cx + r.w > MAXX && cx > X0 + PAD) { cx = X0 + PAD; cy += rowH + GAP; rowH = 0; }
      maxRight = Math.max(maxRight, cx + r.w); cx += r.w + GAP; rowH = Math.max(rowH, r.h); bottom = Math.max(bottom, cy + r.h);
    } catch (e) { log.push(ref + ' ERR ' + e.message); }
  }
  if (frame) { await eda.sch_PrimitiveRectangle.delete(frame.getState_PrimitiveId()); }
  else { nextY = bottom + PAD + 120; await eda.sch_PrimitiveText.create(X0 + 10, gy + 25, g.name, 0, '#0000FF', null, 24, true); }
  const gh = bottom + PAD - gy;
  await eda.sch_PrimitiveRectangle.create(X0, gy + gh, maxRight + PAD - X0, gh, 0, 0, '#0000FF', null, 2);
}
const grouped = new Set(A.groups.flatMap(g => g.refs));
log.push('UNGROUPED ' + todo.filter(r => !grouped.has(r)).join(','));
return JSON.stringify(log);
"""

# A.ref, A.old, A.dev {q|lcsc}, A.pins
SCH_SWAP = r"""
const comps = Array.from(await eda.sch_PrimitiveComponent.getAll());
const c = comps.find(x => x.getState_Designator() === A.ref);
if (!c) return JSON.stringify({ error: A.ref + ' not on schematic' });
const x = c.getState_X(), y = c.getState_Y();
let dev;
if (A.lcsc) { const r = await eda.lib_Device.getByLcscIds([A.lcsc]); dev = Array.isArray(r) ? r[0] : r; }
if (!dev && A.q) { const r = await eda.lib_Device.search(A.q, undefined, undefined, undefined, 3); dev = r && r[0]; }
if (!dev) return JSON.stringify({ error: 'device not found' });
const old = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(c.getState_PrimitiveId());
for (const pin of old) {
  const px = pin.getState_X(), py = pin.getState_Y();
  for (const w of await eda.sch_PrimitiveWire.getAll()) {
    const l = w.getState_Line(); if (l.length < 4) continue;
    if ((l[0] === px && l[1] === py) || (l[l.length - 2] === px && l[l.length - 1] === py)) await eda.sch_PrimitiveWire.delete(w.getState_PrimitiveId());
  }
}
await eda.sch_PrimitiveComponent.delete(c.getState_PrimitiveId());
const n = await eda.sch_PrimitiveComponent.create({ libraryUuid: dev.libraryUuid, uuid: dev.uuid }, x, y);
await sleep(700);
await eda.sch_PrimitiveComponent.modify(n.primitiveId, { designator: A.ref });
await sleep(300);
const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(n.primitiveId);
for (const pin of pins) {
  const net = A.pins[pin.getState_PinNumber()]; if (!net) continue;
  const px = pin.getState_X(), py = pin.getState_Y(), rr = ((pin.getState_Rotation() % 360) + 360) % 360;
  const dx = rr === 0 ? 10 : rr === 180 ? -10 : 0, dy = rr === 90 ? 10 : rr === 270 ? -10 : 0;
  await eda.sch_PrimitiveWire.create([px, py, px + dx, py + dy]);
  await eda.sch_PrimitiveAttribute.createNetLabel(px + dx, py + dy, net);
}
return JSON.stringify({ swapped: A.ref, device: dev.name });
"""

# A.groups: [{name, refs}], A.mains: [names], A.low: [names], A.bridges, A.zh, A.gap, A.ggap, A.maxw
PCB_PLACE = r"""
const ZH = A.zh, GAP = A.gap, GGAP = A.ggap, MAXW = A.maxw, BR = new Set(A.bridges);
const byRef = {};
for (const c of await eda.pcb_PrimitiveComponent.getAll()) byRef[c.getState_Designator()] = c;
const log = [];
async function bb(ref) { return eda.pcb_Primitive.getPrimitivesBBox([byRef[ref].getState_PrimitiveId()]); }
async function put(ref, x0, y0, mode) {
  const c = byRef[ref]; if (!c) { log.push('missing ' + ref); return null; }
  const b = await bb(ref), w = b.maxX - b.minX, h = b.maxY - b.minY;
  const dy = mode === 'mid' ? y0 - (b.minY + h / 2) : mode === 'up' ? y0 - b.minY : y0 - b.maxY;
  await eda.pcb_PrimitiveComponent.modify(c.getState_PrimitiveId(), { x: c.getState_X() + (x0 - b.minX), y: c.getState_Y() + dy });
  return { w, h };
}
let totalW = 0;
async function side(names, up) {
  let gx = 0;
  for (const name of names) {
    const g = A.groups.find(x => x.name === name); if (!g) { log.push('no group ' + name); continue; }
    let cx = gx, cy = up ? ZH / 2 + GAP : -ZH / 2 - GAP, rowH = 0, right = gx;
    for (const ref of g.refs) {
      if (BR.has(ref) || !byRef[ref]) { if (!byRef[ref]) log.push('missing ' + ref); continue; }
      const b = await bb(ref), w = b.maxX - b.minX, h = b.maxY - b.minY;
      if (cx + w - gx > MAXW && cx > gx) { cx = gx; cy += (up ? 1 : -1) * (rowH + GAP); rowH = 0; }
      await put(ref, cx, cy, up ? 'up' : 'down');
      cx += w + GAP; rowH = Math.max(rowH, h); right = Math.max(right, cx);
    }
    for (const ref of g.refs) {
      if (!BR.has(ref)) continue;
      const r = await put(ref, right, 0, 'mid'); if (r) right += r.w + GAP;
    }
    log.push(name + ' x ' + gx + '..' + right);
    gx = right + GGAP;
  }
  totalW = Math.max(totalW, gx);
}
await side(A.mains, true);
await side(A.low, false);
log.push('totalW ' + totalW);
return JSON.stringify(log);
"""

# A.name, A.points [[x,y],...] flat polygon, A.layer, A.rules
PCB_REGION = r"""
for (const r of await eda.pcb_PrimitiveRegion.getAll()) {
  if (r.getState_RegionName && r.getState_RegionName() === A.name) await eda.pcb_PrimitiveRegion.delete(r.getState_PrimitiveId());
}
const flat = [A.points[0][0], A.points[0][1], 'L'];
for (const p of A.points.slice(1)) flat.push(p[0], p[1]);
flat.push(A.points[0][0], A.points[0][1]);
const poly = eda.pcb_MathPolygon.createPolygon(flat);
const reg = await eda.pcb_PrimitiveRegion.create(A.layer, poly, A.rules, A.name, 0);
return JSON.stringify({ region: reg ? 'ok' : 'null' });
"""

PCB_OUTLINE = r"""
const x0 = A.x, y0 = A.y, x1 = A.x + A.w, y1 = A.y + A.h;
for (const l of await eda.pcb_PrimitiveLine.getAll()) { if (l.getState_Layer() === 11) await eda.pcb_PrimitiveLine.delete(l.getState_PrimitiveId()); }
const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
for (let i = 0; i < 4; i++) await eda.pcb_PrimitiveLine.create('', 11, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 10);
return JSON.stringify({ outline: [x0, y0, x1, y1] });
"""
