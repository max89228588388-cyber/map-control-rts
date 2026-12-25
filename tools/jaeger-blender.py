"""Blue light infantry. Blender 5.2 -b --factory-startup --python tools/jaeger-blender.py
-- output/jaeger/jaeger-next.json output/jaeger --detail=.75 --bake
"""
import importlib.util
from math import cos, sin, pi, tau
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

spec = importlib.util.spec_from_file_location("firelock", Path(__file__).with_name("musketeer-1640-blender.py"))
rig = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rig)
Part, J, loft, grid, tube = rig.Part, rig.J, rig.loft, rig.grid, rig.tube
rig.BEARD_OPACITY = .06
rig.PALETTE.update(coat=(0x35442b, 1), facing=(0x42669b, 2), buff=(0x984524, 0),
                   felt=(0x514846, 0), hair=(0x493020, 0), linen=(0xf1e3ca, 0),
                   leather=(0x734029, 0), gaiter=(0x49322a, 0), brass=(0xd1a45f, 0),
                   barrel=(0x666369, 0), wood=(0x754027, 0), skin=(0xc58964, 0))


def cord(p, path, r=.003, mat='brass'):
    p.add(tube([(q,r,r) for q in path],6,close=(False,False)),mat)


def oval(at, radii, n=8, rows=5):
    v,f,uv = rig.sphere(at,radii,n,rows)
    return v,[face[::-1] for face in f],uv


def bare_head(portrait=None):
    p = Part('head','Head',transform=Matrix.Translation(J['Head']))
    if portrait:
        p.add(portrait(),'skin')
    else:
        skull = [(-.032,.028,.052,.012,2,2,0,-.027),(-.018,.045,.068,.041,2.4,2,0,-.017),
                 (.008,.059,.082,.066),(.028,.067,.086,.079),(.055,.076,.091,.091),
                 (.077,.076,.086,.094),(.095,.076,.084,.099),(.124,.074,.084,.099),
                 (.153,.071,.074,.090),(.185,.053,.064,.073)]
        p.add(loft(skull,36,cap=(True,True),warp=rig.face_warp),'skin')
        p.add(loft([(z,r,d,d,2,2,0,y) for z,r,d,y in
                    [(.037,.013,.010,-.093),(.045,.015,.014,-.099),(.053,.011,.015,-.101),
                     (.074,.009,.012,-.090),(.098,.010,.009,-.082)]],12,cap=(True,False)),'skin')
        cord(p,[(-.022,-.085,.014),(0,-.09,.013),(.022,-.085,.014)],.0016,'skin_dark')
    p.add(loft([(-.019,.078,.062,.104),(.012,.088,.077,.118),(.078,.089,.095,.117),
                (.145,.081,.095,.106)],26,arc=(1.09,tau-1.09),warp=rig.wrinkle),'hair')
    for s in (-1,1):
        if not portrait:
            cord(p,[(s*.009,-.089,.092),(s*.033,-.084,.096),(s*.05,-.073,.094),
                (s*.061,-.057,.089)],.0036,'hair')
        p.add(oval((s*.078,-.006,.051),(.012,.02,.025)),'skin_dark')
        # Swept locks tuck behind the ear and curl out beneath the brim.
        for k in range(5):
            a = 1.17+k*.43
            if portrait:
                curl=[(.082,-.21,.129,.017),(.093,-.04,.092,.021),(.089,.16,.066,.023),
                      (.098,.22,.04,.022),(.103,.01,.023,.021),(.091,-.06,.001-.004*k,.016),
                      (.083,.05,-.008-.004*k,.007)]
                p.add(tube([((s*x*sin(a+t),-x*1.24*cos(a+t),z+.008*sin(k*1.7+z*48)),r,r*.9)
                            for x,t,z,r in curl],8),'hair')
                continue
            p.add(tube([((s*x*sin(a+t),-x*1.24*cos(a+t),z),r,r*.84)
                        for x,t,z,r in [(.077,-.3,.125,.018),(.085,-.04,.078,.02),
                                        (.079,.19,.039,.018),(.092,.26,.003,.014),
                                        (.101,.14,-.015-.004*k,.002)]],8),'hair')

    return p


def head():
    p = bare_head()
    # Develop the brim by radial distance for UVs, then turn up just the left edge.
    hat_start = len(p.pieces)
    def brim(t,a):
        raised = max(0,sin(a+.18))**4
        x = (.092+.109*t-.059*t**3*raised)*sin(a)
        y = -(.104+.086*t)*cos(a)
        z = .122+.024*sin(a)+t*(-.022+.012*cos(a*3))+.103*t**3*raised
        return Vector((x,y,z))
    rows = [[brim(t,tau*k/36) for k in range(37)] for t in (0,.38,.69,.87,1)]
    p.add(grid(rows,flip=True),'felt',.005)
    cord(p,rows[-1],.0028,'felt')
    def tilt(v):
        v.z += .24*v.x
        return v
    def crown(rows):
        v,f,uv = loft(rows,32,cap=(False,len(rows)>2))
        return [tilt(q) for q in v],f,uv
    p.add(crown([(.115,.100,.112,.116),(.142,.099,.110,.114),(.185,.092,.103,.105),
                (.202,.080,.090,.092),(.212,.061,.070,.072),(.218,.026,.032,.033)]), 'felt')
    p.add(crown([(.123,.101,.113,.117),(.145,.100,.111,.115)]), 'gaiter')
    cord(p,[tilt(Vector((.101*sin(a),-.114*cos(a),.139)))
            for a in (tau*i/28 for i in range(29))],.002,'leather')
    for shell in p.pieces[hat_start:]:
        for v in shell['verts']:
            v.z += .01-.075*v.y


COAT = [(z,w,f,b,2.35,2.2) for z,w,f,b in [
    (1.003,.171,.139,.129),(1.053,.158,.133,.119),(1.098,.152,.126,.113),
    (1.168,.158,.128,.112),(1.239,.176,.138,.121),(1.317,.194,.148,.128),
    (1.390,.199,.135,.126),(1.445,.189,.109,.116),(1.480,.157,.085,.095),
    (1.513,.084,.078,.079)]]


def tunic():
    p = Part('tunic','spine_02')
    p.add(loft(COAT,36,cap=(True,True),warp=rig.wrinkle),'coat')
    def point(z,a,d=.004):
        return rig.coat_point(z,a,d,COAT)
    # Overlapping placket, warm metal buttons, shirt and pointed collar.
    p.add(grid([[point(z,a) for a in (-.03,.158)] for z,*_ in COAT]),'coat',.003)
    for z in (1.045,1.092,1.14,1.19,1.24,1.29,1.34,1.389,1.435):
        p.add(oval(point(z,.073,.009),(.0084,.005,.0084),10),'brass')
    n = Part('neck','neck_01')
    n.add(loft([(1.448,.060,.064,.067),(1.532,.059,.060,.067),(1.591,.061,.06,.067)],18),'skin')
    n.add(loft([(1.48,.097,.094,.092),(1.529,.077,.076,.080),(1.548,.071,.071,.076)],24,
               arc=(.16,tau-.16)),'linen',.004)
    for s in (-1,1):
        for mat,profile in [('coat',[[(.006,-.123,1.414),(.085,-.115,1.443),(.125,-.061,1.469)],
                                     [(.036,-.094,1.479),(.067,-.077,1.511),(.095,-.015,1.521)]]),
                            ('linen',[[(.006,-.116,1.461),(.048,-.11,1.501),(.07,-.098,1.475)],
                                      [(.014,-.082,1.527),(.051,-.072,1.542),(.074,-.029,1.531)]])]:
            n.add(grid([[Vector((s*x,y,z)) for x,y,z in row] for row in profile],flip=s<0),mat,.004)

    # Fitted crossbelt, continuing over the shoulder and down the back to the bag.
    def belt(z,t=0,extra=0,back=False):
        a = -.89+3.50*(z-1.006)+t
        return point(z,pi-a if back else a,.015+extra)
    levels = [1.006,1.053,1.10,1.168,1.205,1.239,1.27,1.317,1.35,1.39,1.42,1.445]
    for back in (False,True):
        p.add(grid([[belt(z,t,back=back) for t in (-.103,0,.103)] for z in levels],flip=back),'leather',.006)
        for t in (-.09,.09):
            cord(p,[belt(z,t,.001,back) for z in levels],.0016,'gaiter')
    cord(p,[belt(z,t,.006) for z,t in [(1.19,-.135),(1.19,.135),(1.236,.135),
                                        (1.236,-.135),(1.19,-.135)]],.004)
    cord(p,[belt(1.213,-.13,.008),belt(1.213,.13,.008)],.0026)
    for z in (1.13,1.16,1.265,1.29):
        p.add(oval(belt(z,0,.002),(.0024,.0024,.003)),'sole')
    # Folded blue shoulder wrap, widening at the shoulder.
    pad = []
    for z in (1.331,1.344,1.39,1.42,1.445):
        pad.append([belt(z,.217*t,.019+.005*cos(2*pi*t)) for t in (-1,-.5,0,.5,1)])
    for y,z,x in [(-.06,1.502,.13),(.019,1.521,.147),(.078,1.504,.145)]:
        pad.append([Vector((x+.044*t,y,z-.012*t+.004*cos(2*pi*t))) for t in (-1,-.5,0,.5,1)])
    for z in (1.445,1.42,1.39,1.35):
        pad.append([belt(z,.217*t,.013+.005*cos(2*pi*t),True) for t in (-1,-.5,0,.5,1)])
    p.add(grid(pad),'facing',.012)
    for row in (pad[0],pad[-1]):
        cord(p,row,.003,'facing')


def skirts():
    hips = Part('hips','pelvis')
    hips.add(loft([(.833,.122,.095,.106),(.916,.164,.118,.126),(1.00,.153,.115,.108),
                   (1.082,.138,.101,.094)],20,cap=(True,True)),'buff')
    profile = [(z,w,f,b,2.35,2.2) for z,w,f,b in [
        (.864,.221,.157,.157),(.878,.216,.154,.154),(.942,.190,.146,.143),
        (1.00,.171,.137,.129),(1.043,.152,.119,.112),(1.079,.135,.107,.096)]]
    # A short underlap covers the side openings as the panels swing independently.
    for sign in (-1,1):
        hips.add(loft([(.88,.208,.152,.148),(.964,.186,.139,.132),(1.043,.15,.117,.11)],
                      10,arc=(sign*pi/2-.45,sign*pi/2+.45)),'coat',.003)
    for name,a,b in [('fl',0,pi/2),('fr',-pi/2,0),('bl',pi/2,pi),('br',pi,1.5*pi)]:
        p = Part('skirt_'+name,'pelvis',pivot=(0,0,1.015))
        def arc(z):
            vent = max(0,(1.013-z)*.87)
            return a+(vent if a in (0,pi) else 0),b-(vent if b in (0,pi) else 0)
        p.add(loft(profile,10,arc=arc,warp=rig.skirt_fold),'coat',.005)
        if name[0]=='f':
            s = 1 if name=='fl' else -1
            flap = [[rig.coat_point(z+.018*t,s*(.46+.70*t),.009,profile)
                     for t in (0,.25,.5,.75,1)] for z in (.969,1.007)]
            p.add(grid(flap,flip=s<0),'coat',.006)
    # The pouch hangs at the right hip, outside the flared hem.
    bag = Part('pouch','pelvis',transform=Matrix.Translation((-.161,-.139,.931)) @
               Matrix.Rotation(-.67,4,'Z') @ Matrix.Rotation(.14,4,'Y'))
    bag.add(loft([(z,w,d,d,4,4) for z,w,d in [(-.079,.061,.033),(-.068,.082,.045),
                  (.053,.082,.041),(.077,.073,.036)]],24,cap=(True,True)),'leather')
    flap = [[Vector((w*t,y+.009*t*t,z+.01*t*t)) for t in (-1,-.75,-.4,0,.4,.75,1)]
            for z,y,w in [(-.009,-.052,.062),(.004,-.054,.081),(.061,-.049,.082),
                          (.079,-.028,.08),(.077,.029,.077)]]
    bag.add(grid(flap),'gaiter',.006)
    cord(bag,flap[0],.0025,'leather')
    bag.add(grid([[Vector((x,-.057,z)) for x in (-.013,.013)] for z in (-.064,.024)]),'leather',.009)
    cord(bag,[(x,-.061,z) for x,z in [(-.017,-.03),(.017,-.03),(.017,.001),(-.017,.001),(-.017,-.03)]])
    bag.add(oval((0,-.06,-.042),(.004,.003,.004)),'brass')


def arms(cuff='coat'):
    for side,s in [('l',1),('r',-1)]:
        shoulder,elbow,wrist = (J[k+'_'+side] for k in ('upperarm','lowerarm','hand'))
        along = elbow-shoulder
        for bone,at,rows in [
            ('upperarm',shoulder,[(-.086,.042),(-.051,.079),(.009,.087),(.064,.084),(.134,.073),
                                  (.205,.064),(.237,.068),(.261,.061),(.29,.057),(.321,.027)]),
            ('lowerarm',elbow,[(-.049,.03),(-.02,.059),(.03,.06),(.073,.064),(.14,.053),
                              (.201,.046),(.249,.045)])]:
            joint = bone+'_'+side
            p = Part(joint,joint,transform=rig.limb_frame(at,along))
            p.add(loft([(z,r,r,r) for z,r in rows],18,cap=(True,True),warp=rig.wrinkle),'coat')
        p.add(loft([(.132,.058,.058,.058),(.24,.051,.051,.051),(.251,.054,.054,.054)],18),cuff,.004)
        for z,r in [(.155,.057),(.192,.055),(.228,.053)]:
            p.add(oval((r,0,z),(.005,.006,.006)),'brass')
        def ruffle(v,a):
            v.z += .004*sin(8*a)
            return v
        p.add(loft([(.242,.041,.041,.041),(.266,.049,.049,.049),(.277,.04,.04,.04)],
                   24,cap=(False,True),warp=ruffle),'linen')
        hand_at_wrist(side,s,wrist,along)

def hand_at_wrist(side,s,wrist,along):
    hand = Part('hand_'+side,'hand_'+side,transform=rig.limb_frame(wrist,along))
    # Grip axis is local Y. Four bent fingers wrap around the fore-end, the
    # thumb crosses them from the wrist side. The axis stays at FIST in the rig.
    hand.add(loft([(-.008,.023,.029,.029),(.023,.024,.037,.037),
                   (.065,.020,.042,.042,2,2,.011,0),(.10,.016,.039,.039,2,2,.02,0)],
                  14,cap=(True,True)),'skin')
    for i,y in enumerate((-.029,-.01,.009,.028)):
        end = (.009,0,.002,.007)[i]
        hand.add(tube([((x,y,z),r,r) for x,z,r in [
            (.02,.083,.011),(.023,.117,.010),(.013,.143,.010),(-.009,.153,.0095),
            (-.032,.145,.009),(-.041,.126+end,.007),(-.04,.114+end,.005)]],8),'skin')
    hand.add(tube([((x,-s*y,z),r,r) for x,y,z,r in [
        (-.005,.019,.029,.016),(-.022,.033,.063,.016),(-.04,.037,.092,.013),
        (-.047,.023,.114,.011),(-.043,.012,.125,.008)]],9),'skin')
    rig.fit_grip(hand, s, rig.tube, rig.loft, 'firelock')


def legs(breeches='buff', stockings='linen', buckles=False, thigh_top=None):
    if thigh_top is None:
        thigh_top = [(.78,.108,.113,0),(.864,.108,.114,0),(.961,.091,.101,0)]
    for side,s in [('l',1),('r',-1)]:
        x = s*.089
        def section(rows):
            return [(z,w,d,d,2.1,2.1,x,y) for z,w,d,y in rows]
        p = Part('thigh_'+side,'thigh_'+side)
        p.add(loft(section([(.47,.053,.066,0),(.508,.074,.08,0),(.539,.077,.086,-.006),
                (.558,.073,.077,0),(.58,.087,.09,.004),(.615,.081,.086,.006),
                (.689,.096,.102,.006),*thigh_top]),22,cap=(True,True),warp=rig.wrinkle),breeches)
        p = Part('calf_'+side,'calf_'+side)
        p.add(loft(section([(.092,.041,.043,.035),(.147,.044,.046,.034),(.166,.048,.047,.033),
                (.184,.043,.045,.032),(.25,.047,.052,.031),(.332,.057,.064,.029),
                (.388,.06,.066,.022),(.459,.05,.054,.012),(.51,.055,.059,0)]),18,
                cap=(True,False),warp=rig.wrinkle),stockings)
        p.add(loft(section([(.445,.055,.06,.012),(.467,.059,.063,.01),(.479,.073,.075,.01),
                (.494,.067,.072,.008),(.519,.08,.083,.001),(.554,.071,.074,.001),
                (.579,.053,.053,0)]),18,cap=(True,True),warp=rig.wrinkle),breeches)
        for z in (.485,.519):
            p.add(oval((x+s*.066,-.035,z),(.006,.006,.008)),'brass')
        rig.build_shoe(side,x)
        heel = next(part for part in rig.parts if part.name=='foot_'+side)
        boot = Part('boot_'+side,'foot_'+side)
        boot.add(loft(section([(.045,.043,.068,.022),(.077,.049,.065,.025),
                               (.103,.05,.055,.036),(.121,.05,.051,.038)]),18),'gaiter',.004)
        if buckles:
            cord(heel,[(a,-.111+.40*(b-.036),b) for a,b in
                       [(-.026,.036),(.026,.036),(.026,.080),(-.026,.080),(-.026,.036)]],.0035)
            cord(heel,[(0,-.111,.036),(0,-.103,.058)],.0025)
            continue
        for k in range(3):
            for sign in (-1,1):
                cord(heel,[(sign*.022,-.066-k*.016,.088-.011*k),
                           (-sign*.022,-.082-k*.016,.077-.011*k)],.0026,'leather')


def firelock(bands='steel'):
    # Same grip and muzzle coordinates as the range's shooting and loading poses.
    p = Part('musket','hand_r',pivot=(0,0,0))
    stock = [(-.336,.028,-.091,.024),(-.314,.028,-.089,.024),(-.212,.025,-.06,.025),
             (-.152,.024,-.049,.025),(-.093,.019,-.023,.021),(-.032,.019,-.021,.025),
             (.025,.020,-.024,.029),(.08,.024,-.027,.038),(.168,.023,-.019,.039),
             (.24,.02,-.009,.04),(.45,.017,.002,.04),(.86,.014,.011,.04),(1.05,.013,.013,.04)]
    def profile(rows,extra=0):
        return [(z,w+extra,(b-a)/2+extra,(b-a)/2+extra,2.45,2.45,0,(a+b)/2) for z,w,a,b in rows]
    p.add(loft(profile(stock),14,cap=(True,True)),'wood')
    p.add(loft(profile([stock[0],(-.326,*stock[0][1:])],.0015),14,cap=(True,True)),'brass')
    p.add(tube([((0,.048,z),r,r) for z,r in [(.061,.015),(.25,.013),(.84,.0115),
                (1.155,.011),(1.161,.013),(1.17,.013)]],14),'barrel')
    p.add(tube([((0,.048,z),.008,.008) for z in (1.17,1.171)],12),'sole')
    for z in (.245,.65,1.01):
        w,a,b = rig.lerp_table(stock,z)
        p.add(loft(profile([(z+t,w,a,.061) for t in (-.006,.006)],.001),14),bands)
    cord(p,[(0,-.01,.23),(0,-.003,.45),(0,.008,1.072)],.0035,'barrel')
    for z in (.32,.74,1.006):
        w,a,b = rig.lerp_table(stock,z)
        p.add(tube([((0,a-.004,h),.007,.007) for h in (z-.011,z+.011)],8),'brass')
    p.add(oval((-.022,.015,.097),(.008,.024,.085),12,7),'steel')
    for z in (.042,.144):
        p.add(oval((-.03,.014,z),(.003,.006,.006)),'brass')
    cord(p,[(-.031,y,z) for y,z in [(.015,.061),(.047,.078),(.073,.05),(.086,.061),(.074,.094)]],.006,'barrel')
    cord(p,[(-.028,y,z) for y,z in [(.036,.102),(.046,.129),(.077,.122)]],.005,'steel')
    cord(p,[(0,y,z) for y,z in [(-.018,-.008),(-.046,.008),(-.052,.045),(-.045,.079),(-.022,.089)]],.004,'brass')
    cord(p,[(0,-.022,.042),(0,-.038,.035),(0,-.044,.025)],.0035,'barrel')


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    head()
    tunic()
    skirts()
    arms()
    legs()
    firelock()
    finish()


def finish(cloth_ao_floor=0):
    parts = {p.name:rig.realize(p) for p in rig.parts}
    shown = dict(parts)
    stand = Vector((-.49,-.27,.336))
    shown['musket'] = [dict(i,verts=[v+stand for v in i['verts']]) for i in parts['musket']]
    mesh,_ = rig.combine(shown)
    mesh.polygons.foreach_set('use_smooth',[True]*len(mesh.polygons))
    rig.mark_sharp(mesh,48)
    # Shade the eyes under the hat and narrow the lids.
    skin = rig._graph[rig.M['skin']]
    g = skin['graph']
    x,y,z = g.axes(g.new('ShaderNodeTexCoord').outputs['Object'])
    def shade(z0,rx,rz,strength):
        distance = g.oval(g.math('ABSOLUTE',x),z,.033,z0,rx,rz)
        return g.math('MULTIPLY',g.ramp(distance,.55,1.24,strength,0),g.ramp(y,-.05,-.074))
    skin['colour'] = g.mix(shade(1.648,.025,.013,.48),skin['colour'],(.049,.032,.022))
    skin['colour'] = g.mix(shade(1.651,.019,.0035,.94),skin['colour'],(.066,.039,.023))
    g.feed(skin['bsdf'].inputs['Base Color'],skin['colour'])
    # Long walnut grain follows the stock.
    wood = rig._graph[rig.M['wood']]
    g = wood['graph']
    grain = g.noise(g.new('ShaderNodeTexCoord').outputs['Object'],80,(1,1,.045),3)
    wood['colour'] = g.mix(1,wood['base'].outputs[0],g.ramp(grain,.24,.76,.53,1.44),'MULTIPLY')
    g.feed(wood['bsdf'].inputs['Base Color'],wood['colour'])
    g.feed(next(n for n in wood['nt'].nodes if n.type=='BUMP').inputs['Height'],grain)
    for name in ('brass','barrel','steel'):
        metal = rig._graph[rig.M[name]]
        metal['bsdf'].inputs['Metallic'].default_value = .55
        metal['packed'].inputs['Blue'].default_value = .55
    if cloth_ao_floor:
        for name in ('coat','facing','buff'):
            cloth = rig._graph[rig.M[name]]
            ao = cloth['packed'].inputs['Red']
            g = cloth['graph']
            g.feed(ao,g.math('MAXIMUM',ao.links[0].from_socket,cloth_ao_floor))
    ob = rig.unwrap(mesh)
    doc = rig.export(parts,ob,rig.OUT)
    print('triangles',sum(p['tris'] for p in doc['parts']),flush=True)
    if rig.BAKE:
        rig.bake(ob,rig.OUT)
    if rig.PREVIEW:
        rig.preview(ob,rig.PREVIEW,'-baked' if rig.BAKE else '')


if __name__ == '__main__':
    main()
