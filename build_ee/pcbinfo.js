const r={};  
r.pcbs=await eda.dmt_Pcb.getAllPcbsInfo(); r.cur=await eda.dmt_Project.getCurrentProjectInfo(); r.comps=(await eda.pcb_PrimitiveComponent.getAll()).length; r.keys=Object.keys(eda).filter(k=>k.startsWith('pcb_')); return r;  
