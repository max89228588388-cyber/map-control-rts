// Earlier uniforms share their two UV layouts with the original art. Fit
// those clothes in the bind pose, once per model. M12, G11 and E23 already
// have the new tailoring in their meshes.
const cuts={
  musketeer:{upper:.77,forearm:.82},
  grenadier:{upper:.84,forearm:1},
  jaeger:{upper:.81,forearm:1},
  jerkin:{upper:.73,forearm:.84},
  veteran:{upper:.81,forearm:.94}
}

export function fitUniform(kind,part,positions,normals){
  const cut=cuts[kind]
  if(!cut)return
  const chest=part.name==='tunic'
  const upper=part.name.startsWith('upperarm_'),side=part.name.endsWith('_l')?1:-1
  const radius=upper?cut.upper:part.name.startsWith('lowerarm_')?cut.forearm:1
  if(!chest&&radius===1)return
  for(let i=0;i<positions.length;i+=3){
    let x=positions[i],y=positions[i+1],z=positions[i+2]
    let nx=normals[i],ny=normals[i+1],nz=normals[i+2]
    if(chest){
      // The tunic includes its straps. Preserve both waist and collar seams.
      const h=y+part.pivot[1],top=h>1.425
      const span=top?-.107:.216
      const t=Math.min(1,Math.max(0,(h-(top?1.532:1.052))/span))
      const w=t*t*(3-2*t),slope=6*t*(1-t)/span
      const width=1-.114*w,depth=1-.165*w
      // Inverse transpose of the section change, including its slope.
      nx/=width;nz/=depth
      ny+=slope*(.114*nx*x+.165*nz*z)
      x*=width;z*=depth
    }else{
      // Both sleeves lie along X. Keep arm length and the wrist socket.
      // The end above the shoulder joint becomes the top of the
      // sleeve when the arm hangs down. Tuck it inside the armhole.
      if(upper&&side*x<0){x*=.66;nx/=.66}
      y*=radius;z*=radius
      ny/=radius;nz/=radius
    }
    positions[i]=x;positions[i+1]=y;positions[i+2]=z
    const length=Math.hypot(nx,ny,nz)||1
    normals[i]=nx/length;normals[i+1]=ny/length;normals[i+2]=nz/length
  }
}
