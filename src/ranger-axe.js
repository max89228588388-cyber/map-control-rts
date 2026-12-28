// Shared between instanced tools in the game and the animated glTF.
import {BoxGeometry,CylinderGeometry} from 'three'

export function choppingAxe(tool){
  return [
    tool('axe haft',new CylinderGeometry(.022,.028,.83,9).translate(0,.27,0),0x996238,.04),
    tool('axe eye',new BoxGeometry(.09,.118,.13).translate(0,.61,-.017),0x464849,.56),
    tool('axe bevel',new CylinderGeometry(.13,.045,.161,7).scale(.19,1,1).rotateX(Math.PI/2).translate(0,.605,.121),0x80858b,.65),
    tool('axe edge',new BoxGeometry(.014,.253,.021).translate(0,.605,.197),0xd3d9db,.71)
  ]
}
