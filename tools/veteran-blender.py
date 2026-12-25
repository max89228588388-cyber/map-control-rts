"""Comparison pikeman. Run in Blender with -- output/veteran/veteran-next.json output/veteran --detail=.75 [--bake]."""
import importlib.util
from pathlib import Path
from math import sin, cos, pi, tau
import bpy
from mathutils import Matrix, Vector

# Reuse the existing rig, materials, island packing and binary exporter.
spec = importlib.util.spec_from_file_location("pikener", Path(__file__).with_name("pikener-blender.py"))
rig = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rig)
Part, J, tube, grid = rig.Part, rig.J, rig.tube, rig.grid
rig.PALETTE.update(coat=(0x303955, 1), facing=(0xc79240, 2), buff=(0x986839, 0),
                   linen=(0xe3cdae, 0), leather=(0x513225, 0), hair=(0x34231c, 0),
                   steel=(0xa39e98, 0), wood=(0x59382a, 0), brass=(0xd2a35d, 0),
                   skin=(0xc68c6b, 0), gaiter=(0x614131, 0))


def loft(rows, n=24, cap=(False, False), **kw):
    """Fan caps on the first and last rings. Keep their UVs outside the entire shell."""
    v, f, uv = rig.loft(rows, n, **kw)
    count = rig.cuts(n)
    for end, enabled in enumerate(cap):
        if enabled:
            base = (len(rows)-1)*(count+1) if end else 0
            mid = len(v)
            v.append(sum(v[base:base+count], Vector()) / count)
            width = uv[count][0]
            limit = (max if end else min)(z for _, z in uv)
            uv.append((width/2, limit + (1 if end else -1)*width/(4*pi)))
            for i in range(base, base+count):
                f.append((mid, i, i+1) if end else (mid, i+1, i))
    return v, f, uv


def oval(at, radii, n=8, rings=5):
    # Sphere latitude runs north to south, opposite to a loft.
    v, f, uv = rig.sphere(at, radii, n, rings)
    return v, [face[::-1] for face in f], uv


def cord(owner, points, r, material='brass', n=6):
    owner.add(tube([(p, r, r) for p in points], n, close=(False, False)), material)


def stud(owner, at, r=.005, material='brass'):
    owner.add(oval(at, (r, r, r), 7, 4), material)


def head():
    p = Part('head', 'Head', transform=Matrix.Translation(J['Head']))
    skull = [(-.033,.035,.067,.036), (.005,.059,.082,.063), (.035,.072,.088,.083),
             (.056,.076,.089,.092), (.076,.077,.086,.095), (.093,.078,.086,.099),
             (.125,.075,.081,.096), (.172,.065,.066,.084)]
    p.add(loft([(z,x,f,b,2.6,2) for z,x,f,b in skull], 36, warp=rig.face_warp), 'skin')
    p.add(loft([(.036,.012,.012,.012,2,2,0,-.095),(.044,.016,.015,.017,2,2,0,-.099),
                (.055,.012,.015,.014,2,2,0,-.101),(.078,.009,.012,.014,2,2,0,-.088),
                (.098,.011,.010,.011,2,2,0,-.082)],12,(True,False)), 'skin')
    # Beard wraps under the jaw, with a scalloped lip line below a split moustache.
    def beard(v,a):
        v.z += (.049*abs(sin(a))**2 + .007*cos(5*a)) * (.38+9*(v.z+.05))
        v.y -= .002*sin(13*a+v.z*37)
        return v
    p.add(loft([(-.059,.023,.071,.013),(-.051,.043,.090,.023),(-.032,.061,.099,.034),
                (-.011,.069,.101,.044),(.004,.075,.096,.050),(.009,.077,.090,.051)],
               30, arc=(-1.83,1.83), warp=beard), 'hair')
    p.add(oval((0,-.042,-.031),(.057,.048,.025),16,6), 'hair')
    p.add(loft([(-.025,.083,.085,.105),(.015,.089,.087,.112),(.085,.085,.085,.111),
                (.142,.080,.085,.098)],26,arc=(1.12,tau-1.12),warp=rig.wrinkle), 'hair')
    for s in (-1,1):
        p.add(tube([((s*x,y,z),r,r*.79) for x,y,z,r in
                    [(0,-.099,.029,.008),(.018,-.101,.028,.012),(.037,-.096,.020,.010),
                     (.050,-.085,.004,.005)]],9), 'hair')
        cord(p, [(s*.009,-.090,.089),(s*.037,-.086,.096),(s*.061,-.069,.092)], .0038,'hair')
        for k in range(3):
            a = 1.46+.58*k
            p.add(tube([((s*x*sin(a),-x*cos(a)*1.25,z),r,r) for z,x,r in
                        [(.071,.076,.020),(.013,.079,.021),(-.022,.098,.015),(-.037+.004*k,.095,.002)]],8), 'hair')
    # Swept brim, rolled edge, pointed comb and hinged cheek guards.
    def sweep(v,a):
        v.z += (.027*cos(a)-.024*sin(a)**2)*max(0,(.215-v.z)/.114)
        return v
    dome = [(.094,.129,.141,.152),(.102,.111,.126,.134),(.114,.098,.115,.122),
            (.143,.094,.110,.116),(.174,.082,.096,.104),(.207,.060,.069,.080),
            (.232,.028,.031,.042),(.244,.010,.012,.017),(.255,.003,.004,.005)]
    p.add(loft(dome, 40, (False,True), warp=sweep), 'steel', .004, 'leather')
    brim = [sweep(Vector((.129*sin(a),-(.141 if cos(a)>0 else .152)*cos(a),.094)),a)
            for a in (tau*k/32 for k in range(33))]
    cord(p, brim, .003,'steel')
    cord(p, [sweep(Vector((0,-f,z)),0) for z,_,f,b in dome[1:]]+
         [sweep(Vector((0,b,z)),pi) for z,_,f,b in dome[-2:0:-1]], .005,'steel',8)
    for k in range(12):
        a = k*tau/12
        stud(p,sweep(Vector((.099*sin(a),-(.116 if cos(a)>0 else .123)*cos(a),.115)),a),.0038)
    for s in (-1,1):
        cheek = [[Vector((s*(x+.012*sin(t*pi)),y+w*t,z+.009*(2*t-1)**2)) for t in (0,.25,.5,.75,1)]
                 for z,x,y,w in [(-.020,.071,-.049,.030),(.000,.073,-.071,.079),
                                 (.056,.076,-.079,.103),(.105,.079,-.070,.102)]]
        p.add(grid(cheek,flip=s<0),'steel',.005,'leather')
        cord(p,[r[0] for r in cheek],.0026,'steel')
        for row in cheek[1:3]:
            stud(p,row[1],.004)


def body():
    # The cuirass is a single rigid shell. A tucked-in leather doublet below it
    # bridges the spine twist while four independent panels follow the stride.
    waist = Part('doublet','spine_01')
    waist.add(loft([(1.004,.155,.122,.118),(1.070,.148,.125,.105),(1.195,.144,.127,.105)],24),'buff')
    p = Part('plate_breast','spine_02')
    profile = [(1.064,.181,.174,.141),(1.078,.176,.164,.139),(1.109,.164,.153,.130),
               (1.190,.171,.155,.134),(1.270,.194,.174,.133),(1.330,.193,.169,.137),
               (1.378,.177,.151,.129),(1.438,.158,.136,.113),(1.481,.151,.116,.095)]
    def plate(v,a):
        front = max(cos(a),0)
        v.y -= .014*front**30
        v.z -= (.039*front**9*max(0,(1.15-v.z)/.086) +
                .061*front**5*max(0,(v.z-1.378)/.103))
        return v
    def edge(row,a):
        z,x,f,b = row
        return plate(Vector((x*sin(a),-(f if cos(a)>0 else b)*cos(a),z)),a)
    p.add(loft(profile,40,warp=plate),'steel',.005,'leather')
    for row in [profile[0],profile[-1]]:
        cord(p,[edge(row,k*tau/32) for k in range(33)],.0045,'steel',8)
        for k in (-5,-3,3,5):
            q = edge(row,k*tau/32)
            stud(p, q+Vector((0,-.002,.012 if row==profile[0] else -.009)),.004)
    cord(p,[edge(row,0) for row in profile],.0025,'steel')
    for s in (-1,1):
        cord(p,[edge(row,s*1.29) for row in profile[4:]],.004,'steel')
        for z,r in [(1.135,.169),(1.223,.183)]:
            p.add(loft([(h,r+.005,.158,.142) for h in (z-.012,z+.012)],8,
                       arc=(pi/2-.43,pi/2+.43) if s==1 else (-pi/2-.43,-pi/2+.43)), 'leather',.004)
            stud(p,(s*r,-.049,z))
        # Straps follow the chest and return down the back. Buckles stand proud.
        path = [(.099,-.146,1.354),(.108,-.139,1.380),(.120,-.114,1.429),
                (.127,-.083,1.478),(.133,-.023,1.502),(.133,.043,1.493),
                (.125,.084,1.459),(.110,.127,1.365)]
        band = [[Vector((s*(x+t),y+t*(.52 if y<0 else -.52),z)) for t in (-.019,.019)] for x,y,z in path]
        p.add(grid(band,flip=s<0),'leather',.007)
        for k in (0,2,6):
            a,b = band[k]
            cord(p, [a,b], .0035)
        a,b = band[2]
        c,d = band[3]
        cord(p,[a,b,b.lerp(d,.57),a.lerp(c,.57),a],.0033)
        stud(p,(s*.109,-.141,1.381))
    yoke = Part('yoke','spine_03')
    yoke.add(loft([(1.276,.158,.105,.100),(1.382,.174,.104,.096),(1.44,.194,.089,.088),
                   (1.479,.169,.061,.063),(1.509,.084,.079,.080)],28,(False,True)), 'buff')
    neck = Part('neck','neck_01')
    neck.add(loft([(1.445,.064,.061,.063),(1.552,.058,.058,.063),(1.596,.062,.061,.066)],18),'skin')
    neck.add(loft([(1.484,.099,.099,.101),(1.520,.073,.075,.078),(1.539,.069,.070,.074)],24,
                  arc=(.18,tau-.18)), 'linen',.004)
    for s in (-1,1):
        rows = [[Vector((s*x,y,z)) for x,y,z in row] for row in
                [[(.013,-.105,1.481),(.074,-.123,1.453),(.112,-.083,1.476)],
                 [(.003,-.078,1.519),(.054,-.072,1.535),(.073,-.018,1.524)]]]
        neck.add(grid(rows,flip=s<0),'linen',.004)
    stud(yoke,(0,-.096,1.461),.008)


def skirts():
    levels = [(.845,.236,.185,.182),(.857,.232,.182,.179),(.924,.206,.162,.166),
              (1.007,.171,.129,.131),(1.071,.147,.099,.103),(1.108,.139,.096,.099)]
    def pt(row,a):
        z,x,f,b = row
        return Vector((x*sin(a),-(f if cos(a)>0 else b)*cos(a),z-.015*cos(3*a)))
    for s in (-1,1):
        for front in (True,False):
            p = Part('skirt_'+('f' if front else 'b')+('l' if s>0 else 'r'),'pelvis',pivot=(0,0,1.075))
            rows = []
            for row in levels:
                start = .015+.085*max(0,(1.03-row[0])/.185) if front else pi/2
                end = pi/2+.018 if front else pi-.018
                rows.append([pt(row,s*(start+(end-start)*i/9)) for i in range(10)])
            p.add(grid(rows,flip=s<0),'buff',.005,'leather')
            cord(p,rows[0],.004,'facing')
            if front:
                cord(p,[r[0] for r in rows],.004,'facing')
                if s==1:
                    for z in (.867,.914,.961,1.008):
                        f = rig.lerp_table(levels,z)[1]
                        p.add(oval((.036,-f-.002,z-.014),(.009,.006,.009)), 'brass')
    seat = Part('hips','pelvis')
    seat.add(loft([(.784,.115,.084,.109),(.88,.171,.133,.144),(.95,.171,.132,.137),
                   (1.06,.137,.094,.096)],24,(True,True)), 'coat')


def ruffle(v,a):
    k = 1+.082*cos(8*a)
    return Vector((v.x*k,v.y*k,v.z+.003*sin(8*a)))


def arms():
    for side,s in [('l',1),('r',-1)]:
        def limb(bone):
            name = bone+'_'+side
            return Part(name,name,transform=rig.limb_frame(J[name],(s,0,0)))
        upper,lower,hand = limb('upperarm'),limb('lowerarm'),limb('hand')
        upper.add(oval((0,0,0),(.084,.090,.090),16,8),'coat')
        lower.add(oval((0,0,0),(.066,.066,.067),14,7),'coat')
        for part,profile in [
            (upper,[(-.026,.078),(.018,.088),(.056,.084),(.102,.076),(.157,.070),
                    (.202,.075),(.224,.067),(.246,.073),(.281,.062)]),
            (lower,[(-.023,.058),(.018,.071),(.060,.065),(.082,.060),(.094,.065),
                    (.135,.058),(.174,.056),(.189,.060),(.212,.048),(.235,.048)])]:
            def fold(v,a):
                k = 1+.035*cos(6*a+v.z*11)+.017*sin(9*a-30*v.z)
                return Vector((v.x*k,v.y*k,v.z+.004*cos(3*a+v.z*33)))
            part.add(loft([(z,r,r,r) for z,r in profile],18,warp=fold),'coat')
            for angle in [pi/2,pi/2+s*1.22]:
                ribbon = [[fold(Vector(((r+.002)*sin(a),-(r+.002)*cos(a),z)),a)
                           for a in (angle-.091,angle,angle+.091)] for z,r in profile]
                part.add(grid(ribbon),'facing')
        upper.add(loft([(-.046,.070,.074,.074),(-.002,.092,.093,.093),(.044,.095,.095,.095),
                        (.065,.093,.093,.093)],16,arc=(-.43,pi+.43)),'coat',.006,'buff')
        upper.add(loft([(.053,.096,.096,.096),(.065,.095,.095,.095)],16,arc=(-.43,pi+.43)),'facing')
        lower.add(loft([(.216,.053,.053,.053),(.235,.052,.052,.052)],16),'facing',.004)
        lower.add(loft([(.233,.045,.045,.045),(.249,.047,.047,.047),(.273,.044,.044,.044),
                        (.284,.048,.048,.048)],20,warp=ruffle),'linen',.004)
        # Fingers curl around local Y at z=.122, matching PIKE_FIST and HAND_FRAME.
        hand.add(oval((0,0,.009),(.034,.034,.042),12,6),'skin')
        hand.add(loft([(-.006,.031,.036,.036),(.030,.031,.040,.040),(.067,.025,.046,.046,2,2,.008,0),
                       (.105,.019,.045,.045,2,2,.023,0),(.120,.012,.041,.041,2,2,.028,0)],14,(False,True)),'skin')
        for i in range(4):
            y = (.032-i*.021)*s
            hand.add(tube([((x,y,z),r,r) for x,z,r in
                           [(.028,.099,.013),(.031,.126,.013),(.018,.147,.013),
                            (-.007,.152,.012),(-.027,.139,.011),(-.028,.114,.009)]],10),'skin')
        hand.add(tube([((x,y*s,z),r,r) for x,y,z,r in
                       [(-.009,.021,.047,.022),(-.030,.035,.080,.019),(-.039,.026,.112,.015),
                        (-.040,.006,.130,.011)]],9),'skin')
        rig.fit_grip(hand, s, rig.tube, rig.loft, 'veteran')


def shoe(side):
    ankle = J['foot_'+side]
    frame = rig.frame((ankle.x,ankle.y,0),(-1,0,0),(0,0,-1),(0,-1,0))
    for bone,profile in [('foot',[(-.064,.038,.056),(-.040,.047,.104),(0,.051,.129),
                                 (.040,.053,.111),(.062,.055,.093)]),
                         ('ball',[(.048,.054,.098),(.085,.057,.077),(.140,.059,.065),
                                  (.188,.050,.054),(.219,.028,.037),(.221,.015,.027)])]:
        name = bone+'_'+side
        p = Part(name,name,transform=frame)
        for sole in (False,True):
            rows = []
            for z,x,h in profile:
                bottom,top = (max(0,z-.19)*.13,.018) if sole else (.009,h)
                r = (top-bottom)/2
                rows.append((z,x+.002*sole,r,r,2.7,3.3,0,-bottom-r))
            p.add(loft(rows,16,(True,True)),'sole' if sole else 'gaiter')
        if bone=='foot':
            p.add(loft([(.018,.054,.064,.064,2.7,3,0,-.061),
                        (.055,.057,.055,.055,2.7,3,0,-.052)],16,arc=(-1.58,1.58)),'leather',.003)
            cord(p,[(x,-.138+.51*z,z) for x,z in [(-.023,.017),(.023,.017),(.023,.056),
                                                    (-.023,.056),(-.023,.017)]],.004)
            cord(p,[(0,-.129,.018),(0,-.114,.053)],.0025)


def legs():
    for side,s in [('l',1),('r',-1)]:
        x = .089*s
        thigh = Part('thigh_'+side,'thigh_'+side)
        def pleat(v,a):
            k = 1+.052*cos(7*a+v.z*6)+.025*sin(4*a-v.z*18)
            return Vector((x+(v.x-x)*k,v.y*k,v.z+.010*sin(4*a+v.z*14)))
        rows = [(.481,.065,.069),(.499,.087,.095),(.535,.089,.102),(.555,.105,.119),
                (.585,.111,.123),(.617,.100,.115),(.665,.108,.123),(.740,.116,.137),
                (.820,.112,.124),(.900,.102,.112),(.961,.088,.087)]
        thigh.add(loft([(z,w,r,r,2,2,x,0) for z,w,r in rows],21,(True,True),warp=pleat),'coat')
        p = Part('calf_'+side,'calf_'+side)
        rows = [(.069,.035,.036),(.119,.040,.035),(.139,.045,.034),(.151,.040,.032),
                (.162,.043,.032),(.182,.040,.030),(.257,.048,.027),(.335,.065,.025),
                (.375,.066,.018),(.431,.059,.012),(.457,.061,.008),(.485,.065,.005)]
        p.add(loft([(z,w,w,w,2,2,x,y) for z,w,y in rows],18,warp=rig.wrinkle),'linen')
        p.add(loft([(z,w,w,w,2,2,x,0) for z,w in
                    [(.448,.066),(.477,.071),(.492,.086),(.531,.093),(.572,.081)]],17,(True,True),warp=pleat),'coat')
        p.add(loft([(.456,.077,.077,.077,2,2,x,0),(.475,.080,.080,.080,2,2,x,0)],18),'facing')
        knot = s*.159
        for dx,dz in [(.047,-.025),(.020,-.067)]:
            cord(p,[(knot,0,.475),(knot+dx*s,-.008,.475+dz),
                    (knot+.015*s,-.018,.456),(knot+.033*s,-.026,.409)],.0055,'facing')
        shoe(side)


def pike():
    p = Part('pike','hand_r',pivot=(0,0,0))
    # Pack the shaft in sections; a single 3 m UV strip spans several atlas boxes.
    for i in range(6):
        p.add(tube([((0,0,-.944+.50*k),.0205-.0008*k,.0205-.0008*k) for k in (i,i+1)],
                   12,close=(False,False)),'wood')
    for start,end,r in [(-.995,-.907,.023),(2.028,2.215,.022)]:
        p.add(loft([(z,w,w,w) for z,w in [(start,r),(start+.008,r+.002),(start+.013,r),
                                          (end-.012,r),(end-.007,r+.002),(end,r)]],14,(True,True)),'steel')
        for s in (-1,1):
            stud(p,(0,s*r,(start+end)/2),.004)
    # A leaf blade with a pronounced diamond section and a central ridge.
    p.add(loft([(2.209,.019,.013,.013),(2.273,.046,.014,.014),(2.319,.043,.012,.012),
                (2.476,.010,.004,.004),(2.520,.001,.001,.001)],6,(False,True)),'steel')
    for z in (2.054,2.171,2.195):
        p.add(loft([(z,.024,.024,.024),(z+.007,.024,.024,.024)],14),'brass')


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    head()
    body()
    skirts()
    arms()
    legs()
    pike()
    pieces = {p.name:rig.realize(p) for p in rig.parts}
    shown = dict(pieces)
    offset = Vector((-.53,-.25,.995))
    shown['pike'] = [dict(i,verts=[v+offset for v in i['verts']]) for i in pieces['pike']]
    mesh,_ = rig.combine(shown)
    mesh.polygons.foreach_set('use_smooth',[True]*len(mesh.polygons))
    rig.mark_sharp(mesh,48)
    # Upper lids shade the sclera in close shots.
    skin = rig._graph[rig.M['skin']]
    g = skin['graph']
    x,y,z = g.axes(g.new('ShaderNodeTexCoord').outputs['Object'])
    lid = g.oval(g.math('ABSOLUTE',x),z,.033,1.650,.017,.003)
    mask = g.math('MULTIPLY',g.ramp(lid,.46,1.37,1,0),g.ramp(y,-.064,-.085))
    # Replace the painted brows above the sculpted ones.
    forehead = g.math('MULTIPLY',g.ramp(z,1.660,1.665),g.ramp(y,-.053,-.071))
    skin['colour'] = g.mix(forehead,skin['colour'],skin['base'].outputs[0])
    skin['colour'] = g.mix(mask,skin['colour'],(.090,.045,.026))
    g.feed(skin['bsdf'].inputs['Base Color'],skin['colour'])
    # Wood grain follows the long axis of the pole instead of banding across it.
    wood = rig._graph[rig.M['wood']]
    g = wood['graph']
    grain = g.noise(g.new('ShaderNodeTexCoord').outputs['Object'],75,(1,1,.035),3)
    wood['colour'] = g.mix(1,wood['base'].outputs[0],g.ramp(grain,.24,.76,.58,1.38),'MULTIPLY')
    g.feed(wood['bsdf'].inputs['Base Color'],wood['colour'])
    bump = next(node for node in wood['nt'].nodes if node.type=='BUMP')
    g.feed(bump.inputs['Height'],grain)
    # The range lights have no reflection probe. Keep some diffuse return on worn steel.
    steel = rig._graph[rig.M['steel']]
    steel['bsdf'].inputs['Metallic'].default_value = .53
    steel['packed'].inputs['Blue'].default_value = .53
    ob = rig.unwrap(mesh)
    doc = rig.export(pieces,ob,rig.OUT)
    print('triangles',sum(p['tris'] for p in doc['parts']),flush=True)
    if rig.BAKE:
        rig.bake(ob,rig.OUT)
    if rig.PREVIEW:
        rig.preview(ob,rig.PREVIEW,'-baked' if rig.BAKE else '')


if __name__ == '__main__':
    main()
