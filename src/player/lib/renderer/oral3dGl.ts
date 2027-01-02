// Raw-WebGL renderer for the whole 3D oral interior: teeth, gums, palate,
// inner cheeks, throat and floor from core/oral3d, composited with the
// parametric tongue (core/tongue3d) in one depth-tested scene so occlusion
// between tongue, teeth and gums is geometrically correct.
import { buildOral3D, oralJawTransform, type Oral3DConfig } from '../../../core/oral3d';
import { buildTongue, type Tongue3DConfig, type TonguePose } from '../../../core/tongue3d';
import { TONGUE_ORIGIN_Y, TONGUE_VIEW_H, TONGUE_VIEW_W, type TongueView } from './tongue3dGl';

const VERT = `
attribute vec3 aPos, aNormal;
attribute vec2 aUv;
uniform vec2 uAngle;
uniform float uZoom;
varying vec3 vNormal, vPos;
varying vec2 vUv;
vec3 turn(vec3 p) {
  float cy = cos(uAngle.x), sy = sin(uAngle.x), cp = cos(uAngle.y), sp = sin(uAngle.y);
  p = vec3(cy * p.x + sy * p.z, p.y, -sy * p.x + cy * p.z);
  return vec3(p.x, cp * p.y - sp * p.z, sp * p.y + cp * p.z);
}
void main() {
  vec3 p = turn(aPos - vec3(0.0, 0.0, mix(-0.4, -0.1, smoothstep(0.85, 1.0, uZoom)))) * uZoom;
  vNormal = turn(aNormal);
  vPos = aPos;
  vUv = aUv;
  float persp = 1.0 / (1.0 - p.z * 0.18);
  gl_Position = vec4(p.x * persp * ${(2 / TONGUE_VIEW_W).toFixed(5)},
    p.y * persp * ${(2 / TONGUE_VIEW_H).toFixed(5)} + ${(1 - 2 * TONGUE_ORIGIN_Y).toFixed(5)}, -p.z * 0.4, 1.0);
}`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 uColor;
uniform float uGloss, uPapillae, uGroove, uWire, uBright, uMat;
varying vec3 vNormal, vPos;
varying vec2 vUv;
float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 19.19);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  if (uWire > 0.5) { gl_FragColor = vec4(0.3, 0.95, 0.9, 1.0); return; }
  vec3 n = normalize(vNormal);
  if (n.z < 0.0) n = -n; // two-sided lighting
  vec3 base = uColor * uBright;
  float grain = noise(vUv * vec2(48.0, 36.0));
  float specPow = 40.0, specAmt = uGloss;
  if (uMat < 1.5) {
    // Enamel: warm at the neck, translucent blue-grey at the edge, dark fissures.
    bool top = vUv.x > 1.5;
    base *= mix(vec3(0.99, 0.95, 0.86), vec3(1.03), smoothstep(0.0, 0.45, vUv.y));
    if (top) base *= 1.0 - 0.32 * clamp(vUv.x - 2.0, 0.0, 1.0);
    else {
      base = mix(base, vec3(0.74, 0.77, 0.82) * uBright, 0.42 * smoothstep(0.78, 0.98, vUv.y));
      base *= 1.0 - 0.24 * smoothstep(0.7, 1.0, abs(vUv.x));
    }
    base *= 0.97 + 0.06 * grain;
    float cervical = 1.0 - smoothstep(0.04, 0.34, vUv.y);
    base *= mix(vec3(1.0), vec3(0.91, 0.81, 0.74), cervical);
    specPow = mix(52.0, 92.0, smoothstep(0.1, 0.8, vUv.y));
    specAmt *= (top ? 0.62 : 0.92) * (1.0 - 0.45 * cervical);
  } else if (uMat < 2.5) {
    // Gingiva: redder free margin, stippled coral attached gum, darker mucosa.
    float d = abs(vUv.y - 0.5);
    base *= mix(vec3(0.99, 0.82, 0.84), vec3(1.08, 1.04, 1.0), smoothstep(0.02, 0.12, d));
    base *= mix(vec3(1.0), vec3(0.8, 0.56, 0.6), smoothstep(0.26, 0.44, d));
    base *= 0.96 + 0.08 * noise(vUv * vec2(185.0, 49.0));
    specAmt *= 0.65 + 0.45 * smoothstep(0.12, 0.32, d);
  } else if (uMat < 3.5) {
    base *= 0.9 + 0.2 * grain;
  } else {
    vec2 cell = vUv * vec2(52.0, 96.0);
    float dorsal = smoothstep(0.0, 0.45, sin(vUv.y * 6.2831853));
    vec2 delta = fract(cell) - 0.5;
    float bump = (0.4 + 0.6 * hash(floor(cell))) * (1.0 - smoothstep(0.08, 0.48, length(delta))) * uPapillae * dorsal;
    n = normalize(n + vec3(delta.y, delta.x, 0.0) * bump * 0.24);
    base *= 1.0 + 0.25 * bump + 0.1 * (grain - 0.5);
    float mid = vPos.x / 0.045;
    base *= 1.0 - 0.2 * exp(-mid * mid) * uGroove * dorsal;
    specPow = 56.0 + 32.0 * grain;
    specAmt *= 1.0 - 0.36 * bump;
  }
  vec3 key = normalize(vec3(0.2, 0.6, 0.77)), fill = normalize(vec3(-0.6, 0.05, 0.8));
  float wrap = uMat < 1.5 ? 0.2 : 0.4;
  float diffuse = clamp((dot(n, key) + wrap) / (1.0 + wrap), 0.0, 1.0) * 0.72 + max(dot(n, fill), 0.0) * 0.2;
  float spec = pow(max(dot(n, normalize(key + vec3(0.0, 0.0, 1.0))), 0.0), specPow) * specAmt
    + pow(max(dot(n, normalize(fill + vec3(0.0, 0.0, 1.0))), 0.0), specPow * 2.0) * specAmt * 0.4;
  // Light dies off toward the throat, into the buccal corridors and under the upper lip.
  float occ = mix(0.12, 1.0, smoothstep(-1.1, 0.35, vPos.z))
    * (1.0 - 0.34 * smoothstep(0.42, 0.95, abs(vPos.x)))
    * (1.0 - 0.3 * smoothstep(0.4, 0.75, vPos.y));
  vec3 rgb = base * (0.34 + 0.78 * diffuse);
  gl_FragColor = vec4((rgb + spec * vec3(1.0, 0.96, 0.93)) * occ, 1.0);
}`;

export const ORAL_GL_W = 640;
export const ORAL_GL_H = 480;

const hex = (color: string): [number, number, number] =>
  [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255) as [number, number, number];

export function createOralRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: true });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  const vbo = gl.createBuffer(), ibo = gl.createBuffer(), lines = gl.createBuffer();
  const attribs = ['aPos', 'aNormal', 'aUv'].map((n) => gl.getAttribLocation(program, n));
  const uniform = (n: string) => gl.getUniformLocation(program, n);
  const u = {
    angle: uniform('uAngle'), zoom: uniform('uZoom'), color: uniform('uColor'), gloss: uniform('uGloss'),
    papillae: uniform('uPapillae'), groove: uniform('uGroove'), wire: uniform('uWire'), bright: uniform('uBright'), mat: uniform('uMat'),
  };
  let last = '';

  const drawMesh = (vertices: Float32Array, indices: Uint16Array, color: string, gloss: number, bright: number, papillae: number, groove: number, wire: boolean, mat: number) => {
    gl.uniform1f(u.mat, mat);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    [[3, 0], [3, 12], [2, 24]].forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(attribs[i]);
      gl.vertexAttribPointer(attribs[i], size, gl.FLOAT, false, 32, offset);
    });
    gl.uniform3f(u.color, ...hex(color));
    gl.uniform1f(u.gloss, gloss);
    gl.uniform1f(u.bright, bright);
    gl.uniform1f(u.papillae, papillae);
    gl.uniform1f(u.groove, groove);
    gl.uniform1f(u.wire, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    if (wire) {
      const edges = new Uint16Array(indices.length * 2);
      for (let t = 0; t < indices.length; t += 3) {
        const [a, b, d] = [indices[t], indices[t + 1], indices[t + 2]];
        edges.set([a, b, b, d, d, a], t * 2);
      }
      gl.uniform1f(u.wire, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lines);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, edges, gl.DYNAMIC_DRAW);
      gl.drawElements(gl.LINES, edges.length, gl.UNSIGNED_SHORT, 0);
    }
  };

  return {
    canvas,
    draw(oral: Oral3DConfig, tongue: Tongue3DConfig, pose: TonguePose, jawOpen: number, view: TongueView & { hideTongue?: boolean } = { yaw: 0, pitch: 0.5 }) {
      const jaw = Math.max(0, Math.min(1.5, jawOpen));
      const key = JSON.stringify([oral, tongue, pose, jaw, view, canvas.width, canvas.height]);
      if (key === last || gl.isContextLost()) return;
      last = key;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(program);
      gl.uniform2f(u.angle, view.yaw, view.pitch);
      gl.uniform1f(u.zoom, view.zoom ?? 1);
      const wire = Boolean(view.wireframe);
      for (const mesh of buildOral3D(oral, jawOpen)) {
        // Side views are cutaways: hide the cheek between the camera and the teeth.
        if (mesh.kind === 'cheek' && Math.abs(view.yaw) > 0.5 && mesh.vertices[0] * Math.sin(view.yaw) < 0) continue;
        const bright = mesh.kind.startsWith('teeth') ? oral.enamel : 1;
        const mat = mesh.kind.startsWith('teeth') ? 1 : mesh.kind.startsWith('gum') ? 2 : 3;
        drawMesh(mesh.vertices, mesh.indices, mesh.color, mesh.gloss, bright, 0, 0, wire, mat);
      }
      if (view.hideTongue) return;
      // Fit the tongue inside the lower arch and let it ride the mandible; a
      // raised tip stays up toward the palate.
      const lift = Math.max(0, Math.min(1, Math.max(pose.lift, pose.curl + tongue.curl)));
      const t = buildTongue({ ...tongue, width: tongue.width * 0.78 * oral.archWidth }, pose,
        (s, pos, start, end) => {
          const u = Math.max(0, (s - 0.55) / 0.45);
          const follow = jaw * (1 - 0.7 * u * u * (3 - 2 * u) * lift);
          const origin = oralJawTransform([0, -0.1, pos[start + 2]], follow);
          const cos = Math.cos(follow * 0.3), sin = Math.sin(follow * 0.3);
          for (let i = start; i < end; i += 3) {
            const y = pos[i + 1];
            pos[i + 1] = origin[1] + y * cos;
            pos[i + 2] = origin[2] + y * sin;
          }
        });
      drawMesh(t.vertices, t.indices, tongue.color, tongue.gloss, 1, tongue.papillae, tongue.groove, wire, 4);
    },
    dispose() {
      [vbo, ibo, lines].forEach((b) => gl.deleteBuffer(b));
      gl.deleteProgram(program);
    },
  };
}

let shared: ReturnType<typeof createOralRenderer> | undefined;

/** One context for all stage frames; null when WebGL is unavailable (2D oral is used). */
export function sharedOralRenderer() {
  if (shared === undefined) {
    if (typeof document === 'undefined') return (shared = null);
    const canvas = document.createElement('canvas');
    canvas.width = ORAL_GL_W;
    canvas.height = ORAL_GL_H;
    shared = createOralRenderer(canvas);
  }
  return shared;
}
