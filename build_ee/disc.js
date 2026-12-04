const out = {};
try { out.proj = await eda.dmt_Project.getCurrentProjectInfo(); } catch (e) { out.projErr = String(e); }
try { out.pages = await eda.dmt_Schematic.getAllSchematicPagesInfo(); } catch (e) { out.pagesErr = String(e); }
try { out.pcbs = await eda.dmt_Pcb.getAllPcbsInfo(); } catch (e) { out.pcbsErr = String(e); }
try { out.cur = await eda.dmt_SelectControl.getCurrentDocumentInfo(); } catch (e) { out.curErr = String(e); }
return JSON.stringify(out).slice(0, 3000);
