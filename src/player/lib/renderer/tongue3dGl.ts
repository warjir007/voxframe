// Small raw-WebGL renderer for the parametric tongue (no three.js in the player).
import { buildTongue, type Tongue3DConfig, type TonguePose } from '../../../core/tongue3d';

export const TONGUE_GL_W = 384;
export const TONGUE_GL_H = 288;
/** Model units visible across / down the canvas; y = 0 sits at ORIGIN_Y from the top. */
export const TONGUE_VIEW_W = 2.2;
export const TONGUE_VIEW_H = 1.65;
export const TONGUE_ORIGIN_Y = 0.5;

export interface TongueView { yaw: number; pitch: number; wireframe?: boolean; zoom?: number }
const FRONT: TongueView = { yaw: 0, pitch: 0.5 };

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
  // Debug views zoom out about the middle of the tongue; the stage uses zoom 1.
  vec3 p = turn(aPos - vec3(0.0, 0.0, mix(-0.1, -0.4, step(uZoom, 0.99)))) * uZoom;
  vNormal = turn(aNormal);
  vPos = aPos;
  vUv = aUv;
  float persp = 1.0 / (1.0 - p.z * 0.18);
  gl_Position = vec4(p.x * persp * ${(2 / TONGUE_VIEW_W).toFixed(5)},
    p.y * persp * ${(2 / TONGUE_VIEW_H).toFixed(5)} + ${(1 - 2 * TONGUE_ORIGIN_Y).toFixed(5)}, -p.z * 0.4, 1.0);
}`;

const FRAG = `
precision mediump float;
uniform vec3 uColor;
uniform float uGloss, uPapillae, uGroove, uWire;
varying vec3 vNormal, vPos;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  if (uWire > 0.5) { gl_FragColor = vec4(0.3, 0.95, 0.9, 1.0); return; }
  vec2 cell = vec2(vPos.x, vPos.z) * 26.0;
  float bump = (hash(floor(cell)) - 0.5) * (1.0 - smoothstep(0.15, 0.5, length(fract(cell) - 0.5))) * uPapillae;
  vec3 n = normalize(vNormal + bump * 0.7);
  vec3 light = normalize(vec3(0.15, 0.75, 0.65));
  float diffuse = max(dot(n, light), 0.0);
  float spec = pow(max(dot(n, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 38.0) * uGloss;
  float midline = exp(-pow(vPos.x / 0.05, 2.0)) * uGroove * step(0.0, vNormal.y);
  // The root disappears into the dark of the throat.
  float depth = mix(0.22, 1.0, smoothstep(0.05, 0.7, vUv.x));
  vec3 rgb = uColor * (0.42 + 0.68 * diffuse) * (1.0 - 0.18 * midline) * (1.0 + 0.28 * bump);
  gl_FragColor = vec4((rgb + spec * vec3(1.0, 0.92, 0.92)) * depth, 1.0);
}`;

export function createTongueRenderer(canvas: HTMLCanvasElement) {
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
    papillae: uniform('uPapillae'), groove: uniform('uGroove'), wire: uniform('uWire'),
  };
  let last = '';

  return {
    canvas,
    draw(c: Tongue3DConfig, pose: TonguePose, view: TongueView = FRONT) {
      // Quantised key: identical poses reuse the previous picture.
      const q = (n: number) => Math.round(n * 40);
      const key = JSON.stringify([c, q(pose.lift), q(pose.curl), q(pose.blade), q(pose.back), q(pose.protrude), view]);
      if (key === last || gl.isContextLost()) return;
      last = key;
      const { vertices, indices } = buildTongue(c, pose);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      [[3, 0], [3, 12], [2, 24]].forEach(([size, offset], i) => {
        gl.enableVertexAttribArray(attribs[i]);
        gl.vertexAttribPointer(attribs[i], size, gl.FLOAT, false, 32, offset);
      });
      gl.uniform2f(u.angle, view.yaw, view.pitch);
      gl.uniform1f(u.zoom, view.zoom ?? 1);
      gl.uniform3f(u.color, ...([1, 3, 5].map((i) => parseInt(c.color.slice(i, i + 2), 16) / 255) as [number, number, number]));
      gl.uniform1f(u.gloss, c.gloss);
      gl.uniform1f(u.papillae, c.papillae);
      gl.uniform1f(u.groove, c.groove);
      gl.uniform1f(u.wire, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
      if (view.wireframe) {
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
    },
    dispose() {
      [vbo, ibo, lines].forEach((b) => gl.deleteBuffer(b));
      gl.deleteProgram(program);
    },
  };
}

let shared: ReturnType<typeof createTongueRenderer> | undefined;

/** One context for all stage frames; null when WebGL is unavailable (2D tongue is used). */
export function sharedTongueRenderer() {
  if (shared === undefined) {
    if (typeof document === 'undefined') return (shared = null);
    const canvas = document.createElement('canvas');
    canvas.width = TONGUE_GL_W;
    canvas.height = TONGUE_GL_H;
    shared = createTongueRenderer(canvas);
  }
  return shared;
}
