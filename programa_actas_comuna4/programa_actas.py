# -*- coding: utf-8 -*-
"""Buscador de Actas - Comuna 4."""
import os,re,io,sys,threading,unicodedata
from pathlib import Path
from datetime import datetime
import tkinter as tk
from tkinter import ttk,filedialog,messagebox
import pdfplumber
from openpyxl import Workbook,load_workbook
from pypdf import PdfReader,PdfWriter

APP='BuscadorActasComuna4'
BASE=Path(os.getenv('APPDATA',str(Path.home())))/APP
BASE.mkdir(parents=True,exist_ok=True)
SCOPES=['https://www.googleapis.com/auth/drive']
SHEET_ID='1QfUU7ybYMtGfczeKFf40-Aw_Lx-g-8Y3'

def norm(s):
 s=unicodedata.normalize('NFKD',str(s or '')).encode('ascii','ignore').decode()
 return re.sub(r'\s+',' ',s).strip().lower()
def clean(s): return re.sub(r'\s+',' ',str(s or '')).strip(' \t\r\n:;')
def template_path():
 p=BASE/'plantilla.xlsx'
 embedded=Path(getattr(sys,'_MEIPASS',Path(__file__).resolve().parent))/'plantilla.xlsx.b64'
 if not p.exists() and embedded.exists():
  import base64
  p.write_bytes(base64.b64decode(embedded.read_text(encoding='ascii')))
 if not p.exists():
  w=Workbook();s=w.active;s.title='Hoja1'
  for c,v in enumerate(['ACTA','CALLE','ALTURA','REFERENCIA','ESPECIE','ALTURA','DAP'],1):
   x=s.cell(2,c,v);x.font=__import__('openpyxl').styles.Font(bold=True)
  widths=[14,30,14,16,36,14,14]
  for i,z in enumerate(widths,1): s.column_dimensions[__import__('openpyxl').utils.get_column_letter(i)].width=z
  w.save(p)
 return p

def extract(path,name=None):
 with pdfplumber.open(str(path)) as pdf: pages=[x.extract_text() or '' for x in pdf.pages]
 full='\n'.join(pages); first=pages[0] if pages else ''; fname=name or Path(path).name; warn=[]
 m=re.search(r'(?:ACTA\s*)?(\d{4,})',fname,re.I); fn=m.group(1) if m else ''
 m=re.search(r'INFORME\s*N[°º.]?\s*[:\-]?\s*(\d{4,})',full,re.I); rn=m.group(1) if m else ''
 if fn and rn and fn!=rn: warn.append(f'Número distinto: nombre del archivo {fn}; informe dentro del PDF {rn}.')
 elif fn and not rn: warn.append(f'No se pudo leer el número de informe dentro del PDF; el archivo indica {fn}.')
 street=number=''
 m=re.search(r'Calle\s*:\s*(.*?)\s+N[°º]?\s*(.*?)\s*(?:Arbol Seco|Árbol Seco|Arbol Semi|Árbol Semi|$)',first,re.I|re.S)
 if m: street,number=clean(m.group(1)),clean(m.group(2))
 if not street:
  sec=pages[1] if len(pages)>1 else full
  m=re.search(r'CALLE\s*:\s*(.*?)\s+(\d{1,5}[^\n]*)',sec,re.I)
  if m: street,number=clean(m.group(1)),clean(m.group(2))
 number=re.split(r'\s+(?:Arbol|Árbol)\s+(?:Seco|Semi)',number,flags=re.I)[0]
 number=re.sub(r'\s+[xX]$','',clean(number)).strip()
 number=re.sub(r'\s*\(?exacto\)?$','',number,flags=re.I).strip()
 ref='';m=re.search(r'\s+((?:\d+[+-]|[+-]\d+|FTE|EJ\.?|FDO\.?|PB|UF|LOCAL|ESQ\.?)(?:\s+(?:FTE|EJ\.?|FDO\.?|PB|UF|LOCAL|ESQ\.?))*)$',number,re.I)
 if m: ref=clean(m.group(1)).upper();number=clean(number[:m.start()])
 m=re.search(r'Especie\s+bot[aá]nica\s*:\s*(.*?)(?:\n|$)',first,re.I); species=clean(m.group(1)) if m else ''
 m=re.search(r'Altura\s+aprox\.\s*\(m\)\s*:\s*([\d.,]+).*?DAP\s*\(cm\)\s*:\s*([\d.,]+)',first,re.I|re.S)
 height,dap=(clean(m.group(1)),clean(m.group(2))) if m else ('','')
 for label,val in [('calle',street),('altura/domicilio',number),('especie',species),('altura del árbol',height),('DAP',dap)]:
  if not val: warn.append('No se pudo extraer el campo '+label+'.')
 return dict(acta=rn or fn,filename=fname,path=str(path),calle=street,dom=number,ref=ref,especie=species,altura=height,dap=dap,warn=warn)

def make_outputs(records,outdir):
 out=Path(outdir);out.mkdir(parents=True,exist_ok=True);stamp=datetime.now().strftime('%Y%m%d_%H%M%S')
 records.sort(key=lambda r:(0,int(r['acta'])) if r['acta'].isdigit() else (1,norm(r['acta'])))
 groups={}
 for r in records:
  k=(norm(r['calle']),norm(r['dom']))
  if all(k): groups.setdefault(k,[]).append(r)
 for g in groups.values():
  if len(g)>1:
   for r in g:r['warn'].append('Hay más de un PDF para el mismo domicilio; verificar.')
 wb=load_workbook(template_path());ws=wb[wb.sheetnames[0]]
 for row in ws.iter_rows(min_row=3,max_row=ws.max_row,min_col=1,max_col=7):
  for c in row:c.value=None
 for i,r in enumerate(records,3):
  for j,v in enumerate([r['acta'],r['calle'],r['dom'],r['ref'],r['especie'],r['altura'],r['dap']],1):ws.cell(i,j).value=v
 x=out/f'Actas_Comuna4_{stamp}.xlsx';wb.save(x)
 writer=PdfWriter()
 for r in records:
  try:
   for page in PdfReader(r['path']).pages:writer.add_page(page)
  except Exception as e:r['warn'].append('No se pudo incorporar el PDF: '+str(e))
 p=out/f'Actas_Consolidadas_Comuna4_{stamp}.pdf'
 if writer.pages:
  with open(p,'wb') as f:writer.write(f)
 else:p=None
 lines=[]
 for r in records:
  if r['warn']:lines.append(r['filename']+' | ACTA '+(r['acta'] or 'SIN IDENTIFICAR'));lines += [' - '+z for z in r['warn']]
 w=out/f'Advertencias_Comuna4_{stamp}.txt';w.write_text(('ADVERTENCIAS PARA REVISION MANUAL\n\n'+'\n'.join(lines)) if lines else 'No se detectaron inconsistencias en los campos controlados.\n',encoding='utf-8')
 return x,p,w

def drive_service():
 from google.oauth2.credentials import Credentials
 from google_auth_oauthlib.flow import InstalledAppFlow
 from google.auth.transport.requests import Request
 from googleapiclient.discovery import build
 token=BASE/'token.json';client=BASE/'credentials.json'
 if not client.exists():raise RuntimeError('Primero pulsá Configurar Google y seleccioná el archivo OAuth credentials.json.')
 creds=Credentials.from_authorized_user_file(str(token),SCOPES) if token.exists() else None
 if not creds or not creds.valid:
  if creds and creds.expired and creds.refresh_token:creds.refresh(Request())
  else:creds=InstalledAppFlow.from_client_secrets_file(str(client),SCOPES).run_local_server(port=0)
  token.write_text(creds.to_json(),encoding='utf-8')
 return build('drive','v3',credentials=creds)

def search_drive(terms,callback):
 from googleapiclient.http import MediaIoBaseDownload,MediaFileUpload
 svc=drive_service();clauses=[]
 for t in terms:
  t=clean(t).replace("'","\\'")
  clauses += [f"name contains '{t}'",f"fullText contains '{t}'"]
 q="mimeType='application/pdf' and trashed=false and ("+' or '.join(clauses)+')'
 files=[];page=None
 while True:
  res=svc.files().list(q=q,pageSize=1000,pageToken=page,fields='nextPageToken,files(id,name)').execute()
  files+=res.get('files',[]);page=res.get('nextPageToken')
  if not page:break
 found=[];tmp=BASE/'pdf_temp';tmp.mkdir(exist_ok=True)
 for i,f in enumerate({x['id']:x for x in files}.values(),1):
  callback(f'Leyendo PDF {i}: {f["name"]}')
  b=io.BytesIO();d=MediaIoBaseDownload(b,svc.files().get_media(fileId=f['id']));done=False
  while not done:_,done=d.next_chunk()
  local=tmp/(f['id']+'.pdf');local.write_bytes(b.getvalue());r=extract(local,f['name'])
  hay=norm(' '.join([f['name'],r['acta'],r['calle'],r['dom']]))
  if any(norm(t) in hay for t in terms):found.append(r)
 meta=svc.files().get(fileId=SHEET_ID,fields='parents').execute();parents=meta.get('parents',[])
 if not parents:raise RuntimeError('No se pudo identificar la carpeta de Drive que contiene la planilla.')
 return found,svc,parents[0]

class App:
 def __init__(self,root):
  self.root=root;root.title('Buscador de Actas - Comuna 4');root.geometry('760x530')
  f=ttk.Frame(root,padding=16);f.pack(fill='both',expand=True)
  ttk.Label(f,text='BUSCADOR DE ACTAS - COMUNA 4',font=('Segoe UI',16,'bold')).pack(anchor='w')
  ttk.Label(f,text='Ingresá números de acta y/o domicilios. Un criterio por línea.').pack(anchor='w',pady=(10,4))
  self.q=tk.Text(f,height=7);self.q.pack(fill='x')
  self.out=tk.StringVar(value=str(Path.home()/'Documents'/'Actas_Comuna4'))
  ttk.Label(f,text='Carpeta temporal local:').pack(anchor='w',pady=(10,3))
  row=ttk.Frame(f);row.pack(fill='x');ttk.Entry(row,textvariable=self.out).pack(side='left',fill='x',expand=True);ttk.Button(row,text='Examinar',command=self.pick).pack(side='left',padx=5)
  row=ttk.Frame(f);row.pack(fill='x',pady=12)
  self.btn=ttk.Button(row,text='Buscar en Google Drive y guardar resultados allí',command=self.run);self.btn.pack(side='left')
  ttk.Button(row,text='Configurar Google',command=self.config).pack(side='left',padx=8)
  ttk.Button(row,text='Probar PDF locales',command=self.local).pack(side='left')
  self.status=tk.StringVar(value='Listo. Configurá Google para la primera búsqueda.');ttk.Label(f,textvariable=self.status,wraplength=700).pack(anchor='w')
  ttk.Label(f,text='Se genera una copia Excel, un PDF unido en orden ascendente y un informe de advertencias. Los originales no se modifican.',wraplength=700).pack(anchor='w',pady=10)
 def pick(self):
  p=filedialog.askdirectory()
  if p:self.out.set(p)
 def config(self):
  p=filedialog.askopenfilename(filetypes=[('JSON','*.json')],title='Elegí credentials.json de OAuth')
  if p:
   (BASE/'credentials.json').write_bytes(Path(p).read_bytes());messagebox.showinfo('Google','Configuración guardada. La primera búsqueda abrirá la autorización de Google.')
 def terms(self):return [x.strip() for x in self.q.get('1.0','end').splitlines() if x.strip()]
 def finish(self,rs,drive=None):
  if not rs:messagebox.showinfo('Sin resultados','No se encontraron actas.');self.btn.config(state='normal');return
  x,p,w=make_outputs(rs,self.out.get())
  if drive:
   svc,folder=drive
   from googleapiclient.http import MediaFileUpload
   for z in [x,p,w]:
    if z:svc.files().create(body={'name':z.name,'parents':[folder]},media=MediaFileUpload(str(z),resumable=True),fields='id').execute()
   msg='Archivos guardados en la carpeta de Drive de la planilla:\n'+ '\n'.join(z.name for z in [x,p,w] if z)
  else:msg=f'Archivos creados en {self.out.get()}'
  messagebox.showinfo('Terminado',f'Actas procesadas: {len(rs)}\nCon advertencias: {sum(bool(r["warn"]) for r in rs)}\n\n{msg}');self.btn.config(state='normal');self.status.set('Proceso terminado.')
 def run(self):
  terms=self.terms()
  if not terms:messagebox.showwarning('Búsqueda','Ingresá un número de acta o domicilio.');return
  self.btn.config(state='disabled')
  def job():
   try:
    rs,svc,folder=search_drive(terms,lambda s:self.root.after(0,lambda:self.status.set(s)))
    self.root.after(0,lambda:self.finish(rs,(svc,folder)))
   except Exception as e:self.root.after(0,lambda:(self.btn.config(state='normal'),messagebox.showerror('Error',str(e))))
  threading.Thread(target=job,daemon=True).start()
 def local(self):
  files=filedialog.askopenfilenames(filetypes=[('PDF','*.pdf')])
  if not files:return
  terms=[norm(t) for t in self.terms()];rs=[]
  for p in files:
   r=extract(p);hay=norm(' '.join([Path(p).name,r['acta'],r['calle'],r['dom']]))
   if not terms or any(t in hay for t in terms):rs.append(r)
  self.finish(rs)
def main():
 root=tk.Tk();App(root);root.mainloop()
if __name__=='__main__':main()
