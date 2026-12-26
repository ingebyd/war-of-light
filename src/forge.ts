import * as T from 'three'
import { noise } from './crucible.ts'
import { scrapPaint } from './scrapPaint.ts'

// Each plate carries a local UV and physical size, so the bare-steel border
// stays the same width on a roof panel and a narrow retaining strap.
export function foundryMetal(material: T.MeshStandardMaterial, heat?: T.IUniform<number>) {
  if (material.name === 'ScrapPaint') return scrapPaint(material, heat)
  material.metalness = 0.31
  material.roughness = 0.48
  material.onBeforeCompile = (shader) => {
    shader.uniforms.forgeHeat = heat ?? { value: -1 }
    const vars = 'varying vec3 forgeP; varying vec4 sheet; varying float visibility;\n'
    shader.vertexShader =
      vars +
      'attribute vec4 _wear; attribute float _ao;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      forgeP=position;
      sheet=_wear;
      visibility=_ao;
    `,
      )
    shader.fragmentShader =
      vars +
      'uniform float forgeHeat;\n' +
      noise +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec3 p=forgeP;
        vec3 pigment=diffuseColor.rgb;
        float enamel=smoothstep(.13,.24,pigment.r-3.7*pigment.g);
        float bone=smoothstep(.65,.86,pigment.r)*smoothstep(.4,.55,pigment.g);
        float bronze=smoothstep(.12,.22,pigment.r)*smoothstep(.036,.096,pigment.g-pigment.b)*(1.-bone)*(1.-enamel);
        #ifdef BLUE_PLATES
          float redPaint=smoothstep(.06,.17,pigment.r-4.0*pigment.g);
          pigment=mix(pigment,vec3(.028,.265,1.14)*pigment.r,redPaint);
        #endif
        float zoom=1.-smoothstep(3.,11.,length(fwidth(p)));
        float soot=grain(p*.013);
        float stain=grain(p*.041);
        float nick=grain(p*.156);
        float grit=grain(p*.465);
        float runoff=grain(p*vec3(.19,.014,.19));
        float pits=.32*stain+.29*nick+.23*grit+.16*runoff;
        vec2 width=sheet.zw*510.;
        vec2 bounds=min(sheet.xy,1.-sheet.xy)*width;
        float hasEdge=step(1.,width.x);
        float rim=min(bounds.x,bounds.y);
        float lip=hasEdge*(1.-smoothstep(.6,2.3,rim));
        float edgeZone=hasEdge*(1.-smoothstep(.4,10.,rim));
        float scar=pits+.12*edgeZone+.045*lip;
        float chipped=smoothstep(.635,.69,scar)*zoom;
        float polish=smoothstep(.66,.79,scar+.12*lip);
        float darkRust=smoothstep(.55,.666,scar)*(1.-polish);
        float access=.14+.93*smoothstep(.03,.94,visibility);
        vec3 iron=vec3(.161,.15,.139)*(.55+.85*stain);
        vec3 patina=mix(vec3(.087,.025,.009),vec3(.4,.107,.018),nick);
        vec3 albedo=pigment*vec3(1.13,1.04,.98);
        albedo*=.55+.67*soot+.24*runoff+.24*(grit-.5)*zoom;
        albedo=mix(albedo,patina,darkRust*mix(.88,.56,enamel));
        albedo=mix(albedo,iron,chipped*(.58+.38*enamel));
        albedo=mix(albedo,vec3(.35,.316,.27),polish*.69);
        float ash=smoothstep(525.,947.,p.y)*smoothstep(58.,121.,p.x);
        albedo*=1.-ash*.6;
        // Hairline longitudinal fissures on ivory and worn diagonal paint.
        float fib=grain(vec3((abs(p.x)+.00185*(p.y-218.)*(p.y-218.))*.24,p.y*.019,p.z*.22));
        float fissure=smoothstep(.69,.82,fib+.12*(nick-.5));
        vec3 ivory=vec3(.96,.671,.406)*(.63+.29*stain+.16*grit-.66*fissure);
        diffuseColor.rgb=mix(albedo,ivory,bone);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(.39+.11*enamel+.28*darkRust+.18*(grit-.5)-.14*polish+.14*bone,.19,.93);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
        vec3 a=cross(dy,normal),b=cross(normal,dx);
        float det=dot(dx,a);
        float h=(.34*nick+.21*grit+.43*stain-.68*chipped-.54*lip-.47*bone*fissure)*.00106*zoom;
        vec3 slope=a*dFdx(h)+b*dFdy(h);
        normal=normalize(normal+sign(det)*slope/max(abs(det),1.e-8));
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 eyeDir=normalize(vViewPosition);
        vec3 refl=transformDirectionByInverseViewMatrix(reflect(-eyeDir,normal),viewMatrix);
        vec3 worldN=transformDirectionByInverseViewMatrix(normal,viewMatrix);
        float sky=smoothstep(-.18,.18,refl.y);
        float grazing=pow(1.-max(0.,dot(eyeDir,normal)),3.);
        vec3 reflection=mix(vec3(.042,.036,.031),vec3(.21,.241,.29),sky);
        reflection+=vec3(.7,.72,.76)*exp(-abs(refl.y+.24)*13.);
        reflection+=vec3(2.5,1.75,1.25)*pow(max(0.,dot(refl,normalize(vec3(.58,.66,.47)))),31.);
        reflection*=mix(vec3(1.),vec3(1.24,.68,.34),bronze);
        float gloss=.115+.21*bronze+.47*grazing+.46*polish+.31*lip;
        gloss*=(1.-.81*darkRust)*(1.-.63*enamel*(1.-chipped))*(1.-.89*bone);
        float rimSun=max(0.,dot(worldN,normalize(vec3(.42,.79,.61))));
        outgoingLight=(outgoingLight*vec3(1.14,1.025,.95)+diffuseColor.rgb*rimSun*vec3(.57,.36,.22)+reflection*gloss)*access;
        outgoingLight+=vec3(.48,.32,.2)*lip*(.21+.75*nick)*access;
        if(forgeHeat>=0.) {
        vec3 delta=(p-vec3(0.,123.,-387.))/vec3(170.,158.,74.);
        outgoingLight+=vec3(1.,.18,.009)*(.13+.38*forgeHeat)*exp(-dot(delta,delta));
        float hotBand=exp(-abs(p.y-701.)*.059)*(1.-smoothstep(145.,189.,max(abs(p.x+124.),abs(p.z+10.))));
        outgoingLight+=vec3(.51,.086,.004)*hotBand*(.41+forgeHeat);
        }
        #include <opaque_fragment>
      `,
        )
  }
}
