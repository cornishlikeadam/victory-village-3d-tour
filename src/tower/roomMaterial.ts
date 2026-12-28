// The look of a baked room inside the building: a normal lit material whose
// colour, roughness and soft shade come from the vertices, with three extras
// worked out per room copy: is its floor the one being visited, has that floor
// been cleared out of the way, and is it a stand-in rather than a real model.
import * as THREE from 'three';

export interface TowerUniforms {
  /** Eased floor position; 2 means the third floor is open. */
  uRide: { value: number };
  /** 0 = whole building shown evenly, 1 = one floor open. */
  uFocus: { value: number };
  /** Strength of the light left on inside the rooms. */
  uGlow: { value: number };
}

const VERTEX_HEAD = `
attribute vec4 tone;
attribute float rough;
attribute vec2 aRoom; // floor index, then 0 = real model, 1 = stand-in, 2 = estimate not checked yet
varying vec4 vTone;
varying float vRough;
varying vec2 vRoom;
#include <common>`;

const FRAGMENT_HEAD = `
uniform float uRide;
uniform float uFocus;
uniform float uGlow;
varying vec4 vTone;
varying float vRough;
varying vec2 vRoom;
#include <common>
float roomNoise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

const SHARED = `
float above = vRoom.x - uRide;
float cleared = uFocus * smoothstep(0.15, 0.85, above);
float beside = uFocus * smoothstep(0.3, 1.0, abs(above));
float standIn = step(0.5, vRoom.y) * step(vRoom.y, 1.5);
float unchecked = step(1.5, vRoom.y);`;

export function makeRoomMaterial(part: 'solid' | 'walls', uniforms: TowerUniforms): THREE.MeshStandardMaterial {
  const walls = part === 'walls';
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, transparent: walls, depthWrite: !walls, side: THREE.FrontSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX_HEAD)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTone = vec4(pow(tone.rgb, vec3(2.2)), tone.a);
        vRough = max(rough, 0.12);
        vRoom = aRoom;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_HEAD)
      .replace('#include <color_fragment>', `
        ${SHARED}
        ${walls ? '' : 'if (cleared > roomNoise(gl_FragCoord.xy)) discard;'}
        vec3 paint = mix(vTone.rgb, vec3(0.34, 0.42, 0.47) * (0.55 + 0.6 * dot(vTone.rgb, vec3(0.3333))), standIn);
        paint = mix(paint, vec3(0.80, 0.07, 0.04) * (0.35 + 0.75 * dot(vTone.rgb, vec3(0.3333))), unchecked * 0.82);
        diffuseColor.rgb = paint;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;')
      .replace('#include <aomap_fragment>', `
        float open = vTone.a * vTone.a;
        reflectedLight.indirectDiffuse *= open;
        reflectedLight.indirectSpecular *= open;
        reflectedLight.directDiffuse *= 0.35 + 0.65 * vTone.a;`)
      .replace('#include <opaque_fragment>', `
        vec3 lamp = vec3(1.0, 0.83, 0.62) * uGlow * mix(1.0, 0.55, standIn);
        outgoingLight += diffuseColor.rgb * lamp * open;
        outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.30, 0.36, 0.44), beside);
        ${walls ? `
        float edge = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
        diffuseColor.a = mix(0.30, 0.72, edge) * (1.0 - cleared) * mix(1.0, 0.6, standIn);
        if (diffuseColor.a < 0.01) discard;` : ''}
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `tower-room-${part}`;
  return material;
}
