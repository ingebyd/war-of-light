import * as T from 'three'

// The atlas already contains rust, chipped paint and contact shadows.
// Isolate red lacquer in linear RGB so brass, tusks and bare steel stay warm.
export function scrapPaint(material: T.MeshStandardMaterial, heat?: T.IUniform<number>) {
  if (material.map) material.map.anisotropy = 8
  material.metalness = 0.23
  material.roughness = 0.58
  material.onBeforeCompile = (shader) => {
    shader.uniforms.gateHeat = heat ?? { value: 0 }
    shader.vertexShader =
      'varying vec3 platePosition;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nplatePosition=position;')
    shader.fragmentShader =
      'varying vec3 platePosition; uniform float gateHeat;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          vec3 paint=diffuseColor.rgb;
          float enamel=smoothstep(.52,.77,1.-paint.g/max(paint.r,.002))*smoothstep(.015,.08,paint.r);
          #ifdef BLUE_PLATES
            vec3 blue=vec3(paint.b*.64,paint.g*.50+paint.r*.40,paint.r*1.66);
            paint=mix(paint,blue,enamel);
          #else
            paint.r*=1.+enamel*.31;
          #endif
          diffuseColor.rgb=paint*1.17;
          `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
          vec3 delta=(platePosition-vec3(39.,136.,-260.))/vec3(162.,151.,100.);
          outgoingLight+=vec3(1.,.18,.009)*.67*gateHeat*exp(-dot(delta,delta));
          #include <opaque_fragment>
          `,
        )
  }
}
