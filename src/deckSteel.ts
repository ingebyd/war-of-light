import * as T from 'three'
import { noise } from './crucible'
import { half, mat } from './shapes'

// The painted foundry background stays fixed to the screen. Approximate the
// overhead skylights and the hot rim in world space so reflections travel with
// the view without reflecting any of the board or the UI back into the plates.
export function deckSteel(map: T.Texture) {
  const steel = mat(0xdbe1e7, 0.8, 0.42, { map, vertexColors: true, bumpMap: map, bumpScale: 0.0012 })
  steel.onBeforeCompile = (s) => {
    const shared = 'varying vec2 deck; varying vec2 brush;\n'
    s.vertexShader =
      shared +
      'attribute vec2 rolling;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      deck=position.xz;
      brush=rolling;
    `,
      )
    s.fragmentShader =
      shared +
      noise +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec3 sampleSteel=texture2D(map,vMapUv,-.45).rgb;
        vec3 soft=texture2D(map,vMapUv,1.65).rgb;
        vec3 rolled=max(vec3(.018),sampleSteel+.62*(sampleSteel-soft));
        vec2 plate=abs(fract(deck)-.5);
        float dist=.5-max(plate.x,plate.y);
        float bevel=1.-smoothstep(.018,.029,dist);
        float oxide=1.-smoothstep(.015,.085,dist);
        float scratches=clamp(.5+5.*(rolled.g-soft.g),0.,1.);
        diffuseColor.rgb*=mix(vec3(.125,.147,.175),rolled,.66);
        diffuseColor.rgb*=1.-.43*oxide;
        diffuseColor.rgb+=oxide*vec3(.025,.008,.002);
        // Corrosion creeps inward from the frame across the outer plates.
        // Board coordinates keep it continuous across independently rolled tiles.
        vec2 margin=vec2(${half.toFixed(1)})-abs(deck);
        float border=min(margin.x,margin.y);
        float rust=0.;
        float detail=1.-smoothstep(.004,.019,length(fwidth(deck)));
        if (border<.65) {
          vec3 p=vec3(deck,3.71);
          float stain=grain(p*4.3);
          float fleck=grain(p*27.);
          float pit=mix(scratches,grain(p*124.),detail);
          float corner=1.-smoothstep(.08,.68,max(margin.x,margin.y));
          float depth=.31*stain+.18*fleck+.16*pit+.14*corner+.07*oxide-border;
          rust=smoothstep(.08,.26,depth)*(1.-smoothstep(.48,.65,border));
          vec3 scale=mix(vec3(.055,.014,.006),vec3(.36,.096,.018),smoothstep(.28,.86,.6*fleck+.4*pit));
          diffuseColor.rgb=mix(diffuseColor.rgb,scale*(.69+.61*scratches),rust);
        }
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.335,.31),bevel*.68);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(.47-.12*scratches+.11*oxide-.16*bevel,.29,.56);
        roughnessFactor=mix(roughnessFactor,.86,rust);
      `,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `
        #include <metalnessmap_fragment>
        metalnessFactor*=1.-.9*rust;
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 eye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        vec3 r=reflect(-eye,n);
        vec2 crossGrain=vec2(-brush.y,brush.x);
        float angle=dot(r.xz,crossGrain);
        float along=dot(r.xz,brush);
        float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),4.);
        float broad=exp(-pow(abs(3.4*(along+.19*r.y)),2.));
        float slit=exp(-pow(abs(13.*(along-.071*r.y)),2.));
        float sky=.45+.44*smoothstep(.05,1.,r.y);
        float reflection=(.56*broad+.32*slit)*(.38+.62*abs(angle));
        vec3 lighting=vec3(.66,.78,.97)*(sky+reflection*(.66+.72*scratches));
        float fire=smoothstep(.20,.56,1.-r.y)*smoothstep(2.5,5.2,max(abs(deck.x),abs(deck.y)));
        lighting+=vec3(1.,.293,.046)*fire*(.21+.49*abs(angle));
        float rim=bevel*smoothstep(.22,.92,n.y)*(.19+.56*scratches);
        vec3 response=diffuseColor.rgb*lighting*(.7+.49*fresnel);
        outgoingLight+=(1.-.8*rust)*(response+rim*vec3(.52,.47,.41));
        outgoingLight*=smoothstep(.11,.76,n.y);
        #include <opaque_fragment>
      `,
        )
  }
  return steel
}

// Flush fasteners share one lathed profile and one draw call. A recessed
// washer leaves a dark hairline around the machined head.
export function fastenPlates(root: T.Group, size: number) {
  const section = [
    [0.029, -0.003, 0.14],
    [0.027, 0.001, 0.42],
    [0.022, 0.002, 0.55],
    [0.021, 0.0006, 0.07],
    [0.018, 0.0006, 0.06],
    [0.015, 0.0048, 0.93],
    [0.012, 0.0052, 0.81],
    [0.006, 0.0052, 0.65],
    [0.005, 0.002, 0.09],
    [0, 0.002, 0.08],
  ]
  const profile = section.map(([r, y]) => new T.Vector2(r, y))
  const geo = new T.LatheGeometry(profile, 12)
  const count = geo.attributes.position.count
  const colors = new T.BufferAttribute(new Float32Array(count * 3), 3)
  for (let i = 0; i < count; i++) {
    const level = section[i % section.length][2]
    colors.setXYZ(i, level, level * 0.92, level * 0.83)
  }
  geo.setAttribute('color', colors)
  const bolts = new T.InstancedMesh(geo, mat(0xa9a7a0, 0.38, 0.43, { vertexColors: true }), size * size * 4)
  let k = 0
  const placement = new T.Matrix4()
  for (let x = 0; x < size; x++)
    for (let z = 0; z < size; z++)
      for (const dx of [-0.432, 0.432])
        for (const dz of [-0.432, 0.432])
          bolts.setMatrixAt(
            k++,
            placement.makeTranslation(x + 0.5 - size / 2 + dx, 0, z + 0.5 - size / 2 + dz),
          )
  bolts.receiveShadow = true
  root.add(bolts)
}
