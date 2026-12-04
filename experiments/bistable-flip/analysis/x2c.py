import zipfile,re,sys,csv,xml.etree.ElementTree as ET
f,o=sys.argv[1:3]; z=zipfile.ZipFile(f); M='{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
ss=[''.join(t.text or '' for t in si.iter(M+'t')) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall(M+'si')] if 'xl/sharedStrings.xml' in z.namelist() else []
sh=ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
def col(r):
    n=0
    for ch in re.match(r'[A-Z]+',r).group(): n=n*26+ord(ch)-64
    return n-1
rows=[]
for r in sh.iter(M+'row'):
    d={}
    for c in r.findall(M+'c'):
        v=c.find(M+'v'); t=c.find(M+'is')
        d[col(c.get('r'))]=(ss[int(v.text)] if c.get('t')=='s' else v.text) if v is not None else (''.join(x.text or '' for x in t.iter(M+'t')) if t is not None else None)
    rows.append(d)
n=max(max(r) for r in rows if r)+1
csv.writer(open(o,'w',newline='')).writerows([[r.get(i) for i in range(n)] for r in rows]); print(len(rows)-1,'rows')
