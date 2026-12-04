const comps = await eda.sch_PrimitiveComponent.getAll();
const wires = await eda.sch_PrimitiveWire.getAll();
const attrs = await eda.sch_PrimitiveAttribute.getAll();
const boxes = [];
for (const c of comps) { const b = await eda.sch_Primitive.getPrimitivesBBox([c.primitiveId]); boxes.push({ r: c.designator, b }); }
const overlaps = [];
for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
  const a = boxes[i].b, b = boxes[j].b; if (!a || !b) continue;
  if (a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY) overlaps.push(boxes[i].r + '/' + boxes[j].r);
}
await eda.sch_Document.save();
return { comps: comps.length, wires: wires.length, attrs: attrs.length, overlaps, noBox: boxes.filter(x => !x.b).map(x => x.r) };
