const o = {};
for (const k of ['lib_Symbol', 'sch_PrimitivePin', 'sch_PrimitivePolygon', 'sch_PrimitiveArc', 'sch_PrimitiveCircle', 'sch_PrimitiveBezier', 'sch_PrimitiveRectangle']) {
  try { o[k] = Object.getOwnPropertyNames(Object.getPrototypeOf(eda[k])).filter(n => n !== 'constructor'); } catch (e) { o[k] = String(e); }
}
return o;
