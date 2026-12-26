import * as T from 'three'
import { noise } from './crucible.ts'

const smooth = T.MathUtils.smootherstep
export const cairnHeight = 0.86

// Time in seconds since a visual event. Gameplay decides when the barrier expires.
export function cairnPose(rising: number, impact = -1, decay = -1) {
  const rise = smooth(rising, 0, 1.1)
  const dissolve = smooth(decay, 0, 1.2)
  const flash = smooth(impact, 0, .09) * (1 - smooth(impact, .13, .76))
  const eyes = smooth(impact, .06, .27) * (1 - smooth(impact, .38, 1.14))
  const smoke = smooth(impact, .02, .25) * (1 - smooth(impact, .25, 1.18))
  return { rise, dissolve, flash, eyes, smoke }
}

// The mesh is centered on the tile with its foot at y = 0. Sample the actual
// surface so that a shot from any direction stops at the first skull it hits.
export function cairnContact(body: T.Mesh, from: T.Vector3, center: T.Vector3) {
  body.updateWorldMatrix(true, false)
  const ray = new T.Raycaster(from, center.clone().sub(from).normalize())
  return ray.intersectObject(body, false)[0]?.point ?? center.clone()
}

export function fitCairn(body: T.Mesh) {
  const geometry = body.geometry
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  const center = box.getCenter(new T.Vector3())
  const factor = cairnHeight / (box.max.y - box.min.y)
  geometry.translate(-center.x, -box.min.y, -center.z)
  geometry.scale(factor, factor, factor)
  body.castShadow = body.receiveShadow = true
}

// Use the same erosion boundary for the lit surface and the shadow map.
export function cairnSurface(body: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>) {
  const cutoff = { value: 1.2 }
  const flash = { value: 0 }
  const eyes = { value: 0 }
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  body.customDepthMaterial = depth
  body.material.addEventListener('dispose', () => depth.dispose())
  if (body.material.map) body.material.map.anisotropy = 12
  for (const material of [depth, body.material]) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { cutoff, flash, eyes })
      shader.vertexShader = 'varying vec3 vRock;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvRock = position;',
      )
      shader.fragmentShader = `
        varying vec3 vRock;
        uniform float cutoff, flash, eyes;
        ${noise}
      ` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        float edge = cutoff - vRock.y - .1*hash(floor(vRock*44.)) - .05*hash(floor(vRock*191.));
        if (edge < 0.) discard;
      `).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 c = diffuseColor.rgb;
        float gem = smoothstep(.013,.11,c.b-max(c.g,.78*c.r));
        float socket = (1.-smoothstep(.002,.055,max(c.r,max(c.g,c.b)))) * (1.-gem);
        // Work in thousandths of a tile. Fade the relief as it becomes subpixel.
        vec3 p = vRock * 1000.;
        float footprint = length(fwidth(p));
        float detail = 1.-smoothstep(2.,8.,footprint);
        float fine = 1.-smoothstep(.9,3.6,footprint);
        float fleck = grain(p*.36);
        float grit = grain(p*.93);
        float pore = smoothstep(.66,.88,.6*fleck+.4*grit);
        float ivory = (1.-gem) * smoothstep(.014,.17,c.r);
        float seam = abs(grain(p*.032+.082*fleck+.014*grit)-.5);
        float line = (1.-smoothstep(.002,.028,seam)) * smoothstep(.47,.72,grain(p*.059));
        float pits = .53*pore+.64*line+.14*(.5-grit);
        diffuseColor.rgb *= mix(vec3(1.),vec3(1.13,1.08,1.02),ivory);
        diffuseColor.rgb *= 1.-ivory*fine*pits;
        // Preserve smooth skull contours and catch the light on planar crystal cuts.
        vec3 dx = dFdx(-vViewPosition)*1000., dy = dFdy(-vViewPosition)*1000.;
        vec3 facet = normalize(cross(dx,dy));
        vec3 tx = cross(dy,normal), ty = cross(normal,dx);
        float det = dot(dx,tx);
        float relief = .94*sqrt(c.r) + ivory*(.135*fleck-.36*pits)*fine;
        vec3 slope = (tx*dFdx(relief)+ty*dFdy(relief))*sign(det)/max(.12,abs(det));
        normal = normalize(mix(normal,facet,.66*gem*detail) - detail*slope);
        roughnessFactor = mix(.64-.1*ivory,.23,gem);
      `).replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float tip = smoothstep(.48,.78,vRock.y);
        float vein = (1.-smoothstep(.002,.032,seam))*fine;
        float inner = (.1 + tip*.35) * (.24 + 1.9*c.b + .68*vein);
        totalEmissiveRadiance += vec3(.31,.046,.65)*gem*(inner + flash*(1.2+2.*c.b));
        totalEmissiveRadiance += vec3(.48,.092,1.15)*socket*socket*eyes;
        totalEmissiveRadiance += vec3(.52,.14,.8)*(1.-smoothstep(.0,.024,edge));
      `)
    }
  }
  return (pose: ReturnType<typeof cairnPose>) => {
    body.visible = pose.rise > 0 && pose.dissolve < 1
    body.position.y = -.005 - (1 - pose.rise) * cairnHeight
    body.rotation.y = (pose.rise - 1) * 1.3
    cutoff.value = 1.05 * (1 - pose.dissolve)
    flash.value = pose.flash
    eyes.value = pose.eyes
  }
}
