// Raw-WebGL renderer for the whole 3D oral interior: teeth, gums, palate,
// inner cheeks, throat and floor from core/oral3d, composited with the
// parametric tongue (core/tongue3d) in one depth-tested scene so occlusion
// between tongue, teeth and gums is geometrically correct.
import { buildOral3D, type Oral3DConfig } from '../../../core/oral3d';
import { buildTongue, type Tongue3DConfig, type TonguePose } from '../../../core/tongue3d';
import { TONGUE_GL_H, TONGUE_GL_W, TONGUE_ORIGIN_Y, TONGUE_VIEW_H, TONGUE_VIEW_W, type TongueView } from './tongue3dGl';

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
uniform float uGloss, uPapillae, uGroove, uWire, uBright;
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
  // Interior falls off into darkness toward the throat.
  float depth = mix(0.3, 1.0, smoothstep(-1.25, 0.45, vPos.z));
  vec3 rgb = uColor * uBright * (0.42 + 0.68 * diffuse) * (1.0 - 0.18 * midline) * (1.0 + 0.28 * bump);
  gl_FragColor = vec4((rgb + spec * vec3(1.0, 0.95, 0.92)) * depth, 1.0);
}`;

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
    papillae: uniform('uPapillae'), groove: uniform('uGroove'), wire: uniform('uWire'), bright: uniform('uBright'),
  };
  let last = '';

  const drawMesh = (vertices: Float32Array, indices: Uint16Array, color: string, gloss: number, bright: number, papillae: number, groove: number, wire: boolean) => {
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
    draw(oral: Oral3DConfig, tongue: Tongue3DConfig, pose: TonguePose, jawOpen: number, view: TongueView = { yaw: 0, pitch: 0.5 }) {
      const q = (n: number) => Math.round(n * 40);
      const key = JSON.stringify([oral, tongue, q(pose.lift), q(pose.curl), q(pose.blade), q(pose.back), q(pose.protrude), q(jawOpen), view]);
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
        const bright = mesh.kind.startsWith('teeth') ? oral.enamel : 1;
        drawMesh(mesh.vertices, mesh.indices, mesh.color, mesh.gloss, bright, 0, 0, wire);
      }
      const t = buildTongue(tongue, pose);
      drawMesh(t.vertices, t.indices, tongue.color, tongue.gloss, 1, tongue.papillae, tongue.groove, wire);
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
    canvas.width = TONGUE_GL_W;
    canvas.height = TONGUE_GL_H;
    shared = createOralRenderer(canvas);
  }
  return shared;
}
