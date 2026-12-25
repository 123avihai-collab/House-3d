import math
HEAD='partdown 3\npart "%s" {\n  material "%s" (density: %s kg/m3)\n  color "%s"\n  bought\n'
O='  frame o = place(origin: [0, 0, 0], z: [0, 0, 1], x: [1, 0, 0])\n}\n'
f=lambda v:f'{round(v,3):g} mm' if abs(v)>5e-4 else '0'
V=lambda p:'['+', '.join(f(c) for c in p)+']'
D=lambda p:'['+', '.join(f'{c:.6f}' for c in p)+']'
def w(n,t): open(n+'.part.txt','w').write(t)
# ---------- jets
w('acc_jet_ball',HEAD%("עין הג׳ט, פתח 160 (להמחשה)","Polypropylene","905","#fafaf7")+'''  // rough: קוטר הפתח והטיה של 25 מעלות מהנתונים. הצורה להמחשה, לאמת בדף היצרן
  param nozzle = 160 mm "קוטר פתח לפי הנתונים"
  // כדור שמתארך לצווארון, עם שפה מעוגלת בקצה
  sketch half on xz { profile = (circle(r: 104 mm) & rect(104 mm, 105 mm, center: [52 mm, -7.5 mm])) + polygon([[0, 40 mm], [96 mm, 40 mm], [91 mm, 52 mm], [88 mm, 66 mm], [87 mm, 78 mm], [0, 78 mm]]) }
  ball = revolve(half, axis: y)
  // המעבר לאוויר, בקוטר מהנתונים
  sketch bore_plan on xy(-60 mm) { bore = circle(d: nozzle) }
  bore = cut(bore_plan, depth: 320 mm, both: true)
  // כניסה מתרחבת, כדי שהאוויר ייכנס חלק
  sketch mouth_half on xz { mouth = polygon([[0, -61 mm], [83.5 mm, -61 mm], [81.5 mm, -50 mm], [80 mm, -35 mm], [0, -35 mm]]) }
  mouth = cut(mouth_half, axis: y)
  // שפה עגולה ביציאה
  sketch lip_half on xz { lip = circle(r: 4.5 mm, center: [84.5 mm, 78 mm]) }
  lip = revolve(lip_half, axis: y)
  frame o = place(origin: [0, 0, 0], z: [0, 0, 1], x: [1, 0, 0])
  frame pin = place(origin: [0, 0, 0], z: [1, 0, 0], x: [0, 0, 1])
}
''')
w('acc_jet_ring',HEAD%("בית הג׳ט, קוטר 240 (להמחשה)","Polypropylene","905","#f1f1ed")+'''  // rough: הקוטר 240 (תעלה + 4 ס״מ) והמיקום לפי הנתונים. הצורה להמחשה
  // מרכז הכדור 70 מ"מ לפני קצה התעלה, לפי הנתונים
  // גוף שנכנס לגבס, ומסגרת דקה שמכסה את החור
  sketch half on xz { profile = polygon([[0, -66 mm], [111 mm, -66 mm], [111 mm, 3 mm], [120 mm, 3 mm], [120 mm, 7 mm], [117 mm, 12 mm], [112 mm, 15 mm], [0, 15 mm]]) }
  ring = revolve(half, axis: y)
  // מושב הכדור
  sketch ballcut on xz { c = circle(r: 107 mm) & rect(107 mm, 300 mm, center: [53.5 mm, 0]) }
  socket = cut(ballcut, axis: y)
  sketch bore_plan on xy(-66 mm) { bore = circle(d: 200 mm) }
  bore = cut(bore_plan, depth: 40 mm, both: true)
  // חריץ לאטם
  sketch groove_half on xz { groove = rect(10 mm, 4 mm, center: [105 mm, 9 mm]) }
  groove = cut(groove_half, axis: y)
  // צווארון שנכנס לתוך השרוול
  sketch neck_half on xz { neck = polygon([[95 mm, -105 mm], [99 mm, -105 mm], [99 mm, -70 mm], [111 mm, -70 mm], [111 mm, -64 mm], [95 mm, -64 mm]]) }
  neck = revolve(neck_half, axis: y)
'''+O)
w('acc_jet_seal',HEAD%("אטם גומי של הג׳ט (להמחשה)","EPDM","1200","#2b2d2f")+'''  // rough: הצורה להמחשה בלבד
  sketch half on xz { seal = rect(4.8 mm, 4 mm, center: [107.6 mm, 9 mm]) }
  seal = revolve(half, axis: y)
'''+O)
w('acc_jet_band',HEAD%("חבק נירוסטה לשרוול (להמחשה)","304 stainless","8000","#b9bfc3")+'''  // rough: הצורה להמחשה בלבד
  sketch half on xz { band = rect(1.6 mm, 12 mm, center: [126 mm, -82 mm]) }
  band = revolve(half, axis: y)
  // בורג ההידוק
  sketch screw_plan on xy(-88 mm) { screw = rect(24 mm, 12 mm, center: [0, 131 mm], corner: 2 mm) }
  screw = extrude(screw_plan, 12 mm)
'''+O)
w('acc_jet_panel',HEAD%("קטע מדופן הגבס (להמחשה)","Gypsum board","800","#e4dfd3")+'''  // rough: רק כדי להראות איך הג׳ט יושב בקיר. המידות להמחשה
  sketch plan on xy(-9.5 mm) { board = rect(360 mm, 360 mm, corner: 4 mm) - circle(d: 224 mm) }
  board = extrude(plan, 12.5 mm)
'''+O)
a=open('sup_big.asm.txt').read()
if 'jet_band' not in a:
    add=''
    for i in range(1,5):
        for n in('seal','band','panel'):
            add+=f'  use {n}_{i} = part("acc_jet_{n}.part")\n  joint j_{n}_{i} = fixed(at_{i}, {n}_{i}.o, same_way: true)\n'
    a=a.rstrip(); assert a.endswith('}'); open('sup_big.asm.txt','w').write(a[:-1]+add+'}\n')
# ---------- drains
S=0.04; R=60; P=15
def sub(a,b): return [x-y for x,y in zip(a,b)]
def add_(a,b,k=1): return [x+k*y for x,y in zip(a,b)]
def nrm(a): l=math.sqrt(sum(x*x for x in a)); return [x/l for x in a]
dot=lambda a,b:sum(x*y for x,y in zip(a,b))
cross=lambda a,b:[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
def drain(n,x0,cx,ey,floor):
    z0=44; A=[x0+28,80,z0]; B=[cx,80,z0-S*(cx-A[0])]; C=[cx,ey,B[2]-S*abs(ey-80)]; E=[cx,ey,floor+20]; pts=[A,B,C,E]
    t=HEAD%("צינור ניקוז שרשורי לבן 32, שיפוע 4%","PVC","1400","#f6f7f5")
    t+='''  // why: המשתמש ביקש שרשורי לבן בשיפוע רציף לכיוון הירידה, בלי עלייה ובלי מקום שצובר מים
  // rough: קוטר 32 לפי הנתונים. שם השיפוע הוא 2% לפחות, וכאן 4% כדי שייראה בקטע קצר. המסלול, הגלים ועובי הדופן להמחשה
'''
    t+=f'  // הדופן הפנימית, יורדת כל הדרך\n  hose = tube(along: [{", ".join(V(p) for p in pts)}], d: 28 mm, wall: 0.8 mm, bend: {R} mm)\n'
    t+=f'  // שרוול חיבור על יציאת הניקוז של היחידה\n  sketch cuff_plan on yz({f(x0-10)}) {{ cuff = circle(d: 36 mm, center: [80 mm, {f(z0)}]) - circle(d: 26.4 mm, center: [80 mm, {f(z0)}]) }}\n  cuff = extrude(cuff_plan, 40 mm)\n'
    d=[nrm(sub(pts[i+1],pts[i])) for i in range(3)]; k=0
    trim=[0]+[R*math.tan(math.acos(dot(d[i],d[i+1]))/2) for i in range(2)]+[0]
    for i in range(3):
        L=math.dist(pts[i],pts[i+1]); s=trim[i]+(6 if i==0 else 0); e=L-trim[i+1]-(4 if i==2 else 0); m=int((e-s)//P)
        o=add_(pts[i],d[i],s+((e-s)-m*P)/2); side=nrm(cross(d[i],[0,0,1] if i<2 else [1,0,0]))
        z=cross(side,d[i]); n0=0; q=0
        while n0<m:
            c=min(60,m-n0); q+=1; oo=add_(o,d[i],n0*P); n0+=c; prof=[]
            for j in range(c): prof+=[[14.2,j*P],[16,j*P+P/2]]
            prof+=[[14.2,c*P]]
            t+=f'  // גלי השרשורי, קטע {i+1}.{q}\n  frame f{i}_{q} = place(origin: {V(oo)}, z: {D(z)}, x: {D(side)})\n  sketch s{i}_{q} on f{i}_{q} {{ w = path([13.5 mm, 0], line([14.2 mm, 0]), spline([{", ".join(f"[{f(a)}, {f(b)}]" for a,b in prof[1:])}]), line([13.5 mm, {f(c*P)}])) }}\n  waves_{i+1}_{q} = revolve(s{i}_{q}, axis: y)\n'
        if i<2:
            th=math.acos(dot(d[i],d[i+1])); ax=nrm(cross(d[i],d[i+1])); st=add_(pts[i+1],d[i],-trim[i+1]); inw=cross(ax,d[i]); cen=add_(st,inw,R); q=int(R*th//P)
            for j in range(q):
                g=th*(j+.5)/q; r=[-inw[c]*math.cos(g)+d[i][c]*math.sin(g) for c in range(3)]; tn=[d[i][c]*math.cos(g)+inw[c]*math.sin(g) for c in range(3)]; k+=1
                t+=f'  frame b{k} = place(origin: {V(add_(cen,r,R))}, z: {D(cross(r,tn))}, x: {D(r)})\n  sketch c{k} on b{k} {{ g = circle(r: 2.6 mm, center: [13.4 mm, 0]) }}\n  bend_{k} = revolve(c{k}, axis: y)\n'
    w('srv_drain_'+n,t+O)
    # clips: carried from the ceiling, each lower than the one before
    t=HEAD%("חבקי תלייה לניקוז, יורדים בשיפוע (להמחשה)","Galvanized steel","7850","#aeb6ba")+'  // rough: המיקום, הצורה והמרווח להמחשה. התמיכה הצפופה שומרת על השיפוע, כדי שהצינור לא ישקע ויצבור מים\n'
    top=305 if n=='big' else 280; N=4; sg=1 if ey>80 else -1
    for j in range(N):
        y=[300,680,1050,1390][j] if n=='big' else 80+sg*(110+(abs(ey-80)-220)*j/(N-1)); z=B[2]-S*abs(y-80)
        t+=f'  sketch r{j} on xz({f(-y)}) {{ g = circle(d: 39 mm, center: [{f(cx)}, {f(z)}]) - circle(d: 34.4 mm, center: [{f(cx)}, {f(z)}]) }}\n  clip_{j+1} = extrude(r{j}, 16 mm, both: true)\n'
        t+=f'  rod_{j+1} = tube(along: [[{f(cx)}, {f(y)}, {f(z+18.2)}], [{f(cx)}, {f(y)}, {f(top)}]], d: 6 mm)\n'
    w('srv_clips_'+n,t+O)
    s=open(f'srv_trap_{n}.part.txt').read(); import re
    s=re.sub(r'center: \[[^\]]*\]',f'center: [{f(cx)}, {f(ey)}]',s); open(f'srv_trap_{n}.part.txt','w').write(s)
    s=open(f'srv_{n}.asm.txt').read()
    if 'srv_clips' not in s: open(f'srv_{n}.asm.txt','w').write(s.rstrip()[:-1]+f'  use clips = part("srv_clips_{n}.part")\n  joint j_clips = fixed(o, clips.o, same_way: true)\n}}\n')
    print(n,'fall',round(A[2]-C[2],1),'over',round(cx-A[0]+abs(ey-80)))
drain('big',735,950,1500,-1795); drain('slim',410,800,-900,-1820); drain('side',410,800,-900,-1570)
