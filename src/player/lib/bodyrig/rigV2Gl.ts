// WebGL indexed draw for RigV2 contour meshes: one draw call, no per-triangle
// canvas clipping seams. Falls back to null when WebGL is unavailable.
export interface RigV2GlRenderer {
  draw(
    source: TexImageSource, sourceW: number, sourceH: number,
    defCoords: Float32Array, uvs: Float32Array, indices: Uint32Array,
    canvasW: number, canvasH: number
  ): boolean;
  dispose(): void;
}

const VS = `
attribute vec2 aPos; attribute vec2 aUv; varying vec2 vUv;
uniform vec2 uSize;
void main(){ vUv=aUv; gl_Position=vec4(aPos.x/uSize.x*2.0-1.0, 1.0-aPos.y/uSize.y*2.0, 0.0, 1.0); }`;
const FS = `
precision mediump float; varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexSize;
void main(){ gl_FragColor=texture2D(uTex, vUv/uTexSize); }`;

export function createRigV2GlRenderer(canvas: HTMLCanvasElement): RigV2GlRenderer | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh);
    return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VS);
  const fs = compile(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  const aPos = gl.getAttribLocation(prog, 'aPos');
  const aUv = gl.getAttribLocation(prog, 'aUv');
  const uSize = gl.getUniformLocation(prog, 'uSize');
  const uTexSize = gl.getUniformLocation(prog, 'uTexSize');
  const posBuf = gl.createBuffer();
  const uvBuf = gl.createBuffer();
  const idxBuf = gl.createBuffer();
  const tex = gl.createTexture();
  gl.getExtension('OES_element_index_uint');
  return {
    draw(source, sourceW, sourceH, defCoords, uvs, indices, canvasW, canvasH) {
      if (canvas.width !== canvasW) canvas.width = canvasW;
      if (canvas.height !== canvasH) canvas.height = canvasH;
      gl.viewport(0, 0, canvasW, canvasH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniform2f(uSize, canvasW, canvasH);
      gl.uniform2f(uTexSize, sourceW, sourceH);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, defCoords, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(aUv);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0);
      return gl.getError() === gl.NO_ERROR;
    },
    dispose() {
      gl.deleteBuffer(posBuf); gl.deleteBuffer(uvBuf);
      gl.deleteBuffer(idxBuf); gl.deleteTexture(tex); gl.deleteProgram(prog);
    },
  };
}
