import * as T from 'three'
import { noise } from './crucible'

// Object coordinates are in thousandths of a tile. Keep the relief attached
// to each articulated mesh and attenuate frequencies finer than a pixel.
const surfaces: Record<string, string> = {
  Cathedral: `
    // Pulse the violet windows without lighting the stone and bone around them.
    float violet = diffuseColor.b - max(diffuseColor.g, .68*diffuseColor.r);
    totalEmissiveRadiance *= smoothstep(.012,.105,violet);
  `,
  Tombstone: `
    float rock = grain(.021*p+.16*stain);
    float fault = abs(grain(.011*p+.08*stain+.018*fleck+.008*grit)-.51);
    float fissure = (1.-smoothstep(.001,.012,fault))*smoothstep(.28,.53,rock);
    float lip = (1.-smoothstep(.005,.022,abs(fault-.019)))*smoothstep(.44,.72,rock);
    float chips = smoothstep(.64,.82,.41*grit+.37*fleck+.22*stain);
    diffuseColor.rgb *= .26+.63*rock+.48*fleck+.4*grit;
    diffuseColor.rgb *= 1.-detail*(.94*fissure-.76*lip);
    diffuseColor.rgb += vec3(.41,.24,.12)*chips*detail;
    relief = .59*fleck+.41*grit+.7*rock-1.1*fissure+.32*lip-.81*chips;
    polish = .68+.18*fleck-.37*chips;
  `,
  Membrane: `
    float vein = abs(grain(p*.035 + .12*fleck)-.51);
    float web = 1.-smoothstep(.003,.036,vein);
    float scuff = smoothstep(.63,.84,.45*fleck+.55*stain);
    diffuseColor.rgb *= .79+.59*stain+.29*grit;
    diffuseColor.rgb += vec3(.12,.038,.026)*detail*(web*.51+scuff*.86);
    relief = .62*web+.51*fleck+.37*grit;
    polish = .54+.12*stain;
  `,
  Basalt: `
    float trim = smoothstep(.04,.13,diffuseColor.r-diffuseColor.g);
    vec3 coursing = p + .83*(stain-.5)+.53*(grit-.5);
    float row = floor(coursing.y/17.);
    vec3 face = abs(cross(dFdx(p),dFdy(p)));
    float x = face.x>face.z ? coursing.z : coursing.x;
    float bed = abs(fract(coursing.y/17.+.5)-.5)*17.;
    float joint = abs(fract(x/34.+.5*row+.5)-.5)*34.;
    float seam = min(bed,joint);
    float mortar = (1.-smoothstep(.1,1.45,seam))*(1.-trim);
    float rim = smoothstep(.75,1.5,seam)*(1.-smoothstep(1.5,2.4,seam));
    float chip = smoothstep(.65,.81,.45*fleck+.35*grit+.2*stain);
    diffuseColor.rgb *= .54 + .69*stain + .32*grit;
    diffuseColor.rgb *= 1. - detail*(mortar*.76 - rim*.31);
    diffuseColor.rgb += vec3(.53,.26,.11)*chip*detail;
    relief = .63*fleck+.27*grit-.76*mortar-.44*chip;
    polish = mix(.74,.3,trim);
  `,
  SoulGlass: `
    // Red and green carry coordinates inside each individual window.
    vec2 pane = (diffuseColor.rg-vec2(.29,.01))/vec2(.25,.095);
    float x = pane.x + .085*(stain-.5);
    float y = pane.y;
    float fire = exp(-5.*x*x-4.8*y) + exp(-74.*x*x-14.*abs(y-.08))*3.;
    if(diffuseColor.b>.9) fire = 2.;
    diffuseColor.rgb = vec3(.016,.003,.028);
    totalEmissiveRadiance *= (.035+fire)*(.58+.76*stain);
    totalEmissiveRadiance += vec3(.35,.08,.47)*smoothstep(1.,3.,fire);
  `,
  Fossil: `
    // The sculpt carries baked occlusion in the vertex colours. Collect
    // patina in the sockets and joints, leaving exposed ridges pale.
    float exposed = smoothstep(.33,.9,diffuseColor.r);
    float ivory = grain(p*.024+.16*stain);
    vec3 tint = mix(vec3(.92,.78,.63),vec3(1.02,1.12,1.28),exposed);
    diffuseColor.rgb *= tint * (.88+.21*ivory+.12*(stain-.5));
    float split = abs(grain(p*.014+.058*stain+.012*fleck)-.5);
    float width = max(.006,.45*fwidth(split));
    float veins = smoothstep(.5,.71,ivory);
    float crack = (1.-smoothstep(0.,width+.006,split)) * (.006/width)*veins;
    float fine = 1.-smoothstep(1.,4.,footprint);
    float pore = smoothstep(.67,.89,.67*fleck+.33*grit);
    diffuseColor.rgb *= 1.-detail*(.56*crack+.39*pore*fine+.13*(.5-fleck));
    relief = .24*stain+.17*fleck+.088*grit-.51*pore-.38*veins*(1.-smoothstep(0.,.011,split));
    polish = .65-.18*exposed+.08*(ivory-.5);
  `,
  Enamel: `
    float flutes = grain(p*vec3(.43,.038,.43)+.12*stain);
    diffuseColor.rgb *= vec3(1.04,1.13,1.29) * (1.+detail*.16*(flutes-.5));
    relief = .14*flutes+.035*grit;
    polish = .29+.11*stain;
  `,
  Horn: `
    float ridge = grain(p*vec3(.3,.38,.032)+stain*.35);
    float striation = grain(p*vec3(.048,.064,.52)+ridge*.23);
    diffuseColor.rgb *= .5+1.1*ridge+.68*striation;
    diffuseColor.rgb += vec3(.14,.066,.029)*smoothstep(.55,.77,ridge*.6+striation*.4);
    relief = .68*ridge+.68*striation+.25*grit;
    polish = .31+.37*ridge;
  `,
  Antique: `
    float brass = smoothstep(.078,.19,diffuseColor.r-diffuseColor.g);
    float lines = grain(vec3(p.x+.25*p.z,p.y+.08*p.x,p.z)*vec3(.05,.85,.072));
    float scratch = smoothstep(.69,.84,lines)*smoothstep(.43,.71,fleck);
    float wear = smoothstep(.59,.73,.37*stain+.43*fleck+.2*grit);
    diffuseColor.rgb *= .48+stain*.61+.56*grit;
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.72,.4,.18),(.49*wear+.68*scratch)*detail);
    diffuseColor.rgb += vec3(.07,.026,.012)*smoothstep(.58,.82,stain)*(1.-brass);
    relief = .44*fleck+.28*grit-.74*scratch-.32*wear;
    polish = clamp(.45+.24*(stain-.5)-.23*wear,.21,.62);
  `,
}

export function finishUndead(material: T.MeshStandardMaterial, dissolve?: T.IUniform<number>) {
  // A single painted atlas covers all the moving parts of a miniature.
  if (material.map) {
    material.map.anisotropy = 8
    material.bumpMap = material.map
    material.bumpScale = .65
    material.color.setScalar(1.35)
    if (!dissolve) return
  }
  material.customProgramCacheKey = () => 'undead-' + material.name + (dissolve ? '-dissolve' : '')
  material.onBeforeCompile = (shader) => {
    const header = 'varying vec3 fossilPosition;\n'
    shader.vertexShader = header + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nfossilPosition = position * 1000.;',
    )
    if (dissolve) {
      shader.uniforms.dissolve = dissolve
      shader.fragmentShader = 'uniform float dissolve;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float boundary = p.y + 65.*(stain-.5) + 18.*(fleck-.5) - dissolve;
         if (boundary < 0.) discard;
         outgoingLight += vec3(.65,.055,1.) * (2.2*exp(-boundary*.13)+.33*exp(-boundary*.028));
         #include <opaque_fragment>`,
      )
    }
    shader.fragmentShader = header + noise + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 p = fossilPosition;
        float footprint = length(fwidth(p));
        float detail = 1.-smoothstep(2.,10.,footprint);
        float stain = grain(p*.071);
        float fleck = grain(p*.26);
        float grit = grain(p*.91);
        float relief = 0., polish = roughness;
        ${surfaces[material.name] ?? ''}
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, polish, detail);
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 dx = dFdx(-vViewPosition)*1000., dy = dFdy(-vViewPosition)*1000.;
        vec3 tx = cross(dy,normal), ty = cross(normal,dx);
        float det = dot(dx,tx);
        vec3 slope = (tx*dFdx(relief)+ty*dFdy(relief))*sign(det)/max(.08,abs(det));
        normal = normalize(normal - detail * slope);
      `)
  }
}
