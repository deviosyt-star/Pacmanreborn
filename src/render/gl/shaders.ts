export const MAX_LIGHTS = 5;

const HEADER = '#version 300 es\nprecision highp float;\n';

const LIGHTING = `
uniform vec3 u_eye;
uniform vec3 u_ambient;
uniform vec3 u_sunDir;
uniform vec3 u_sunCol;
uniform vec4 u_lightPos[${MAX_LIGHTS}];
uniform vec3 u_lightCol[${MAX_LIGHTS}];
vec3 lighting(vec3 pos, vec3 n) {
  vec3 l = u_ambient + u_sunCol * max(dot(n, u_sunDir), 0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    vec3 d = u_lightPos[i].xyz - pos;
    float dist = length(d);
    float att = clamp(1.0 - dist / max(u_lightPos[i].w, 0.001), 0.0, 1.0);
    att *= att;
    l += u_lightCol[i] * att * max(dot(n, d / max(dist, 0.001)) * 0.75 + 0.25, 0.0);
  }
  return l;
}
`;

const SPOTLIGHT = `
uniform vec4 u_spotlight;
float spotlightFactor(vec2 xz) {
  if (u_spotlight.w <= 0.0) return 1.0;
  float d = length(xz - u_spotlight.xy);
  return 1.0 - smoothstep(u_spotlight.z, u_spotlight.w, d);
}
`;

export const LIT_VS =
  HEADER +
  `
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec2 a_aux;
layout(location=3) in vec4 i_m0;
layout(location=4) in vec4 i_m1;
layout(location=5) in vec4 i_m2;
layout(location=6) in vec4 i_m3;
layout(location=7) in vec4 i_color;
layout(location=8) in vec4 i_params;
uniform mat4 u_vp;
uniform float u_time;
out vec3 v_world;
out vec3 v_nrm;
out vec3 v_local;
out vec2 v_aux;
out vec4 v_color;
out vec4 v_params;
void main() {
  vec3 p = a_pos;
  if (i_params.x > 2.5 && i_params.x < 3.5) {
    float spd = i_params.z > 0.0 ? i_params.z : 11.0;
    p.y += a_aux.x * 0.08 * sin(a_aux.y * 3.0 + u_time * spd + i_params.y);
  } else if (i_params.x > 3.5 && i_params.x < 4.5) {
    float spd = i_params.z > 0.0 ? i_params.z : 12.0;
    float amp = i_params.w > 0.0 ? i_params.w : 0.26;
    float flap = sin(u_time * spd + i_params.y) * amp;
    p.y += a_aux.x * flap;
    p.x -= a_aux.x * abs(flap) * 0.24;
  } else if (i_params.x > 4.5 && i_params.x < 5.5) {
    float spd = i_params.z > 0.0 ? i_params.z : 11.0;
    float wag = sin(u_time * spd + i_params.y) * (i_params.w > 0.0 ? i_params.w : 0.24);
    p.z += a_aux.x * a_aux.x * wag;
    p.y += a_aux.x * 0.1 * cos(u_time * spd * 0.8);
  } else if (i_params.x > 6.5 && i_params.x < 7.5) {
    float spd = i_params.z > 0.0 ? i_params.z : 9.5;
    float amp = i_params.w > 0.0 ? i_params.w : 0.28;
    float phase = u_time * spd - a_aux.x * 1.35 + i_params.y;
    float wave = sin(phase);
    p.y += a_aux.x * wave * amp + pow(max(a_aux.x, 0.0), 1.35) * 0.07 * cos(phase);
    p.z += sign(p.z) * a_aux.x * 0.055 * cos(phase);
    p.x -= a_aux.x * max(0.0, -wave) * amp * 0.28;
  } else if (i_params.x > 7.5 && i_params.x < 8.5) {
    float spd = i_params.z > 0.0 ? i_params.z : 11.5;
    float amp = i_params.w > 0.0 ? i_params.w : 0.2;
    float phase = u_time * spd - a_aux.x * 2.4 + i_params.y;
    float sway = sin(phase);
    float lift = cos(phase * 0.85);
    p.z += a_aux.x * sway * amp;
    p.y += a_aux.x * lift * amp * 0.65;
  } else if (i_params.x > 9.5) {
    float bend = max(0.0, a_aux.y);
    float sw = sin(u_time * 12.0 + i_params.y) * 0.04 * bend;
    p.z += sw;
    p.x += cos(u_time * 10.5 + i_params.y) * 0.03 * bend;
  }
  mat4 model = mat4(i_m0, i_m1, i_m2, i_m3);
  vec4 w = model * vec4(p, 1.0);
  v_world = w.xyz;
  v_nrm = mat3(model) * a_nrm;
  v_local = a_pos;
  v_aux = a_aux;
  v_color = i_color;
  v_params = i_params;
  gl_Position = u_vp * w;
}`;

export const LIT_FS =
  HEADER +
  LIGHTING +
  SPOTLIGHT +
  `
uniform float u_time;
uniform float u_fright;
uniform float u_flash;
uniform float u_intro;
uniform float u_mazeH;
uniform float u_beaconDim;
uniform vec3 u_mapColor;
in vec3 v_world;
in vec3 v_nrm;
in vec3 v_local;
in vec2 v_aux;
in vec4 v_color;
in vec4 v_params;
out vec4 o;
vec3 steepMapShimmer(vec3 pos, float t, vec3 mapCol) {
  vec3 darkCol  = mapCol * 0.34;
  vec3 midCol   = mapCol;
  vec3 lightCol = mix(mapCol, vec3(1.0), 0.56);
  float w = 0.5 + 0.5 * sin(t * 6.0 + pos.x * 0.36 + pos.z * 0.44);
  float s = clamp((w - 0.5) * 2.4 + 0.5, 0.0, 1.0);
  return s < 0.5 ? mix(darkCol, midCol, s * 2.0) : mix(midCol, lightCol, (s - 0.5) * 2.0);
}
void main() {
  float kind = v_params.x;
  vec3 n = normalize(v_nrm);
  if (!gl_FrontFacing) n = -n;
  vec3 base = v_color.rgb;
  float emis = v_color.a;
  vec3 V = normalize(u_eye - v_world);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  vec3 shim = steepMapShimmer(v_world, u_time, u_mapColor);
  float scan = exp(-pow((v_world.z / max(u_mazeH, 1.0) - u_intro) * 9.0, 2.0)) * step(-0.5, u_intro);
  vec3 col;
  if (kind > 0.5 && kind < 1.5) {
    vec3 wallBase = mix(base, shim, u_fright);
    if (v_aux.y < -0.5) {
      vec3 an = abs(n);
      float halfS = max(u_mazeH * 0.5, 1.0);
      vec2 surf = an.z > 0.5 ? v_world.xy + halfS : (an.x > 0.5 ? v_world.zy + halfS : v_world.xz + halfS);
      vec2 gf = abs(fract(surf) - 0.5);
      float tileLine = smoothstep(0.455, 0.5, max(gf.x, gf.y));
      vec2 cf = abs(fract(surf / max(u_mazeH / 3.0, 1.0)) - 0.5);
      float cellLine = smoothstep(0.47, 0.5, max(cf.x, cf.y));
      float edgeDist = min(min(surf.x, u_mazeH - surf.x), min(surf.y, u_mazeH - surf.y));
      float edgeGlow = 1.0 - smoothstep(0.0, 0.45, edgeDist);
      vec3 gridCol = mix(vec3(0.04, 0.10, 0.28), u_mapColor * 0.42, 0.82);
      vec3 baseFloor = vec3(0.012, 0.022, 0.068) + gridCol * tileLine * 0.72 + mix(u_mapColor, vec3(1.0), 0.35) * (cellLine * 0.22 + edgeGlow * 0.25);
      col = baseFloor * (lighting(v_world, n) * 0.65 + 0.55);
      col += shim * u_fright * (0.04 + 0.14 * tileLine);
      col = mix(col, col + vec3(0.28), u_flash * 0.5);
    } else if (v_aux.y > 1.5) {
      col = vec3(1.0, 0.58, 0.92) * (1.25 + 0.3 * sin(u_time * 4.5));
    } else if (v_aux.y > 0.5) {
      vec3 rimCol = clamp(wallBase * 1.65 + 0.08, 0.0, 1.0);
      vec3 sweepTint = mix(mix(u_mapColor, vec3(1.0), 0.65), shim * 1.15, u_fright);
      col = mix(rimCol, max(sweepTint, vec3(u_flash)), max(u_flash, scan * 0.58)) * (1.26 + 0.06 * u_fright) * u_beaconDim;
    } else {
      float isTop = step(1.5, v_aux.x);
      float t = clamp(v_aux.x, 0.0, 1.0);
      vec3 side = mix(wallBase * vec3(0.08, 0.09, 0.16), wallBase * 0.72, smoothstep(0.0, 1.0, t));
      vec3 top = wallBase * (0.26 + 0.10 * u_fright);
      vec3 c = mix(side, top, isTop);
      col = c * lighting(v_world, n) * (0.95 + 0.15 * u_fright) + wallBase * (0.06 + 0.10 * u_fright) * pow(t, 2.5) * (1.0 - isTop) * u_beaconDim;
      col = mix(col, vec3(0.85), u_flash * 0.55);
    }
  } else if (kind > 1.5 && kind < 2.5) {
    float ang = atan(v_local.z, v_local.x);
    if (abs(ang) < v_params.y) discard;
    if (v_params.z > 0.5 && v_params.z < 1.5) {
      float pulse = 0.5 + 0.5 * sin(u_time * 8.5);
      vec3 molten = mix(vec3(0.55, 0.02, 0.08), vec3(1.0, 0.42, 0.12), smoothstep(-0.35, 0.45, v_local.y));
      vec3 bodyCol = mix(base, molten, 0.55);
      if (gl_FrontFacing) {
        col = bodyCol * lighting(v_world, n) * 0.85 + bodyCol * (emis + 0.12 * pulse) + vec3(1.0, 0.48, 0.12) * fres * (0.75 + 0.35 * pulse);
      } else {
        col = vec3(1.0, 0.32, 0.04) * (0.65 + 0.35 * pulse);
      }
    } else if (v_params.z > 3.5) {
      float sheen = pow(max(dot(reflect(-V, n), normalize(vec3(-0.5, 0.8, 0.3))), 0.0), 14.0);
      vec3 iron = mix(vec3(0.07, 0.09, 0.13), vec3(0.32, 0.38, 0.48), smoothstep(-0.3, 0.55, v_local.y));
      if (gl_FrontFacing) {
        col = iron * (lighting(v_world, n) * 1.15 + 0.12) + vec3(0.75, 0.86, 1.0) * (sheen * 0.55 + fres * 0.38) + vec3(1.0, 0.36, 0.08) * emis * 0.25;
      } else {
        col = vec3(1.0, 0.42, 0.1) * (0.7 + 0.25 * sin(u_time * 9.0));
      }
    } else if (v_params.z > 2.5) {
      float pulse = 0.5 + 0.5 * sin(u_time * 9.0 + v_local.y * 7.0 - v_local.x * 4.5);
      vec3 deepSapphire = vec3(0.05, 0.3, 0.84);
      vec3 elecCyan = vec3(0.24, 0.86, 1.0);
      vec3 iceCore = vec3(0.92, 0.99, 1.0);
      vec3 flameBody = mix(deepSapphire, elecCyan, smoothstep(-0.32, 0.38, v_local.y + pulse * 0.16));
      flameBody = mix(flameBody, iceCore, 0.22 * pulse);
      if (gl_FrontFacing) {
        col = flameBody * lighting(v_world, n) * 0.72 + flameBody * (emis + 0.34 + 0.14 * pulse) + vec3(0.55, 0.95, 1.0) * fres * (0.95 + 0.35 * pulse);
      } else {
        col = vec3(0.75, 0.96, 1.0) * (0.85 + 0.3 * pulse);
      }
    } else if (v_params.z > 1.5) {
      float shine = 0.5 + 0.5 * sin(u_time * 5.5);
      if (gl_FrontFacing) {
        col = base * lighting(v_world, n) * 0.88 + base * (emis + 0.16) + vec3(1.0, 0.96, 0.72) * fres * (0.85 + 0.25 * shine);
      } else {
        col = vec3(1.0, 0.86, 0.42) * 0.82;
      }
    } else if (gl_FrontFacing) {
      col = base * lighting(v_world, n) * 0.9 + base * emis + vec3(1.0, 0.92, 0.55) * fres * 0.4;
    } else {
      col = vec3(0.62, 0.22, 0.03) * (0.55 + 0.45 * lighting(v_world, n));
    }
  } else if (kind > 2.5 && kind < 3.5) {
    col = base * lighting(v_world, n) * 0.62 + base * emis + base * fres * 0.5;
  } else if (kind > 9.5) {
    if (v_aux.x > 1.5) {
      float flick = 0.8 + 0.2 * sin(u_time * 22.0);
      col = vec3(1.0, 0.56, 0.14) * (1.45 * flick) + vec3(1.0, 0.95, 0.65) * 0.65;
    } else if (v_aux.x > 0.5) {
      vec3 rope = mix(vec3(0.45, 0.28, 0.15), vec3(0.95, 0.52, 0.16), pow(clamp(v_aux.y, 0.0, 1.0), 1.8));
      col = rope * (lighting(v_world, n) * 0.9 + 0.2) + vec3(1.0, 0.38, 0.08) * pow(clamp(v_aux.y, 0.0, 1.0), 2.5) * 0.85;
    } else {
      vec3 capCol = vec3(0.32, 0.38, 0.48);
      col = capCol * (lighting(v_world, n) * 1.15 + 0.14) + vec3(0.75, 0.84, 1.0) * fres * 0.45;
    }
  } else if (kind > 8.5) {
    if (v_aux.x > 2.5) {
      float flick = 0.85 + 0.15 * sin(u_time * 12.0);
      col = base * (emis * 1.15 * flick + 0.35);
    } else {
      vec3 matCol = v_aux.x < 0.5
        ? vec3(0.922, 0.918, 0.894)
        : v_aux.x < 1.5
          ? vec3(0.471, 0.357, 0.290)
          : vec3(0.780, 0.824, 0.808);
      vec3 lit = lighting(v_world, n);
      float rimBounce = v_aux.x < 0.5 ? 0.28 : 0.14;
      col = matCol * lit * (0.78 + 0.32 * u_beaconDim) + matCol * (0.16 * u_beaconDim) + base * fres * rimBounce * emis;
      col = mix(col, vec3(0.92), u_flash * 0.4);
    }
  } else if (kind > 7.5 && kind < 8.5) {
    float flicker = 0.5 + 0.5 * sin(u_time * 15.0 - v_aux.x * 5.5);
    vec3 outerCol = mix(vec3(0.06, 0.4, 0.92), vec3(0.28, 0.92, 1.0), smoothstep(0.0, 0.85, v_aux.x));
    vec3 coreCol = mix(vec3(0.55, 0.96, 1.0), vec3(1.0, 1.0, 1.0), 0.65 + 0.35 * flicker);
    vec3 plumeCol = v_aux.y > 0.5 ? coreCol : outerCol;
    col = plumeCol * (emis + 0.35 + 0.25 * flicker) + vec3(0.75, 0.97, 1.0) * fres * 0.8;
  } else if (kind > 6.5) {
    if (v_aux.y > 1.5) {
      vec3 pinion = vec3(1.0, 0.88, 0.42);
      col = pinion * lighting(v_world, n) * 0.72 + pinion * (emis + 0.45) + vec3(1.0, 0.96, 0.78) * fres * 0.7;
    } else if (v_aux.y < -0.1) {
      vec3 covert = vec3(1.0, 0.99, 0.95);
      col = covert * lighting(v_world, n) * 0.84 + covert * (emis + 0.22) + vec3(1.0, 0.94, 0.68) * fres * 0.58;
    } else {
      float tipT = clamp(v_aux.y, 0.0, 1.0);
      vec3 feather = mix(vec3(1.0, 0.98, 0.93), vec3(1.0, 0.85, 0.46), smoothstep(0.32, 0.95, tipT));
      vec3 sheen = mix(vec3(0.76, 0.94, 1.0), vec3(1.0, 0.91, 0.58), tipT);
      col = feather * lighting(v_world, n) * 0.82 + feather * (emis + 0.14 + 0.14 * tipT) + sheen * fres * 0.68;
    }
  } else if (kind > 5.5) {
    vec3 tip = mix(base, vec3(1.0, 0.55, 0.14), smoothstep(0.4, 1.0, v_aux.x));
    col = tip * lighting(v_world, n) * 0.72 + tip * (emis + v_aux.x * 0.45) + tip * fres * 0.45;
  } else {
    col = base * lighting(v_world, n) * 0.78 + base * emis + base * fres * 0.45;
  }
  if (kind > 1.5 && kind < 8.5 && (kind < 2.5 || kind > 3.5)) {
    vec3 frightEntityTint = mix(vec3(1.0), mix(u_mapColor, vec3(1.0), 0.45) * 1.15, 0.55);
    col = mix(col, col * frightEntityTint, u_fright * 0.45);
  }
  col = mix(vec3(0.0078, 0.0118, 0.0588), col, spotlightFactor(v_world.xz));
  o = vec4(col, 1.0);
}`;

export const FLOOR_VS =
  HEADER +
  `
layout(location=0) in vec3 a_pos;
uniform mat4 u_vp;
uniform vec4 u_rect;
out vec3 v_world;
void main() {
  vec3 w = vec3(u_rect.x + a_pos.x * u_rect.z, 0.0, u_rect.y + a_pos.z * u_rect.w);
  v_world = w;
  gl_Position = u_vp * vec4(w, 1.0);
}`;

export const FLOOR_FS =
  HEADER +
  LIGHTING +
  SPOTLIGHT +
  `
uniform float u_time;
uniform float u_fright;
uniform float u_flash;
uniform float u_intro;
uniform float u_beaconDim;
uniform vec3 u_mapColor;
uniform float u_slidePhase;
in vec3 v_world;
out vec4 o;
uniform vec2 u_maze;
vec3 steepMapShimmer(vec3 pos, float t, vec3 mapCol) {
  vec3 darkCol  = mapCol * 0.34;
  vec3 midCol   = mapCol;
  vec3 lightCol = mix(mapCol, vec3(1.0), 0.56);
  float w = 0.5 + 0.5 * sin(t * 6.0 + pos.x * 0.36 + pos.z * 0.44);
  float s = clamp((w - 0.5) * 2.4 + 0.5, 0.0, 1.0);
  return s < 0.5 ? mix(darkCol, midCol, s * 2.0) : mix(midCol, lightCol, (s - 0.5) * 2.0);
}
void main() {
  vec2 f = abs(fract(v_world.xz) - 0.5);
  vec2 outside = max(max(-v_world.xz, v_world.xz - u_maze), 0.0);
  float fade = 1.0 - smoothstep(0.0, 3.0, length(outside));
  float line = smoothstep(0.455, 0.5, max(f.x, f.y)) * fade;
  vec3 shim = steepMapShimmer(v_world, u_time, u_mapColor);
  vec3 gridCol = mix(vec3(0.035, 0.08, 0.24), u_mapColor * 0.26, 0.75);
  vec3 base = vec3(0.012, 0.02, 0.06) + gridCol * line * 0.78;
  // Diagonal volumetric light sliding across the floor in active map color (or subtle steep shimmer during fright)
  vec2 uv = v_world.xz / max(u_maze, vec2(1.0));
  float diag = uv.x * 0.78 + uv.y * 0.22;
  float beamPos = -0.35 + u_slidePhase * 1.7;
  float beam = exp(-pow((diag - beamPos) * mix(4.8, 6.4, u_fright), 2.0));
  vec3 slideTint = mix(u_mapColor, shim * 0.85, u_fright);
  base += slideTint * beam * (0.09 + 0.38 * line) * (0.35 + 0.65 * fade);
  // Permanent top-to-bottom light sweep in active map color
  float sweep = exp(-pow((uv.y - u_intro) * mix(8.5, 10.5, u_fright), 2.0)) * step(-0.5, u_intro);
  vec3 sweepTint = mix(mix(u_mapColor, vec3(1.0), 0.35), shim * 0.9, u_fright);
  base += sweepTint * sweep * (0.18 + 0.68 * line) * fade;
  base *= u_beaconDim;
  vec3 glow = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    float dist = length(u_lightPos[i].xz - v_world.xz);
    float att = clamp(1.0 - dist / max(u_lightPos[i].w, 0.001), 0.0, 1.0);
    glow += u_lightCol[i] * att * att * (0.55 + 1.25 * line);
  }
  vec3 col = base + glow * 0.52;
  col += shim * u_fright * (0.04 + 0.14 * line);
  col = mix(col, col + vec3(0.28), u_flash * 0.5);
  col = mix(vec3(0.0078, 0.0118, 0.0588), col, spotlightFactor(v_world.xz));
  o = vec4(col, 1.0);
}`;

export const DECAL_VS =
  HEADER +
  `
layout(location=0) in vec3 a_pos;
layout(location=1) in vec4 i_c;
layout(location=2) in vec4 i_u;
layout(location=3) in vec4 i_v;
layout(location=4) in vec4 i_color;
layout(location=5) in vec2 i_p;
uniform mat4 u_vp;
out vec2 v_local;
out vec4 v_color;
out vec3 v_p;
out vec2 v_worldXZ;
void main() {
  v_local = a_pos.xz;
  v_color = i_color;
  v_p = vec3(i_p, i_u.w);
  vec3 w = i_c.xyz + i_u.xyz * (a_pos.x * i_c.w) + i_v.xyz * (a_pos.z * i_c.w);
  v_worldXZ = w.xz;
  gl_Position = u_vp * vec4(w, 1.0);
}`;

export const DECAL_FS =
  HEADER +
  SPOTLIGHT +
  `
in vec2 v_local;
in vec4 v_color;
in vec3 v_p;
in vec2 v_worldXZ;
out vec4 o;
void main() {
  float d = length(v_local);
  if (d >= 1.0) discard;
  float a;
  if (v_p.z > 1.5) {
    float c = cos(v_p.x);
    float s = sin(v_p.x);
    vec2 p = vec2(v_local.x * c - v_local.y * s, v_local.x * s + v_local.y * c);
    float flareX = exp(-abs(p.y) * 9.5) * (1.0 - smoothstep(0.0, 1.0, abs(p.x)));
    float flareY = exp(-abs(p.x) * 9.5) * (1.0 - smoothstep(0.0, 1.0, abs(p.y)));
    float core = exp(-d * 5.2);
    a = clamp(max(flareX, flareY) * 0.95 + core * 0.85, 0.0, 1.0) * smoothstep(1.0, 0.72, d);
  } else if (v_p.z < 0.5) {
    a = smoothstep(1.0, 0.15, d);
  } else {
    a = 1.0 - smoothstep(0.0, max(v_p.y, 0.001), abs(d - v_p.x));
  }
  a *= v_color.a * spotlightFactor(v_worldXZ);
  o = vec4(v_color.rgb * a, a);
}`;

export const POINT_VS =
  HEADER +
  `
layout(location=0) in vec3 a_pos;
layout(location=1) in float a_size;
layout(location=2) in vec4 a_color;
uniform mat4 u_vp;
uniform float u_pxPerUnit;
uniform float u_maxPoint;
out vec4 v_color;
out vec2 v_worldXZ;
void main() {
  vec4 c = u_vp * vec4(a_pos, 1.0);
  gl_Position = c;
  gl_PointSize = clamp(a_size * u_pxPerUnit / max(c.w, 0.1), 1.0, u_maxPoint);
  v_color = a_color;
  v_worldXZ = a_pos.xz;
}`;

export const POINT_FS =
  HEADER +
  SPOTLIGHT +
  `
in vec4 v_color;
in vec2 v_worldXZ;
out vec4 o;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d >= 1.0) discard;
  float a = (1.0 - d * d) * v_color.a * spotlightFactor(v_worldXZ);
  o = vec4(v_color.rgb * a, a);
}`;

export const POST_VS =
  HEADER +
  `
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const BRIGHT_FS =
  HEADER +
  `
uniform sampler2D u_tex;
in vec2 v_uv;
out vec4 o;
void main() {
  vec3 c = texture(u_tex, v_uv).rgb;
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(0.75, 1.0, l);
  o = vec4(c * k, 1.0);
}`;

export const BLUR_FS =
  HEADER +
  `
uniform sampler2D u_tex;
uniform vec2 u_dir;
in vec2 v_uv;
out vec4 o;
void main() {
  vec3 c = texture(u_tex, v_uv).rgb * 0.2270270270;
  c += texture(u_tex, v_uv + u_dir * 1.3846153846).rgb * 0.3162162162;
  c += texture(u_tex, v_uv - u_dir * 1.3846153846).rgb * 0.3162162162;
  c += texture(u_tex, v_uv + u_dir * 3.2307692308).rgb * 0.0702702703;
  c += texture(u_tex, v_uv - u_dir * 3.2307692308).rgb * 0.0702702703;
  o = vec4(c, 1.0);
}`;

export const COMPOSITE_FS =
  HEADER +
  `
uniform sampler2D u_scene;
uniform sampler2D u_bloom;
uniform float u_bloomAmt;
uniform float u_vigExtra;
in vec2 v_uv;
out vec4 o;
void main() {
  vec3 c = texture(u_scene, v_uv).rgb + texture(u_bloom, v_uv).rgb * u_bloomAmt;
  float vig = 1.0 - (0.36 + u_vigExtra) * smoothstep(0.45 - u_vigExtra * 0.22, 1.05, length(v_uv - 0.5) * 1.35);
  o = vec4(c * max(vig, 0.0), 1.0);
}`;
