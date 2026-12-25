"""Hand shapes shared by the infantry rigs. Keep each baked atlas's original
shells and UVs. Only the positions change, in millimetres in the limb frame.
+X is the back of the hand, +Z the fingers, +Y the left thumb (-Y right).
"""


def fit_grip(hand, sign, tube, loft, style):
    # The older palm was wide across X and stacked all four fingers in one
    # plane. Spread the knuckles along Y. Reach back into the lace cuff.
    if style == 'classic':
        hand.pieces[0]['verts'] = loft([
            (-.024,.025,.030,.030), (.016,.024,.036,.036),
            (.049,.021,.040,.040,2,2,.006,0), (.074,.019,.041,.041,2,2,.013,0),
            (.098,.016,.039,.039,2,2,.018,0)],12,cap=(True,True))[0]
    start = 2 if style == 'veteran' else 1
    if sign > 0:
        hand.relaxed = [piece['verts'] for piece in hand.pieces[:start]]

    def finger(index, closed, opened, cuts):
        def sweep(rows):
            return tube([((x*.001, sign*y*.001, z*.001), r*.001, r*.001)
                         for x,y,z,r in rows],cuts,close=(style != 'classic',True))[0]
        vertices = sweep(closed)
        assert len(vertices) == len(hand.pieces[index]['verts'])
        hand.pieces[index]['verts'] = vertices
        if sign > 0:
            hand.relaxed.append(sweep(opened))

    # From little finger to index. The pike shaft is narrower than the stock.
    for i,(y,length) in enumerate([(-28,.78),(-10,.95),(9,1),(28,.93)]):
        if style == 'veteran':
            y = -31 + 21*i
        closed = [(x,y,z,r) for x,z,r in [
            (17,79,11), (21,114,10), (13,142,10), (-8,152,9),
            (-31,145,9), (-39,130,8), (-37,118+(1-length)*48,6)]]
        opened = [(x,y*(1+.02*t),83+z*length,r) for t,(x,z,r) in enumerate([
            (16,-4,11), (16,19,10), (12,40,10), (7,54,9),
            (0,65,9), (-6,72,8), (-12,77,6)])]
        if style != 'firelock':
            del closed[5], opened[5]
        if style == 'veteran':
            closed = [(x,y,z,r) for x,z,r in [
                (26,95,12),(29,125,12),(18,146,11),(-6,151,11),
                (-26,139,10),(-28,116+(1-length)*36,8)]]
            opened = [(x+9,y,94+(z-83)*.95,r+1) for x,y,z,r in opened]
        finger(start+i,closed,opened,{'classic':6,'firelock':8,'veteran':10}[style])

    thumb = [(-4,26,28,17),(-18,38,55,15),(-35,40,79,13),
             (-44,31,102,11),(-42,18,120,8)]
    loose = [(-4,26,28,17),(-11,39,50,15),(-18,46,72,13),
             (-21,47,89,11),(-20,44,104,8)]
    if style != 'firelock':
        del thumb[1], loose[1]
    finger(start+4,thumb,loose,7 if style == 'classic' else 9)
