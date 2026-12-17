'use strict';
const SHEET_ID='1QfUU7ybYMtGfczeKFf40-Aw_Lx-g-8Y3';
const BRIDGE_URL='https://script.google.com/macros/s/AKfycbxH6Kka83WNtbhOnGxwgMjQix1qgAcKNSVXt3HVC5s6nHc7jV1OubZXtg9xl62ylfkr/exec';
let busy=false, bridgeReady=false, connected=false, pending=new Map(), bridgeFrame=null, bridgeWindow=null;
const $=id=>document.getElementById(id);
const say=(id,msg)=>$(id).textContent=msg;
const norm=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
const clean=s=>String(s||'').replace(/\s+/g,' ').trim().replace(/^[\s:;]+|[\s:;]+$/g,'');
const literal=s=>String(s??'').trim();
function actaKey(value){const v=literal(value);if(!v)return '';if(/^\d+$/.test(v))return v.replace(/^0+(?=\d)/,'');return v.replace(/\s+/g,' ').toLocaleUpperCase('es');}
function setBusy(v){busy=v;$('search').disabled=v||!connected;$('connect').disabled=v;}
let bridgePingTimer=null, bridgePingCount=0;
function startBridgeHandshake(){
  if(bridgePingTimer)clearInterval(bridgePingTimer);
  bridgePingCount=0;
  bridgePingTimer=setInterval(()=>{
    if(bridgeReady){clearInterval(bridgePingTimer);bridgePingTimer=null;return;}
    if(!bridgeFrame||!bridgeFrame.contentWindow||bridgePingCount++>50){
      if(bridgePingTimer){clearInterval(bridgePingTimer);bridgePingTimer=null;}
      if(!bridgeReady)say('authStatus','No se pudo iniciar el puente con Google. Revisá la conexión e intentá recargar la aplicación.');
      return;
    }
    bridgeFrame.contentWindow.postMessage({type:'ACTAS_BRIDGE_PING'},'*');
  },600);
}
function setupBridge(){
  bridgeFrame=document.createElement('iframe');
  bridgeFrame.id='actasBridge';
  bridgeFrame.title='Conexión segura con Google Drive';
  bridgeFrame.setAttribute('aria-hidden','true');
  bridgeFrame.style.cssText='position:fixed;width:1px;height:1px;left:0;top:0;opacity:0;pointer-events:none;border:0;';
  bridgeFrame.src=BRIDGE_URL;
  document.body.appendChild(bridgeFrame);
  startBridgeHandshake();
}
function bridgeCall(action,payload){
  return new Promise((resolve,reject)=>{
    if(!bridgeReady||!bridgeWindow){reject(new Error('El servidor de Google todavía está iniciando. Esperá unos segundos y volvé a intentar.'));return;}
    const id=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2));
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error('El servidor no respondió a tiempo. Revisá la conexión e intentá nuevamente.'));},120000);
    pending.set(id,{resolve,reject,timer});
    bridgeWindow.postMessage({type:'ACTAS_BRIDGE_CALL',id:id,action:action,payload:Object.assign({},payload,{key:localStorage.getItem('actas_access_key')||''})},'*');
  });
}
window.addEventListener('message',event=>{
  const data=event.data||{};
  if(data.type==='ACTAS_BRIDGE_READY'){
    // Apps Script puede mostrar Bridge.html dentro de un marco intermedio.
    // En ese caso, el aviso llega desde el marco interno y no desde el
    // contentWindow exterior. Se acepta el marco directo o un origen oficial
    // de Apps Script, manteniendo la comunicación ligada al mensaje READY.
    const directFrame=!!bridgeFrame&&event.source===bridgeFrame.contentWindow;
    let trustedAppsScriptOrigin=false;
    try {
      const originUrl=new URL(event.origin);
      trustedAppsScriptOrigin=
        originUrl.protocol==='https:' &&
        (originUrl.hostname==='script.google.com' ||
         originUrl.hostname==='script.googleusercontent.com' ||
         originUrl.hostname.endsWith('.script.googleusercontent.com'));
    } catch (e) {
      trustedAppsScriptOrigin=false;
    }
    // HtmlService puede entregar Bridge.html dentro de un marco sandbox con origen opaco "null".
    // READY solo anuncia disponibilidad; las respuestas posteriores siguen ligadas
    // estrictamente al mismo event.source antes de aceptar resultados.
    const opaqueSandboxReady = event.origin === 'null' && !!bridgeFrame && event.source !== window;
    if(!directFrame&&!trustedAppsScriptOrigin&&!opaqueSandboxReady)return;
    if(event.source===window)return;
    bridgeWindow=event.source;
    bridgeReady=true;
    if(bridgePingTimer){clearInterval(bridgePingTimer);bridgePingTimer=null;}
    say('authStatus','Servidor disponible. Ingresá tu clave y presioná “Conectar con Google Drive”.');
    return;
  }
  if(!bridgeReady||event.source!==bridgeWindow)return;
  if(data.type!=='ACTAS_BRIDGE_RESULT'||!data.id)return;
  const item=pending.get(data.id);if(!item)return;
  clearTimeout(item.timer);pending.delete(data.id);
  if(data.ok)item.resolve(data.value);else item.reject(new Error(data.value&&data.value.message?data.value.message:'Error del servidor de Google Apps Script.'));
});
$('accessKey').value=localStorage.getItem('actas_access_key')||'';
if(localStorage.getItem('actas_template_b64'))$('templateFile').insertAdjacentHTML('afterend','<p class="small" id="templateSaved">Plantilla Excel cargada y guardada en este navegador.</p>');
$('templateFile').addEventListener('change',async e=>{
  const f=e.target.files&&e.target.files[0];if(!f)return;
  try{const buf=await f.arrayBuffer();let bin='';const bytes=new Uint8Array(buf);for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,i+0x8000));localStorage.setItem('actas_template_b64',btoa(bin));let el=$('templateSaved');if(!el){el=document.createElement('p');el.id='templateSaved';el.className='small';e.target.after(el)}el.textContent='Plantilla Excel cargada y guardada en este navegador.';}
  catch(err){say('authStatus','No se pudo guardar la plantilla: '+err.message);}
});
$('saveKey').onclick=()=>{
  const key=$('accessKey').value.trim();
  if(key.length<20){say('authStatus','La clave debe tener al menos 20 caracteres.');return;}
  localStorage.setItem('actas_access_key',key);
  say('authStatus','Clave guardada en este navegador. Ahora presioná “Conectar con Google Drive”.');
};
$('connect').onclick=async()=>{
  const key=$('accessKey').value.trim();
  if(key.length<20){say('authStatus','Ingresá la clave de acceso que configuraste en Apps Script.');return;}
  localStorage.setItem('actas_access_key',key);
  if(!bridgeReady){say('authStatus','El servidor todavía está cargando. Esperá unos segundos y volvé a intentar.');return;}
  $('connect').disabled=true;say('authStatus','Verificando conexión con Google Drive…');
  try{
    const status=await bridgeCall('status',{});
    const driveAccount=String(status.effectiveUser||'').trim().toLowerCase();
    if(driveAccount!=='extraccionesc4@gmail.com'){
      throw new Error('El servidor no está ejecutándose como EXTRACCIONESC4@gmail.com. Cuenta detectada: '+(status.effectiveUser||'no identificada')+'.');
    }
    connected=!!status.connected;
    if(!connected)throw new Error('El servidor respondió, pero no confirmó acceso a Google Drive.');
    say('authStatus','Conectado correctamente a Google Drive como '+status.effectiveUser+'. Carpeta de destino: '+status.folderName+'.');
    $('search').disabled=false;
  }catch(err){connected=false;$('search').disabled=true;say('authStatus','No se pudo conectar: '+err.message);}
  finally{$('connect').disabled=false;}
};
$('accessKey').addEventListener('keydown',e=>{if(e.key==='Enter')$('connect').click();});
$('clear').onclick=()=>{$('terms').value='';say('runStatus','Búsqueda limpiada.');};
function parsePdfText(full,filename){
  const pages=full.pages||[],whole=pages.join('\n'),warnings=[];
  let fm=filename.match(/(?:ACTA\s*)?(\d{4,})/i),fileNo=fm?fm[1]:'';
  // El número se toma del campo del documento, no del nombre del archivo.
  let rm=whole.match(/INFORME\s*N[°º.]?\s*[:\-]?\s*(\d[\d./-]*)/i);
  const reportNo=rm?literal(rm[1]):'';
  if(fileNo&&reportNo&&fileNo!==reportNo)warnings.push('Número distinto: nombre del archivo '+fileNo+'; informe dentro del PDF '+reportNo+'.');
  if(!reportNo)warnings.push('No se pudo identificar el número de acta dentro del documento; se dejó vacío y no se utilizó el nombre del archivo.');
  else if(fileNo&&!reportNo)warnings.push('No se pudo leer el número de informe dentro del PDF; el archivo indica '+fileNo+'.');
  else if(reportNo&&!fileNo)warnings.push('No se pudo identificar un número de acta en el nombre del archivo.');
  const first=pages[0]||'';let street='',number='';
  let m=first.match(/Calle\s*:\s*(.*?)\s+N[°º]?\s*(.*?)\s*(?:Arbol Seco|Árbol Seco|Arbol Semi|Árbol Semi|$)/is);
  if(m){street=literal(m[1]);number=clean(m[2]);}
  if(!street){const second=pages[1]||whole;m=second.match(/CALLE\s*:\s*(.*?)\s+(\d{1,5}[^\n]*)/i);if(m){street=literal(m[1]);number=clean(m[2]);}}
  number=number.split(/\s+(?:Arbol|Árbol)\s+(?:Seco|Semi)/i)[0];
  number=clean(number).replace(/\s+[xX]$/,'').replace(/\s*\(?exacto\)?$/i,'').trim();
  let reference='';m=number.match(/\s+((?:\d+[+-]|[+-]\d+|LA|LD|FTE|EJ\.?|FDO\.?|PB|UF|LOCAL|ESQ\.?)(?:\s+(?:LA|LD|FTE|EJ\.?|FDO\.?|PB|UF|LOCAL|ESQ\.?))*)$/i);
  if(m){reference=clean(m[1]);number=clean(number.slice(0,m.index));}
  let species='';m=first.match(/Especie\s+bot[aá]nica\s*:\s*(.*?)(?:\n|$)/i);if(m)species=literal(m[1]);
  let height='',dap='';m=first.match(/Altura\s+aprox\.\s*\(m\)\s*:\s*([\d.,]+).*?DAP\s*\(cm\)\s*:\s*([\d.,]+)/is);if(m){height=clean(m[1]);dap=clean(m[2]);}
  let notice='';m=first.match(/Aviso\s*:\s*([^\n]*)/i);if(m)notice=clean(m[1]);
  [['calle',street],['altura/domicilio',number],['especie',species],['altura del árbol',height],['DAP',dap]].forEach(pair=>{if(!pair[1])warnings.push('No se pudo extraer el campo '+pair[0]+'.');});
  return {acta:reportNo,file_number:fileNo,report_number:reportNo,calle:street,altura_domicilio:number,referencia:reference,especie:species,altura_arbol:height,dap:dap,aviso:notice,filename:filename,warnings:warnings};
}
async function extractPdf(bytes,filename){
  const pdf=await pdfjsLib.getDocument({data:bytes.slice()}).promise,pages=[];
  for(let p=1;p<=pdf.numPages;p++){const page=await pdf.getPage(p),tc=await page.getTextContent();let line='',out='',lastY=null;for(const it of tc.items){const y=it.transform&&it.transform[5]!==undefined?it.transform[5]:0;if(lastY!==null&&Math.abs(y-lastY)>3){out+=line+'\n';line='';}line+=it.str+' ';lastY=y;}out+=line;pages.push(out);}
  return parsePdfText({pages:pages},filename);
}
function matchesTerm(rec,filename,terms){const hay=norm([filename,rec.acta,rec.calle,rec.altura_domicilio,rec.referencia].join(' '));return terms.some(t=>hay.includes(norm(t)));}
function sortKey(a,b){const x=parseInt(a.acta,10),y=parseInt(b.acta,10);if(Number.isFinite(x)&&Number.isFinite(y))return x-y;if(Number.isFinite(x))return -1;if(Number.isFinite(y))return 1;return norm(a.acta).localeCompare(norm(b.acta),'es');}
async function makeExcel(records){
  const b64=localStorage.getItem('actas_template_b64');
  if(!b64)throw new Error('Primero seleccioná la plantilla Excel original (RS cuadro en blanco.xlsx) en la sección de conexión.');
  const raw=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),wb=new ExcelJS.Workbook();await wb.xlsx.load(raw.buffer);
  const ws=wb.worksheets[0];for(let r=3;r<=Math.max(ws.rowCount,3);r++){for(let c=1;c<=7;c++)ws.getCell(r,c).value=null;}
  records.forEach((item,i)=>{const row=ws.getRow(i+3);[item.acta,item.calle,item.altura_domicilio,item.referencia,item.especie,item.altura_arbol,item.dap].forEach((v,j)=>row.getCell(j+1).value=v||'');row.commit();});
  return new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
async function makeMergedPdf(files){
  const merged=await PDFLib.PDFDocument.create();
  for(const item of files){
    let pdf;
    try{
      pdf=await pdfjsLib.getDocument({data:item.bytes.slice()}).promise;
    }catch(e){
      throw new Error('No se pudo abrir para consolidar el archivo "'+item.name+'". Detalle: '+(e&&e.message?e.message:String(e)));
    }
    for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
      const page=await pdf.getPage(pageNo);
      const scale=1.5,viewport=page.getViewport({scale:scale});
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(viewport.width);
      canvas.height=Math.ceil(viewport.height);
      const ctx=canvas.getContext('2d',{alpha:false});
      await page.render({canvasContext:ctx,viewport:viewport, background:'rgb(255,255,255)'}).promise;
      const dataUrl=canvas.toDataURL('image/png');
      const base64=dataUrl.split(',')[1];
      const binary=atob(base64),pngBytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)pngBytes[i]=binary.charCodeAt(i);
      const image=await merged.embedPng(pngBytes);
      const outPage=merged.addPage([viewport.width/scale,viewport.height/scale]);
      outPage.drawImage(image,{x:0,y:0,width:viewport.width/scale,height:viewport.height/scale});
      canvas.width=0;canvas.height=0;
    }
    pageCleanup_(pdf);
  }
  return new Blob([await merged.save()],{type:'application/pdf'});
}
function pageCleanup_(pdf){try{pdf.cleanup();pdf.destroy();}catch(e){}}

function base64ToBytes(value,name,mimeType){
  if(typeof value!=='string'||!value.trim())throw new Error('El PDF '+(name||'')+' llegó vacío desde Google Drive.');
  let base64=value.trim();
  const comma=base64.indexOf(',');
  if(base64.startsWith('data:')&&comma!==-1)base64=base64.slice(comma+1);
  base64=base64.replace(/\\s/g,'').replace(/-/g,'+').replace(/_/g,'/');
  while(base64.length%4)base64+='=';
  let binary;
  try{binary=atob(base64);}catch(error){throw new Error('No se pudo decodificar el PDF '+(name||'')+' recibido desde Google Drive.');}
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  if(bytes.length<5||bytes[0]!==37||bytes[1]!==80||bytes[2]!==68||bytes[3]!==70)throw new Error('El archivo '+(name||'')+' no contiene un PDF válido.');
  return bytes;
}
function downloadBlob(name,blob){
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  link.style.display='none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

const nativeSavePending=new Map();
function blobToBase64(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>{const value=String(reader.result||''),comma=value.indexOf(',');if(comma<0)reject(new Error('No se pudo preparar el archivo para guardarlo.'));else resolve(value.slice(comma+1));};
    reader.onerror=()=>reject(new Error('No se pudo leer el archivo generado.'));
    reader.readAsDataURL(blob);
  });
}
window.addEventListener('message',event=>{
  if(event.source!==window.parent)return;
  const data=event.data||{};
  if(data.type!=='C4_ACTAS_SAVE_RESULT'||!data.requestId)return;
  const item=nativeSavePending.get(data.requestId);
  if(!item)return;
  clearTimeout(item.timer);nativeSavePending.delete(data.requestId);
  if(data.ok)item.resolve(data.folder||'Descargas/Comuna 4 - Actas');
  else item.reject(new Error(data.error||'Android no pudo guardar '+item.name+'.'));
});
async function saveGeneratedFile(name,blob){
  if(window.parent===window){downloadBlob(name,blob);return 'Descargas del navegador';}
  const mimeType=String(blob.type||'application/octet-stream').split(';')[0];
  const dataBase64=await blobToBase64(blob);
  const requestId=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2));
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{nativeSavePending.delete(requestId);reject(new Error('La aplicación no confirmó el guardado de '+name+'. Volvé a intentar.'));},90000);
    nativeSavePending.set(requestId,{resolve,reject,timer,name});
    window.parent.postMessage({type:'C4_ACTAS_SAVE_FILE',requestId,fileName:name,mimeType,dataBase64},'*');
  });
}

function wait(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
async function run(){
  if(busy)return;
  if(!connected){say('runStatus','Primero conectate con Google Drive.');return;}
  const terms=$('terms').value.split(/\r?\n/).map(clean).filter(Boolean);
  if(!terms.length){say('runStatus','Ingresá al menos un número de acta o domicilio.');return;}
  setBusy(true);
  try{
    say('runStatus','Buscando PDF en Google Drive…');
    const found=await bridgeCall('listPdfs',{terms:terms});
    if(!found.length){say('runStatus','No se encontraron PDF coincidentes en Google Drive.');return;}
    say('runStatus',found.length+' PDF coincidentes. Descargando y leyendo…');
    const records=[],originals=[],seenDriveIds=new Set(),seenActas=new Map(),duplicateNotes=[];
    for(let i=0;i<found.length;i++){
      if(seenDriveIds.has(found[i].id))continue;
      seenDriveIds.add(found[i].id);
      say('runStatus','Leyendo PDF '+(i+1)+'/'+found.length+': '+found[i].name);
      const file=await bridgeCall('getPdf',{id:found[i].id});if(!file||typeof file!=='object')throw new Error('Google Drive devolvió una respuesta vacía al descargar '+found[i].name+'.');const bytes=base64ToBytes(file.base64,file.name||found[i].name,file.mimeType);
      const rec=await extractPdf(bytes,file.name);
      if(!matchesTerm(rec,file.name,terms))continue;
      rec.drive_id=file.id;
      const key=actaKey(rec.acta);
      if(key&&seenActas.has(key)){duplicateNotes.push('Acta '+rec.acta+': se omitió el archivo duplicado "'+rec.filename+'". Se conservó "'+seenActas.get(key)+'".');continue;}
      if(key)seenActas.set(key,rec.filename);
      records.push(rec);originals.push({bytes:bytes,name:file.name,record:rec});
    }
    if(!records.length){say('runStatus','Drive encontró archivos, pero ninguno confirmó los criterios al revisar el texto extraído. No se generaron resultados.');return;}
    records.sort(sortKey);originals.sort((a,b)=>sortKey(a.record,b.record));
    const groups=new Map();
    for(const x of records){const k=norm(x.calle)+'|'+norm(x.altura_domicilio);if(x.calle&&x.altura_domicilio)groups.set(k,[...(groups.get(k)||[]),x]);}
    for(const g of groups.values())if(g.length>1)g.forEach(x=>x.warnings.push('Hay más de un PDF para el mismo domicilio dentro de esta búsqueda; verificar si corresponde.'));
    const stamp=new Date().toISOString().replace(/[-:T]/g,'').slice(0,14);
    const xblob=await makeExcel(records),pblob=await makeMergedPdf(originals);
    // Los PDF se procesan en memoria: no se crean copias temporales en el teléfono ni en Drive.
    originals.length=0;
    let warn='ADVERTENCIAS PARA REVISION MANUAL\n\n';
    if(duplicateNotes.length)warn+='DUPLICADOS OMITIDOS\n'+duplicateNotes.map(x=>' - '+x).join('\n')+'\n\n';
    for(const x of records)if(x.warnings.length)warn+=x.filename+' | ACTA '+(x.acta||'SIN IDENTIFICAR')+'\n'+x.warnings.map(w=>'  - '+w).join('\n')+'\n\n';
    if(warn==='ADVERTENCIAS PARA REVISION MANUAL\n\n')warn+='No se detectaron inconsistencias en los campos controlados.\n';
    const wblob=new Blob([warn],{type:'text/plain;charset=utf-8'});
    const xname='Actas_Comuna4_'+stamp+'.xlsx',pname='Actas_Consolidadas_Comuna4_'+stamp+'.pdf',wname='Advertencias_Comuna4_'+stamp+'.txt';
    say('runStatus','Se procesaron '+records.length+' actas. Duplicados omitidos: '+duplicateNotes.length+'. Guardando los archivos generados…');
    const folder=await saveGeneratedFile(xname,xblob);
    await wait(350);
    await saveGeneratedFile(pname,pblob);
    await wait(350);
    await saveGeneratedFile(wname,wblob);
    const destination=window.parent===window?'la carpeta Descargas del navegador':folder;
    say('runStatus','Finalizado. '+records.length+' actas procesadas. Duplicados omitidos: '+duplicateNotes.length+'.\nExcel: '+xname+'\nPDF consolidado: '+pname+'\nAdvertencias: '+wname+'\nArchivos guardados en '+destination+'. Los PDF originales de Drive no fueron modificados.');
  }catch(e){console.error(e);say('runStatus','No se pudo completar el proceso.\n'+(e&&e.message?e.message:e));}
  finally{setBusy(false);}
}
$('search').onclick=run;
setupBridge();
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.warn));
if(location.protocol!=='https:'&&location.hostname!=='localhost')say('authStatus','La aplicación debe abrirse desde un sitio HTTPS para conectarse con Google Drive.');
