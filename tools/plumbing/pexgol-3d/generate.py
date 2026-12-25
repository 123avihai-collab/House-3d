import math,os
P=os.path.join(os.path.dirname(os.path.abspath(__file__)),'')
ROUGH="rough: measured from the maker's photo, no drawing published"
BR=('"360 brass"','#c9a14a'); ZN=('"Galvanized steel" (density: 7850 kg/m3)','#c3c6c8'); BK=('"PPSU" (density: 1290 kg/m3)','#33363a'); ABS=('"ABS"','#b9c4cc')
G={'1/2':(20.955,1.814,1.162),'3/4':(26.441,1.814,1.162),'1':(33.249,2.309,1.479)}
f=lambda v:v if isinstance(v,str) else f'{round(v,3):g} mm'
class Part:
    def __init__(s,id,title,mat,code=None,head=''):
        s.id,s.title,s.mat,s.code,s.head=id,title,mat,code,head; s.b=[]; s.n=0; s.cuts=[]
    def raw(s,t): s.b+=['  '+l for l in t.strip('\n').split('\n')]
    def note(s,t): s.b.append('  // '+t)
    def nm(s,h): s.n+=1; return f'{h}_{s.n}'
    def pl(s,leg):
        return 'xz' if leg[0]!='f' else 'lean_plane'
    def pt(s,leg,a,r):   # a along the leg from the origin, r off the axis
        if isinstance(a,str): return f'[{a}, {f(r)}]'
        k,c=leg[0],leg[1] if len(leg)>1 else 0
        return {'x+':f'[{f(c+a)}, {f(r)}]','x-':f'[{f(c-a)}, {f(r)}]','z-':f'[{f(c+r)}, {f(-a)}]','z+':f'[{f(c+r)}, {f(a)}]','f':f'[{f(a)}, {f(r)}]'}[k]
    def ax(s,leg):
        if leg[0][0]=='z': return 'axis: y'+(f', at: {f(leg[1])}' if len(leg)>1 and leg[1] else '')
        return 'axis: x'
    def rev(s,h,leg,pts,cut=False):
        n=s.nm(h); q=', '.join(s.pt(leg,a,r) for a,r in pts)
        t=[f'  sketch {n}_half on {s.pl(leg)} {{ o = polygon([{q}]) }}',f"  {n} = {'cut' if cut else 'revolve'}({n}_half, {s.ax(leg)})"]
        (s.cuts if cut else s.b).extend(t); return n
    def cyl(s,h,leg,a0,a1,r,cut=False): return s.rev(h,leg,[(a0,0),(a0,r),(a1,r),(a1,0)],cut)
    def hex(s,h,leg,a0,a1,af,ends=(1,1)):   # hex with the turned chamfer at its ends
        n=s.nm(h); L=a1-a0; k,c=leg[0],leg[1] if len(leg)>1 else 0
        if k=='x+': pl=f'yz({f(c+a0)})'
        elif k=='x-': pl=f'yz({f(c-a1)})'
        elif k=='z-': pl=f'xy({f(-a1)})'
        elif k=='z+': pl=f'xy({f(a0)})'
        else: pl='lean_axis'
        ctr=f', center: [{f(c)}, 0 mm]' if k[0]=='z' and c else ''
        s.b.append(f'  sketch {n}_plan on {pl} {{ o = ngon(6, across: {f(af)}{ctr}) }}')
        s.b.append(f"  {n} = extrude({n}_plan, {f(L)}{', from: '+f(a0) if k=='f' else ''})")
        R=af/2*1.1547; e=R+1; q=af/2*1.0; d=(e-q)*.55
        out=[]
        if ends[0]: out.append(s.rev('bevel',leg,[(a0-.5,q),(a0-.5,e),(a0+d,e),(a0,q)],True))
        if ends[1]: out.append(s.rev('bevel',leg,[(a1+.5,q),(a1+.5,e),(a1-d,e),(a1,q)],True))
        # the bevels go right after the hex, before other shapes join it
        t=s.cuts[-2*len(out):] if out else []; 
        if out: del s.cuts[-2*len(out):]; s.b+=t
        return [n]+out
    def male(s,leg,a0,a1,g):   # thread as shallow rings, a1 is the free end
        D,p,t=G[g]; n=int((a1-a0-1.2)/p); r=D/2; L=[(a0,0),(a0,r-t)]
        a=a1-1.2-n*p
        for i in range(n): L+=[(a+i*p,r-t),(a+(i+.5)*p,r)]
        L+=[(a+n*p,r-t),(a1,r-t-.3),(a1,0)]
        if a-a0<.05: L.pop(1)
        return s.rev('thread',leg,L)
    def female(s,leg,face,depth,g):
        D,p,t=G[g]; r=D/2; n=int((depth-1.4)/p); a=face-1.4
        L=[(face+.5,0),(face+.5,r+.45),(face,r+.4),(a,r-t)]
        for i in range(n): L+=[(a-(i+.5)*p,r),(a-(i+1)*p,r-t)]
        L+=[(face-depth-.01,r-t),(face-depth-.01,0)]
        return s.rev('inner_thread',leg,L,True)
    def bore(s,leg,a0,a1,r): return s.cyl('bore',leg,a0,a1,r,True)
    def pipe_seat(s,leg,face,od,wall,depth=13):   # the gap the pipe goes into, around the insert
        ro,ri=od/2+.2,od/2-wall-.1
        return [s.rev('pipe_seat',leg,[(face+.5,ri),(face+.5,ro+1.4),(face,ro+1),(face-1,ro),(face-depth,ro),(face-depth,ri)],True),
                s.rev('insert_end',leg,[(face+.5,0),(face+.5,ri+.05),(face-1.5,ri+.05),(face-1.5,0)],True)]
    def write(s,frames=''):
        d=f'  designation "{s.code}"\n' if s.code is not None else ''
        t=f'partdown 3\npart "{s.title}" {{\n  material {s.mat[0]}\n  color "{s.mat[1]}"\n  bought\n{d}{s.head}'+'\n'.join(s.b+s.cuts)+f'\n  frame o = place(origin: [0, 0, 0], z: [0, 0, 1], x: [1, 0, 0])\n{frames}}}\n'
        open(P+s.id+'.part.txt','w').write(t)
X,XM,ZD,ZU=('x+',),('x-',),('z-',),('z+',)
# ---- straight connectors: origin on the pipe axis, at the pipe nut's face
def nut(p,leg,face,L,af): return p.hex('nut',leg,face-L,face,af)
p=Part('connector_male_16','מקשר תבריג חיצוני 16×½',BR,'Golan 30441605LFA'); p.note(ROUGH)
p.hex('nut',X,0,17,24); p.cyl('neck',X,16,21,10.2); p.hex('body',X,19.5,27.5,20); p.male(X,27,38,'1/2')
p.bore(X,-1,39,4.6); p.pipe_seat(XM,0,16,2.2); p.write()
p=Part('connector_female_16','מקשר תבריג פנימי 16×½',BR,'Golan 30241605LFA'); p.note(ROUGH)
p.hex('nut',X,0,17,24); p.cyl('neck',X,16,22,10.4); p.hex('body',X,21,33,25); p.cyl('lip',X,32,34.5,13.2)
p.bore(X,-1,22,4.6); p.pipe_seat(XM,0,16,2.2); p.female(X,34.5,11.5,'1/2'); p.write()
# ---- elbows: origin where the two axes cross, pipe down, thread toward +X
def ball(p,R): 
    n=p.nm('corner'); p.raw(f'sketch {n}_half on xz {{ o = path([{f(-R)}, 0], arc([{f(R)}, 0], through: [0, {f(R)}])) }}\n{n} = revolve({n}_half, axis: x)')
p=Part('elbow_male_20','זווית תבריג חיצוני 20×¾',BR,'Golan 36432007LFA'); p.note(ROUGH+', about 4 mm')
ball(p,11); p.cyl('leg',ZD,0,26,11); p.cyl('arm',X,0,14,11); p.cyl('collar',X,10,14,14.8); p.male(X,13.5,26,'3/4'); p.hex('nut',ZD,25,43,27)
p.bore(ZD,-6,44,6.2); p.bore(X,0,27,8.5); p.pipe_seat(ZD,43,20,2.8); p.write()
p=Part('elbow_female_16','זווית תבריג פנימי 16×½',BR,'Golan 36231605LFA'); p.note(ROUGH+', about 4 mm')
ball(p,9.4); p.cyl('leg',ZD,0,21,9.4); p.cyl('lip',X,3,20,12.8); p.hex('nut',ZD,20,37,24)
p.bore(ZD,-4,38,4.6); p.bore(X,0,8,7); p.pipe_seat(ZD,37,16,2.2); p.female(X,20,13,'1/2'); p.write()
# ---- wall elbow 105
a=math.radians(105); dx,dz=math.cos(a),-math.sin(a)
p=Part('elbow_wall_16','זווית לקיר 105° פיטגול 16×½',BK,'Golan 33031611MPA'); L=('f',)
p.note(ROUGH+', about 4 mm')
p.raw(f'frame lean_plane = place(origin: [0, 0, 0], z: [0, -1, 0], x: [{dx:.6f}, 0, {dz:.6f}])\nframe lean_axis = place(origin: [0, 0, 0], z: [{dx:.6f}, 0, {dz:.6f}], x: [0, 1, 0])')
ball(p,9.6); p.cyl('leg',L,0,14,9.6); p.rev('nut_ring',L,[(12.5,0),(12.5,15),(15.5,15),(15.5,0)]); p.hex('nut',L,15,28,25,(0,1)); p.rev('nut_nose',L,[(27,0),(27,12.4),(36,11),(36,0)])
p.cyl('socket',X,2,20,13); p.rev('flange',X,[(19,0),(19,22.5),(22.4,22.5),(23,21.9),(23,0)])
p.bore(L,-4,37,4.6); p.bore(X,0,10,7); p.pipe_seat(L,36,16,2.2); p.female(X,23,14,'1/2')
p.cuts+=['  // הברגים לקיר','  sketch screws_plan on yz(17 mm) { o = repeat(circle(d: 4.2 mm), at: [[14.6 mm, 0], [-14.6 mm, 0]]) }','  screws = cut(screws_plan, depth: -8 mm)']
p.cuts[-2:]=['  sketch screws_plan on yz(24 mm) { o = repeat(circle(d: 4.2 mm), at: [[17.2 mm, 0], [-17.2 mm, 0]]) }','  screws = cut(screws_plan, depth: 5.5 mm)']
p.write()
# ---- threaded fittings
p=Part('tee_half','מפצל T תבריג פנימי ½',BR,'Golan 42250511'); p.note(ROUGH)
p.cyl('run',X,-23,23,11.8)
for l,h in((X,24),(XM,24)): p.rev('lip',l,[(h-6,0),(h-6,11.8),(h-5.4,12.7),(h-.4,12.7),(h,12.3),(h,0)])
p.cyl('branch',ZU,0,23,11.8); p.rev('lip',ZU,[(18.5,0),(18.5,11.8),(19.1,12.7),(24.1,12.7),(24.5,12.3),(24.5,0)])
p.bore(X,-20,20,8.7); p.bore(ZU,0,20,8.7)
for l,h in((X,24),(XM,24),(ZU,24.5)): p.female(l,h,13,'1/2')
p.write()
p=Part('nipple_34','ניפל ¾',BR,'Golan 55410711'); p.note(ROUGH)
p.hex('hex',X,-3.5,3.5,27); p.male(X,2,15,'3/4'); p.male(XM,2,15,'3/4'); p.bore(X,-16,16,9.8); p.write()
p=Part('socket_34','מופה ¾',BR,'Golan 57220711'); p.note(ROUGH)
p.cyl('body',X,-13,13,15)
for l in(X,XM): p.rev('rim',l,[(9,0),(9,16),(13.4,16),(14,15.4),(14,0)])
p.bore(X,-14,14,12); p.female(X,14,14,'3/4'); p.female(XM,14,14,'3/4'); p.write()
p=Part('bushing_34_12','מעבר בושינג ¾×½',BR,'Golan 53320507'); p.note(ROUGH)
p.hex('hex',X,0,5,27); p.male(X,4.5,15,'3/4'); p.bore(X,-1,16,9); p.female(XM,0,13,'1/2'); p.write()
p=Part('nipple_1_34','ניפל מעבר 1×¾',BR,'Golan 27420710'); p.note(ROUGH)
p.hex('hex',X,10.5,17.5,32); p.male(('x-',11),0,11,'1'); p.male(X,17,28,'3/4'); p.bore(X,-1,13,12.6); p.bore(X,0,29,9.8); p.write()
p=Part('plug_outlet_16','פקק ליציאת מחלק 16',BR,'Golan 21201611'); p.note(ROUGH)
p.hex('body',X,0,26,24); p.female(XM,0,14,'1/2'); p.write()
p=Part('plug_end_34','פקק קצה ¾ חיצוני',BR,'Golan 21400711'); p.note('rough: the size of the hex and the length are a guess, only the thread is known')
p.hex('hex',X,-6,0,27); p.male(X,-.5,10,'3/4'); p.write()
# ---- manifold: origin on the body axis at the first outlet
p=Part('manifold_34_16','מחלק ¾ עם יציאות 16',BR,'Golan 2302160{outlets}LFA','  param outlets: count = 4 in 2..4 "מספר יציאות"\n  param pitch = 35 mm in 30..50 mm "מרחק בין יציאות"\n  let last = pitch * (outlets - 1)\n')
p.note(ROUGH)
p.rev('body',X,[('-28 mm',0),('-28 mm',13),('last + 22 mm',13),('last + 22 mm',0)])
p.hex('inlet',XM,14,30,32); 
p.b+=['  sketch end_plan on yz(last + 13 mm) { o = ngon(6, across: 28 mm) }','  end_hex = extrude(end_plan, 9 mm)']
D,pp,t=G['3/4']; r=D/2; L=[('last + 21 mm',0),('last + 21 mm',r-t)]; n=6; a=35-1.2-n*pp
for i in range(n): L+=[(f'last + {a+i*pp:.3f} mm',r-t),(f'last + {a+(i+.5)*pp:.3f} mm',r)]
L+=[(f'last + {35-1.2:.3f} mm',r-t),('last + 35 mm',r-t-.3),('last + 35 mm',0)]
p.rev('thread',X,L)
o=[p.cyl('stub',ZD,0,24,8.6),p.rev('outlet_rings',ZD,[(17,0),(17,8.6)]+sum([[(17.3+i*1.6,9.4),(18.1+i*1.6,10.5)] for i in range(4)],[])+[(24,9.4),(24,0)])]+p.hex('nut',ZD,23.7,40,24)
p.b.append(f"  outlets_row = repeat({' + '.join(o)}, count: outlets, by: [pitch, 0, 0])")
p.rev('bore',X,[('-29 mm',0),('-29 mm',9.5),('last + 36 mm',9.5),('last + 36 mm',0)],True); p.female(XM,30,14,'3/4')
c=[p.bore(ZD,0,41,4.6)]+p.pipe_seat(ZD,40,16,2.2)
p.cuts.append(f"  seats_row = repeat({' + '.join(c)}, count: outlets, by: [pitch, 0, 0])")
p.write('  frame inlet_end = place(origin: [-30 mm, 0, 0], z: [1, 0, 0], x: [0, 0, 1])\n  frame thread_end = place(origin: [last + 22 mm, 0, 0], z: [1, 0, 0], x: [0, 0, 1])\n')
# ---- Hela coupling
p=Part('hela_coupling_32','מחבר כפול הלה 32 דרג 24',BR,'Golan 910003244'); p.note(ROUGH)
p.cyl('insert_body',X,-27,27,17)
for l in(X,XM): p.rev('clamp',l,[(2.5,0),(2.5,18.5),(25.8,18.5),(27,17.6),(27,0)])
for i,x in((0,14),(1,-14)):
    p.raw(f'sketch lug_{i}_plan on yz({x-7} mm) {{ o = rect(20 mm, 19 mm, center: [0, 21.5 mm], corner: 3 mm) }}\nlug_{i} = extrude(lug_{i}_plan, 14 mm)')
p.bore(X,-28,28,10.6)
for l in(X,XM):
    p.rev('pipe_seat',l,[(28,11.5),(28,16.2),(4,16.2),(4,11.5)],True); p.rev('insert_end',l,[(28,0),(28,11.6),(25,11.6),(25,0)],True)
for i,x in((0,14),(1,-14)):
    s0=2.4 if x>0 else -29; p.cuts+=[f'  sketch slit_{i}_plan on yz({s0} mm) {{ o = rect(2.6 mm, 20 mm, center: [0, 25 mm]) }}',f'  slit_{i} = extrude(slit_{i}_plan, 1 mm)']
    p.cuts[-2:]=[f'  sketch slit_{i}_plan on yz({s0+26.6} mm) {{ o = rect(2.6 mm, 20 mm, center: [0, 25.5 mm]) }}',f'  slit_{i} = cut(slit_{i}_plan, depth: 26.6 mm)',
      f'  sketch bolt_{i}_plan on xz(-15 mm) {{ o = circle(d: 8.4 mm, center: [{x} mm, 24.5 mm]) }}',f'  bolt_{i} = extrude(bolt_{i}_plan, 1 mm)']
    p.cuts[-2:]=[f'  sketch bolt_{i}_plan on xz(15 mm) {{ o = circle(d: 8.4 mm, center: [{x} mm, 24.5 mm]) }}',f'  bolt_{i} = cut(bolt_{i}_plan, depth: 30 mm)']
p.write('  frame bolt_seats = place(origin: [14 mm, 0, 24.5 mm], z: [0, 1, 0], x: [1, 0, 0])\n  frame bolt_seat_b = place(origin: [-14 mm, 0, 24.5 mm], z: [0, 1, 0], x: [1, 0, 0])\n')
p=Part('hela_bolt','בורג ואום M8 למחבר הלה',ZN,''); p.note('rough: standard M8 hex bolt, size read from the photo')
p.hex('head',ZD,10,15.3,13); p.cyl('shank',ZU,-11,20,4); p.hex('nut',ZU,10,16.5,13); p.write()
# ---- ball valve, not Golan
p=Part('ball_valve_34','ברז כדורי ¾ (שווה ערך, לא גולן)',('"360 brass"','#cfd2d3'),'Giacomini R910 ¾ or equal')
p.note('rough: equivalent product. Length 62, hex 32 and bore 21 are from its size table, whose letters were not checked on a drawing')
p.hex('end_a',XM,19,31,32); p.hex('end_b',X,19,31,32)
n=p.nm('belly'); p.raw(f'sketch {n}_half on xz {{ o = path([-20 mm, 0], line([-20 mm, 15 mm]), arc([20 mm, 15 mm], through: [0, 20 mm]), line([20 mm, 0])) }}\n{n} = revolve({n}_half, axis: x)')
p.cyl('stem_boss',ZU,10,30,9); p.hex('gland',ZU,27,33,17); p.cyl('stem',ZU,30,45,4.9)
p.bore(X,-32,32,10.5); p.female(X,31,14,'3/4'); p.female(XM,31,14,'3/4')
p.write('  frame stem = place(origin: [0, 0, 36 mm], z: [0, 0, 1], x: [1, 0, 0])\n  frame port = place(origin: [-31 mm, 0, 0], z: [1, 0, 0], x: [0, 0, 1])\n')
p=Part('valve_lever','ידית לברז כדורי ¾',('"1018 steel"','#c8202a'),''); p.note('rough: length 95 from the size table of the equivalent valve, the bends are a guess')
p.raw('''sketch side_view on xz { o = stroke([[-11 mm, 1.5 mm], [15 mm, 1.5 mm], [27 mm, 10 mm], [95 mm, 10 mm]], width: 3 mm) }
plate = extrude(side_view, 20 mm, both: true)
sketch plan on xy { o = rect(28 mm, 20 mm, center: [2 mm, 0], corner: 6 mm) + slot(from: [10 mm, 0], to: [86 mm, 0], width: 18 mm) }
trimmed = cut(plan, outside: true)
sketch stem_hole on xy(20 mm) { o = circle(d: 10.2 mm) }
stem_pass = cut(stem_hole, depth: 30 mm)''')
p.write()
p=Part('valve_nut','אום ידית',ZN,''); p.note('rough: thin M10 nut, size read from the photo'); p.hex('nut',ZU,0,5,17); p.bore(ZU,-1,6,5); p.write()
# ---- bracket: origin on the manifold axis, wall at y = reach
p=Part('manifold_bracket','מחזיק מחלק ¾ (שלה)',('"Galvanized steel" (density: 7850 kg/m3)','#c9b98a'),'Golan {code} ¾','  param reach = 45 mm in 35..120 mm "מרחק ציר המחלק מהקיר"\n')
p.code='Golan 23222222 / 23111111'
p.note('rough: width, thickness and reach are a guess after the photo. The low one is 23222222, the high one 23111111')
p.raw('''let back = reach - 1 mm
sketch strap_side on yz { o = stroke([back, 34 mm], line([back, 14.2 mm]), line([0, 14.2 mm]), arc([0, -14.2 mm], through: [-14.2 mm, 0]), line([back, -14.2 mm]), line([back, -34 mm]), width: 2 mm) }
strap = extrude(strap_side, 15 mm, both: true)
sketch screw_plan on xz(6 mm - reach) { o = repeat(circle(d: 5.5 mm), at: [[0, 25 mm], [0, -25 mm]]) }
screw_holes = cut(screw_plan, depth: 12 mm)''')
p.write()
# ---- cabinets: origin at the floor, middle of the back. Front is -Y
for id,w,code,t in(('cabinet_small',550,'94202026','ארון מחלקים קטן, עד 9 נקודות'),('cabinet_large',863,'94202028','ארון מחלקים גדול, עד 16 נקודות')):
    p=Part(id,t,ABS,'Golan '+code)
    p.note('Width, height 650, depth 160 and the 250 base are from the drawing of the maker'); p.note('rough: wall, rim, ears and the foot opening are drawn after the photo')
    h=w/2
    p.raw(f'''sketch outer on xy {{ o = rect({w} mm, 160 mm, center: [0, -80 mm], corner: 4 mm) }}
box = extrude(outer, 650 mm)
sketch room on xz(160 mm) {{ o = rect({w-36} mm, 364 mm, center: [0, 450 mm], corner: 8 mm) }}
front_opening = cut(room, depth: 12 mm)
sketch room_deep on xz(150 mm) {{ o = rect({w-8} mm, 386 mm, center: [0, 449 mm], corner: 4 mm) }}
inside = cut(room_deep, depth: 146 mm)
sketch foot on xz(161 mm) {{ o = rect({w-110} mm, 246 mm, center: [0, 122 mm]) }}
foot_opening = cut(foot, depth: 157 mm)
sketch foot_sides on xz(150 mm) {{ o = rect({w-8} mm, 246 mm, center: [0, 122 mm]) }}
foot_room = cut(foot_sides, depth: 146 mm)
sketch pipe_gap on xy(260 mm) {{ o = rect({w-110} mm, 70 mm, center: [0, -95 mm], corner: 6 mm) }}
pipe_pass = cut(pipe_gap, depth: 20 mm)
sketch ears on xz(150 mm) {{ o = repeat(rect(30 mm, 26 mm, corner: 6 mm), at: [[{h} mm, 300 mm], [{-h} mm, 300 mm], [{h} mm, 610 mm], [{-h} mm, 610 mm]]) - rect({w-4} mm, 700 mm, center: [0, 400 mm]) }}
ear = extrude(ears, 6 mm)
sketch ear_holes on xz(170 mm) {{ o = repeat(circle(d: 6 mm), at: [[{h+8} mm, 300 mm], [{-h-8} mm, 300 mm], [{h+8} mm, 610 mm], [{-h-8} mm, 610 mm]]) }}
ear_hole = cut(ear_holes, depth: 25 mm)
sketch lid_screws on xz(161 mm) {{ o = repeat(circle(d: 4 mm), at: [[{h-10} mm, 276 mm], [{-h+10} mm, 276 mm], [{h-10} mm, 638 mm], [{-h+10} mm, 638 mm]]) }}
lid_screw = cut(lid_screws, depth: 9 mm)''')
    p.write()
    n=9 if w==550 else 16; W=w-110; st=(W-30)/n
    p=Part(id.replace('cabinet','comb'),f'קושרת לצינורות, {n} מעברים',('"ABS"','#a9b5be'),''); p.note('rough: drawn after the picture of the maker. One gap of 26 for each 25 mm sleeve')
    p.raw(f'''sketch bar on xz {{
  plate = rect({W} mm, 46 mm, center: [0, 0], corner: 3 mm)
  gaps = repeat(slot(from: [0, 0], to: [0, 40 mm], width: 26 mm), at: row(from: [{-(n-1)*st/2:.2f} mm, 4 mm], to: [{(n-1)*st/2:.2f} mm, 4 mm], count: {n}))
  o = plate - gaps
}}
comb = extrude(bar, 24 mm)'''); p.write()
p=Part('display_board','לוח תצוגה',('"Birch plywood" (density: 680 kg/m3)','#e6d9c0'),''); p.note('Only a stand for the picture, not a product')
p.raw('sketch plan on xy { o = rect(860 mm, 330 mm, corner: 8 mm) }\nboard = extrude(plan, 18 mm, down: true)'); p.write()
# ---- assembly
A=['partdown 3','assembly "ספריית אביזרי מים: פקסגול, מחלק וברזים" {']; J=[]
def put(n,file,x,y,z,args='',turn=None):
    A.append(f'  use {n} = part("{file}.part"{args})')
    A.append(f"  frame at_{n} = place(origin: [{x:g} mm, {y:g} mm, {z:g} mm], z: [0, 0, 1], x: {turn or '[1, 0, 0]'})")
    A.append(f'  joint j_{n} = fixed(at_{n}, {n}.o, same_way: true)')
A.append('  // לוח עם האביזרים הבודדים'); BY=-470; T=18
put('display_board','display_board',0,BY,T)
x=-385
y=BY-115
for n,L,r in(('connector_male_16',38,14),('connector_female_16',34.5,14.6),('nipple_34',30,15.7),('socket_34',28,16.1),('bushing_34_12',15,15.7),('nipple_1_34',28,18.6),('plug_outlet_16',26,14),('plug_end_34',16,15.7)):
    cx={'nipple_34':L/2,'socket_34':L/2,'plug_end_34':6}.get(n,0); put(n,n,x+cx,y,T+r); x+=L+72
y=BY-15; 
put('elbow_male_20','elbow_male_20',-370,y,T+43.1); put('elbow_female_16','elbow_female_16',-275,y,T+37.1); put('elbow_wall_16','elbow_wall_16',-180,y,T+38.2)
put('tee_half','tee_half',-80,y,T+12.8); put('hela_coupling_32','hela_coupling_32',40,y,T+18.7); put('ball_valve_34','ball_valve_34',190,y,T+20.1)
def valve(v,lim='0..90 deg'):
    A.extend([f'  use {v}_lever = part("valve_lever.part")',f'  use {v}_nut = part("valve_nut.part")',f'  joint {v}_turn = revolute({v}.stem, {v}_lever.o, same_way: true, limit: {lim})',
      f'  frame {v}_up = place(origin: [0, 0, 3.1 mm], z: [0, 0, 1], x: [1, 0, 0])',f'  joint j_{v}_nut = fixed({v}.stem, {v}_nut.o, same_way: true, offset_a: place(origin: [0, 0, 3.1 mm], z: [0, 0, 1], x: [1, 0, 0]))'])
    A.remove(f'  frame {v}_up = place(origin: [0, 0, 3.1 mm], z: [0, 0, 1], x: [1, 0, 0])')
valve('ball_valve_34')
A+=['  use hela_bolts = part("hela_bolt.part", copies: 2)','  joint j_hela_a = fixed(hela_coupling_32.bolt_seats, hela_bolts[0].o, same_way: true)','  joint j_hela_b = fixed(hela_coupling_32.bolt_seat_b, hela_bolts[1].o, same_way: true)']
y=BY+100
for n,x in((2,-350),(3,-180),(4,30)): put(f'manifold_{n}','manifold_34_16',x,y,T+40.1,f', outlets: {n}')
put('bracket_sample','manifold_bracket',300,y-20,T+34.1)
A.append('  // ארון קטן עם מחלקים מורכבים')
CX=-450
put('cabinet_small','cabinet_small',CX,0,0); put('comb_small','comb_small',CX,-134,216)
put('cabinet_large','cabinet_large',CX+275+70+431.5,0,0); put('comb_large','comb_large',CX+275+70+431.5,-134,216)
def chain(k,ns,xl,y,z,reach):   # xl = left end of the first manifold
    x=xl+30; prev=None
    for i,n in enumerate(ns):
        m=f'{k}_manifold_{"ab"[i]}'; put(m,'manifold_34_16',x,y,z,f', outlets: {n}')
        if prev: A.append(f'  fit {m}_fit = threaded({prev}, {m})')
        put(f'{k}_bracket_{"ab"[i]}','manifold_bracket',x+17.5,y,z,f', reach: {reach} mm'); prev=m
        x+=35*(n-1)+35+30-13
    put(f'{k}_plug','plug_end_34',xl,y,z); A.append(f'  fit {k}_plug_fit = threaded({k}_manifold_a, {k}_plug)')
    v=f'{k}_valve'; put(v,'ball_valve_34',x-30+31,y,z); A.append(f'  fit {v}_fit = threaded({prev}, {v})'); valve(v,'-90..0 deg' if k=='hot' else '0..90 deg'); print(k,'from',xl-CX-6,'to',x+32-CX,'lever to',x+1+95-CX)
chain('cold',(4,3),CX-190,-104,500,100); chain('hot',(3,),CX-120,-49,370,45)
A.append('}'); open(P+'main.asm.txt','w').write('\n'.join(A)+'\n')
