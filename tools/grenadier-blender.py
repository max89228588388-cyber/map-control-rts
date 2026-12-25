"""Blue grenadier in a slouched cap, with crossbelts, cartridge pouch and firelock.
Blender -b --factory-startup --python tools/grenadier-blender.py -- \
    output/grenadier/grenadier-next.json output/grenadier --detail=.75 --bake
"""
import importlib.util
from math import cos, sin, pi, tau
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

spec = importlib.util.spec_from_file_location('infantry', Path(__file__).with_name('jaeger-blender.py'))
infantry = importlib.util.module_from_spec(spec)
spec.loader.exec_module(infantry)
rig = infantry.rig
COAT = [(1.003,.152,.12,.093,2.35,2.2),(1.053,.156,.133,.109,2.35,2.2),*infantry.COAT[2:]]
Part, loft, grid = rig.Part, rig.loft, rig.grid
cord, oval = infantry.cord, infantry.oval
rig.PALETTE.update(coat=(0x293f78, 1), facing=(0xd4922b, 2), buff=(0x526582, 0),
                   hair=(0x655349, 0), linen=(0xecd7b4, 0), leather=(0x77432a, 0),
                   gaiter=(0x46312b, 0), brass=(0xe2ae50, 0), wood=(0x78452d, 0))


def bonnet():
    p = infantry.bare_head()
    p.add(loft([(.108,.083,.097,.105),(.118,.088,.101,.108),
                (.154,.088,.097,.104),(.181,.083,.092,.093)],32),'coat',.004)
    # The rolled brim slopes from the raised left temple to the hanging point.
    # Keep UVs in the unbent cloth, before tilting and gathering the crown.
    rings = [(.123,.099,.101,0),(.132,.131,.115,-.023),(.147,.151,.125,-.036),
             (.169,.151,.128,-.037),(.19,.143,.119,-.033),(.198,.119,.109,-.019),
             (.216,.119,.11,-.014),(.235,.084,.084,-.014),(.248,.043,.049,-.012)]
    v,f,uv = loft([(z,x,d,d,2,2,c,0) for z,x,d,c in rings],36,cap=(True,True))
    for q in v:
        q.z += .47*q.x - .006*cos(22*q.x+9*q.y) + .004*sin(68*q.y+19*q.x)
        q.y += .007*sin(38*q.x+46*q.z)
    p.add((v,f,uv),'coat')
    # Braided gold loop, knot and bell-shaped tassel, on the musket side.
    cord(p,[(-.155,-.064,.091),(-.173,-.051,.066),(-.185,-.03,.05),
            (-.19,-.032,.038)],.006,'facing')
    p.add(oval((-.19,-.032,.033),(.014,.015,.015)),'brass')
    def pleat(q,a):
        q.x += .003*sin(9*a)*sin(a)
        q.y -= .003*sin(9*a)*cos(a)
        q.z += .003*sin(7*a)
        return q
    p.add(loft([(z,w,w,w,2,2,-.19,-.032) for z,w in
                [(-.041,.029),(-.034,.03),(.009,.021),(.023,.012)]],36,
               cap=(True,True),warp=pleat),'facing')
    for k in range(9):
        a = k*tau/9
        cord(p,[(-.19+r*sin(a),-.032-r*cos(a),z) for z,r in
                [(.021,.012),(.009,.021),(-.036,.029)]],.0024,'facing')


def tunic():
    p = Part('tunic','spine_02')
    p.add(loft(COAT,36,cap=(True,True),warp=rig.wrinkle),'coat')
    def point(z,a,d=.005):
        return rig.coat_point(z,a,d,COAT)
    cord(p,[point(z,0) for z,*_ in COAT],.0025,'buff')
    for z in (1.06,1.104,1.148,1.192,1.33,1.373,1.416,1.456):
        p.add(oval(point(z,.06,.008),(.0095,.006,.01)),'brass')
    n = Part('neck','neck_01')
    n.add(loft([(1.455,.06,.064,.067),(1.588,.06,.066,.067)],18),'skin')
    n.add(loft([(1.46,.096,.103,.091),(1.52,.083,.085,.083),(1.55,.075,.078,.077)],
               24,warp=rig.wrinkle),'linen')
    n.add(loft([(1.46,.101,.112,.096),(1.483,.098,.102,.095),(1.54,.086,.09,.089)],
               28,arc=(.34,tau-.34)),'coat',.005)
    cord(n,[(.087*sin(a),-.091*cos(a),1.54) for a in
            [.34+k*(tau-.68)/24 for k in range(25)]],.0035,'facing')
    for s in (-1,1):
        cord(n,[(s*.03,-.087,1.54),(s*.022,-.108,1.471)],.003,'facing')
        cord(n,[(s*.065,-.057,1.553),(s*.041,-.077,1.53),(0,-.095,1.511)],.007,'linen')
        cord(n,[(0,-.099,1.508),(s*.01,-.11,1.485),(s*.013,-.119,1.457)],.009,'linen')
    n.add(oval((0,-.095,1.51),(.019,.015,.019)),'linen')

    # Both straps continue across the shoulder and cross again on the back.
    levels = [1.026,1.053,1.098,1.168,1.21,1.239,1.268,1.317,1.35,1.39,1.42,1.445,1.47]
    for s in (-1,1):
        def strap(z,t,back=False):
            a = s*(z-1.259)*(3.34 if z<1.445 else 3.65) + .132*t
            return point(z,pi-a if back else a,.013 if s>0 else .024)
        rows = [[strap(z,t) for t in (-1,0,1)] for z in levels]
        for y,z in [(-.043,1.493),(.012,1.506),(.071,1.492)]:
            rows.append([Vector((s*.141+t*.021,y,z-.008*s*t)) for t in (-1,0,1)])
        rows.extend([strap(z,t,True) for t in (-1,0,1)] for z in reversed(levels))
        p.add(grid(rows),'linen',.006)
        if s<0:
            # Leather extension down to the pouch, with brass slider.
            panel = [[strap(z,t)+Vector((0,-.005,0)) for t in (-.91,0,.91)]
                     for z in levels if z<=1.268]
            p.add(grid(panel),'leather',.004)
            cord(p,[strap(z,t)+Vector((0,-.011,0)) for z,t in
                    [(1.244,-.97),(1.26,1.03),(1.287,.78),(1.27,-1.22),(1.244,-.97)]],.0036)


def belt(p):
    p.add(loft([(1.001,.183,.16,.148,2.35,2.2),(1.042,.182,.161,.146,2.35,2.2)],32),'leather',.006)
    cord(p,[(x,-.165,z) for x,z in [(-.03,1.0),(.017,1.0),(.017,1.043),
                                    (-.03,1.043),(-.03,1.0)]],.004)
    cord(p,[(-.03,-.167,1.022),(0,-.167,1.022)],.003)


def skirts():
    hips = Part('hips','pelvis')
    belt(hips)
    hips.add(loft([(.83,.125,.106,.1),(.918,.163,.118,.126),(1.00,.16,.136,.121),(1.089,.145,.115,.105)],20,
                  cap=(True,True)),'coat')
    profile = [(z,w,f,b,2.35,2.2) for z,w,f,b in [
        (.794,.229,.171,.165),(.838,.218,.163,.161),(.921,.196,.154,.15),
        (1,.174,.141,.133),(1.026,.153,.12,.115),(1.045,.135,.103,.095)]]
    for s in (-1,1):
        hips.add(loft([(.799,.226,.167,.162),(.91,.206,.151,.148),(.964,.189,.139,.132),(1.043,.15,.117,.11)],
                      9,arc=(s*pi/2-.63,s*pi/2+.63)),'coat',.003)
    for name,a,b in [('fl',0,pi/2),('fr',-pi/2,0),('bl',pi/2,pi),('br',pi,1.5*pi)]:
        p = Part('skirt_'+name,'pelvis',pivot=(0,0,1.015))
        def arc(z):
            vent = max(0,(1.005-z)*.47)
            return a+(vent if a in (0,pi) else 0),b-(vent if b in (0,pi) else 0)
        p.add(loft(profile,12,arc=arc,warp=rig.skirt_fold),'coat',.005)
        def edge(z,t):
            start,end = arc(z)
            angle = start+t*(end-start)
            return rig.skirt_fold(rig.coat_point(z,angle,.003,profile),angle)
        cord(p,[edge(.798,k/9) for k in range(10)],.004,'facing')
        if name[0]=='f':
            cord(p,[edge(z,0 if name=='fl' else 1) for z,*_ in profile[:4]],.003,'facing')
        if name=='fl':
            for z in (.897,.939,.982):
                p.add(oval(rig.coat_point(z,.13,.008,profile),(.009,.005,.009)),'brass')
        if name=='fr':
            flap = [[rig.coat_point(z+.026*t,-.49-.62*t,.011,profile)
                     for t in (0,.25,.5,.75,1)] for z in (.935,.974)]
            p.add(grid(flap,flip=True),'coat',.006)
            cord(p,flap[0],.0036,'facing')


def pouch():
    bag = Part('pouch','pelvis',transform=Matrix.Translation((.145,-.164,.936)) @
               Matrix.Rotation(.52,4,'Z') @ Matrix.Rotation(-.11,4,'Y'))
    bag.add(loft([(z,w,d,d,4,4) for z,w,d in [(-.1,.067,.033),(-.085,.088,.046),
                  (.069,.088,.043),(.096,.076,.036)]],24,cap=(True,True)),'leather')
    flap = [[Vector((w*t,y+.009*t*t,z+.014*t*t)) for t in (-1,-.75,-.4,0,.4,.75,1)]
            for z,y,w in [(-.001,-.055,.062),(.013,-.057,.086),(.074,-.052,.087),
                          (.097,-.028,.084),(.096,.033,.076)]]
    bag.add(grid(flap),'leather',.007)
    cord(bag,flap[0],.003,'gaiter')
    for s in (-1,1):
        cord(bag,[(s*x,y,z) for x,y,z in [(.055,-.032,-.094),(.077,-.032,-.082),
                                            (.08,-.033,.033),(.073,-.033,.084)]],.003,'gaiter')
    bag.add(grid([[Vector((x,-.062,z)) for x in (-.012,.012)] for z in (-.078,.039)]),'gaiter',.006)
    cord(bag,[(x,-.067,z) for x,z in [(-.016,-.024),(.016,-.024),(.016,.006),
                                       (-.016,.006),(-.016,-.024)]])
    bag.add(oval((0,-.065,-.053),(.004,.003,.004)),'brass')


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bonnet()
    tunic()
    skirts()
    pouch()
    infantry.arms(cuff='facing')
    # Gather the breeches inside the longer coat, clear of the side vents.
    infantry.legs(breeches='facing', stockings='buff', buckles=True,
                  thigh_top=[(.756,.098,.109,0),(.813,.079,.091,0),
                             (.875,.065,.082,0),(.954,.058,.071,0)])
    for side,s in [('l',1),('r',-1)]:
        calf = next(p for p in rig.parts if p.name=='calf_'+side)
        for h in (.455,.465):
            cord(calf,[(s*(.089+.059*sin(a)),.01-.063*cos(a),h)
                       for a in (k*tau/18 for k in range(19))],.005,'facing')
        for tail in (0,.018):
            cord(calf,[(s*x,-.002+tail,z) for x,z in
                       [(.146,.464),(.169,.452),(.177,.414-tail),(.167,.41-tail),(.146,.464)]],.003,'facing')
    infantry.firelock(bands='brass')
    # Baked occlusion at a closed joint is too dark once the limb bends.
    infantry.finish(cloth_ao_floor=.38)
