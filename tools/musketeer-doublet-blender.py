"""Musketeer of the 1640s, fitted doublet and bandolier. Blender 5.2
--python tools/musketeer-doublet-blender.py -- output/musketeer-redraw/musketeer-next.json "" --detail=.75 --bake
"""
import importlib.util
from math import sin, cos, pi, tau, exp
from pathlib import Path
import bpy
from mathutils import Vector, Matrix

spec = importlib.util.spec_from_file_location('infantry',Path(__file__).with_name('jaeger-blender.py'))
infantry = importlib.util.module_from_spec(spec)
spec.loader.exec_module(infantry)
rig = infantry.rig
Part, loft, grid, J = rig.Part, rig.loft, rig.grid, rig.J
cord, oval = infantry.cord, infantry.oval
rig.PALETTE.update(coat=(0x354f94,1), facing=(0xc7953b,2), buff=(0xc78b49,0),
                   linen=(0xf6ebd9,0), leather=(0x66422b,0), gaiter=(0x54372a,0),
                   wood=(0x85502c,0), brass=(0xd8a852,0), hair=(0x904622,0), felt=(0x543b30,0))
rig.BEARD_OPACITY = .88

def portrait():
    # Denser rings at the nose and lip. The bridge and cheeks share vertices,
    # normals and the continuous portrait projection all the way to the jaw.
    rows=[(-.048,.021,.052,.02,2,2,0,-.036),(-.032,.041,.068,.035,2,2,0,-.026),
          (-.014,.052,.080,.055,2,2,0,-.014),(.010,.063,.091,.075),(.028,.068,.091,.083),
          (.037,.071,.09,.085),(.045,.073,.091,.088),(.053,.075,.092,.091),
          (.077,.077,.088,.094),(.095,.077,.086,.099),(.124,.076,.085,.10),
          (.153,.072,.078,.09),(.185,.053,.064,.073)]
    def sculpt(q,a):
        # Concentrate a few columns along the nose without increasing the back mesh.
        t=a-.64*sin(a)
        ring=min(rows,key=lambda row:abs(row[0]-q.z))
        q.x=ring[1]*sin(t)
        q.y=(ring[7] if len(ring)>7 else 0)-ring[2 if cos(t)>0 else 3]*cos(t)
        if cos(t)>0:
            depth,width=rig.lerp_table([(.028,0,.014),(.037,.011,.016),(.045,.024,.016),
                                        (.053,.026,.013),(.077,.014,.011),(.095,.004,.014),(.124,0,.02)],q.z)
            q.y-=depth*exp(-(q.x/width)**2)
            q.y-=.007*exp(-((abs(q.x)-.013)/.006)**2-((q.z-.042)/.006)**2)
        return rig.face_warp(q,t)
    verts,faces,uv=loft(rows,36,cap=(True,True),warp=sculpt)
    n=rig.cuts(36)
    for j,row in enumerate(rows):
        for i in range(n+1):
            a=tau*i/n
            uv[j*(n+1)+i]=(.51*(a-.64*sin(a))/tau,row[0]-rows[0][0])
    uv[-2]=(.255,-.04)
    uv[-1]=(.255,.274)
    return verts,faces,uv

def head():
    p = infantry.bare_head(portrait)
    # The lower surface of the brim is visible during inspection, the top in battle.
    def brim(a,t):
        return Vector(((.084+.139*t)*sin(a),-(.095+.114*t)*cos(a),
                       .129+t*(.006+.009*cos(a)+.004*sin(3*a))+.005*t*t))
    rim = [[brim(tau*k/48,t) for k in range(49)] for t in (0,.42,.84,1)]
    p.add(grid(rim,flip=True),'felt',.006)
    p.add(loft([(.125,.092,.105,.105),(.148,.091,.103,.103),(.204,.083,.094,.095),
                (.213,.077,.087,.089),(.217,.054,.066,.066)],40,cap=(False,True)),'felt')
    p.add(loft([(.132,.094,.107,.107),(.155,.092,.104,.104)],40),'gaiter')

def tunic():
    p = Part('tunic','spine_02')
    coat = infantry.COAT
    def point(z,a,d=.004):
        return rig.coat_point(z,a,d,coat)
    p.add(loft(coat,36,cap=(True,True),warp=rig.wrinkle),'coat')
    p.add(grid([[point(z,a) for a in (-.026,.026)] for z,*_ in coat]),'coat',.002)
    # Low domed buttons on both sides of the centre seam.
    for z in (1.092,1.136,1.182,1.228,1.274,1.32,1.366,1.408):
        for s in (-1,1):
            p.add(oval(point(z,s*.187,.007),(.010,.006,.010),8,4),'brass')
    # Both belts, their cords and the powder flasks move with the same chest joint.
    for shoulder,mat,d in [(-1,'leather',.014),(1,'buff',.027)]:
        def strap(z,t=0,back=False):
            angle=shoulder*(-1.07+4.43*(z-1.045)-.19*max(0,(z-1.355)/.09))+t
            # The collar sits above both shoulder straps.
            depth=d if back else d-(d-.006)*min(1,max(0,(z-1.36)/.04))
            return point(z,pi-angle if back else angle,depth)
        levels = (1.044,1.094,1.139,1.18,1.23,1.27,1.317,1.365,1.39,1.42,1.445)
        rows=[[strap(z,t) for t in (-.122,0,.122)] for z in levels]
        rows.extend([[Vector((shoulder*.107+t,y,z)) for t in (-.026,0,.026)]
                     for y,z in [(-.05,1.482),(.012,1.489),(.068,1.481)]])
        rows.extend([[strap(z,t,True) for t in (-.122,0,.122)] for z in reversed(levels)])
        p.add(grid(rows),mat,.005)
    for k in range(10):
        q=strap(1.365-.03*k,.01)
        q.y -= .004
        x,y,z=q
        # Keep flasks clear of the belt and the lower part of the crossed straps.
        x=.077-.024*k
        y=min(y,-.17+.037*(k/9)**4)
        cord(p,[q,(x,y,z-.034)],.0029,'gaiter')
        p.add(loft([(z+h,r,r,r,2,2,x,y) for h,r in
                    [(-.101,.011),(-.097,.013),(-.046,.013),(-.042,.011),(-.032,.012)]],
                   10,cap=(True,True)),'wood')
        p.add(loft([(z+h,.0148,.0148,.0148,2,2,x,y) for h in (-.046,-.039)],10),'gaiter')
    # Short falling collar. Separate leaves leave a notch at the throat.
    neck=Part('neck','neck_01')
    neck.add(loft([(1.435,.063,.065,.066),(1.54,.06,.059,.066),(1.593,.065,.065,.067)],18),'skin')
    p.add(loft([(1.472,.123,.099,.126),(1.509,.090,.093,.096),(1.548,.069,.073,.077)],
               24,arc=(.08,tau-.08)),'linen',.004)
    for s in (-1,1):
        rows=[[(.014,-.171,1.423),(.061,-.164,1.421),(.108,-.149,1.411),(.148,-.14,1.400)],
              [(.010,-.137,1.475),(.061,-.136,1.47),(.122,-.115,1.46),(.173,-.086,1.459)],
              [(.004,-.082,1.532),(.064,-.080,1.531),(.118,-.060,1.519),(.178,-.018,1.484)],
              [(.01,.083,1.527),(.073,.078,1.526),(.122,.068,1.510),(.168,.054,1.478)],
              [(.005,.151,1.417),(.067,.146,1.415),(.116,.133,1.409),(.155,.112,1.408)]]
        cloth=[[Vector((s*x,y,z)) for x,y,z in row] for row in rows]
        p.add(grid(cloth,flip=s<0),'linen',.005)
        cord(p,cloth[0],.002,'linen')
    belt=Part('belt','pelvis')
    belt.add(loft([(z,.18,.16,.148,2.35,2.2) for z in (1.004,1.056)],36),'leather',.005)
    cord(belt,[(x,-.169,z) for x,z in [(-.029,1.014),(.028,1.014),(.034,1.024),(.034,1.053),
                                       (.026,1.061),(-.029,1.061),(-.029,1.014)]],.004)
    cord(belt,[(-.03,-.173,1.037),(.008,-.173,1.037)],.0027)

def kit():
    infantry.skirts()
    hips=next(p for p in rig.parts if p.name=='hips')
    hips.pieces[0]['material']=rig.M['coat']
    for name in ('fl','fr'):
        p=next(a for a in rig.parts if a.name=='skirt_'+name)
        p.pieces=p.pieces[:1]
        p.pieces[0]['lining']=rig.M['facing']
        s=1 if name=='fl' else -1
        for z in (.908,.952,.996):
            p.add(oval((s*.048,-.155+(z-.908)*.16,z),(.009,.006,.009),8,4),'brass')
    # The flap and buckle face outwards on the soldier's left hip.
    bag=next(p for p in rig.parts if p.name=='pouch')
    bag.frame=Matrix.Translation((.162,-.128,.951)) @ Matrix.Rotation(.62,4,'Z') @ Matrix.Scale(.88,4)
    box=Part('box','pelvis',transform=Matrix.Translation((-.174,-.104,.943)) @ Matrix.Rotation(-.77,4,'Z'))
    for x in (-.029,.029):
        cord(box,[(x,.012,.036),(x,.03,.091),(x,.052,.105)],.009,'leather')
    for mat,w,d,lo,hi in [('buff',.053,.04,-.048,.032),('wood',.056,.042,.032,.053)]:
        box.add(loft([(z,w,d,d,6,6) for z in (lo,hi)],16,cap=(True,True)),mat)
    box.add(grid([[Vector((x,-.044,z)) for x in (-.008,.008)] for z in (.002,.047)]),'gaiter',.003)
    box.add(oval((0,-.047,.012),(.004,.003,.004)),'brass')

def sleeves():
    def gather(v,a):
        k=1+(.062*sin(a*8+v.z*9)+.035*cos(5*a-v.z*15)+.021*sin(a*12+1.3))
        return Vector((k*v.x,k*v.y,v.z))
    for side,s in [('l',1),('r',-1)]:
        shoulder,elbow,wrist=(J[k+'_'+side] for k in ('upperarm','lowerarm','hand'))
        along=elbow-shoulder
        for bone,at,profile in [
            ('upperarm',shoulder,[(-.060,.023),(-.032,.052),(.014,.074),(.067,.083),(.15,.087),
                                  (.215,.090),(.269,.087),(.298,.067),(.33,.035)]),
            ('lowerarm',elbow,[(-.065,.036),(-.042,.068),(.017,.088),(.084,.092),
                               (.148,.088),(.199,.077),(.224,.048),(.244,.039)])]:
            joint=bone+'_'+side
            p=Part(joint,joint,transform=rig.limb_frame(at,along))
            p.add(loft([(z,r,r,r) for z,r in profile],32,cap=(True,True),warp=gather),'linen')
            if bone=='upperarm':
                p.add(loft([(-.083,.038,.038,.038),(-.049,.084,.084,.084),
                            (.006,.093,.093,.093),(.02,.092,.092,.092)],20,cap=(True,False)),'coat',.005)
        p.add(loft([(.217,.052,.052,.052),(.24,.046,.046,.046),(.25,.048,.048,.048)],20),'linen')
        p.add(loft([(.244,.043,.043,.043),(.268,.057,.057,.057),(.276,.054,.054,.054)],
                   32,cap=(False,True),warp=gather),'linen')
        infantry.hand_at_wrist(side,s,wrist,along)

def legs():
    infantry.legs(breeches='coat',thigh_top=[(.764,.111,.118,0),(.849,.103,.11,0),(.949,.078,.088,0)])
    for side,s in [('l',1),('r',-1)]:
        thigh=next(p for p in rig.parts if p.name=='thigh_'+side)
        for v in thigh.pieces[0]['verts']:
            a=(v.x-s*.089)*49+v.y*27+v.z*11
            k=(1.065 if .565<v.z<.78 else 1.0)*(1+.053*sin(a)+.042*cos(v.y*86-v.z*9))
            v.x=s*.089+(v.x-s*.089)*k
            v.y*=k
        calf=next(p for p in rig.parts if p.name=='calf_'+side)
        for v in calf.pieces[1]['verts']:
            if v.z<.49:
                v.x=s*.089+(v.x-s*.089)*.91
                v.y*=.91
        heel=next(p for p in rig.parts if p.name=='foot_'+side)
        for t in (-1,1):
            cord(heel,[(t*x,-h,z) for x,h,z in [(.0,.092,.054),(.024,.107,.056),
                       (.042,.099,.060),(.036,.089,.064),(.004,.093,.054),
                       (.024,.078,.088),(.035,.063,.097)]],.0034,'buff')
        for y in (0,.015):
            cord(calf,[(s*x,y,z) for x,z in [(.143,.463),(.178,.478),(.193,.455),(.147,.464),
                                               (.163,.405-y),(.17,.388-y)]],.004,'coat')

if __name__=='__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    head()
    tunic()
    kit()
    sleeves()
    legs()
    infantry.firelock(bands='brass')
    infantry.finish(cloth_ao_floor=.36)
