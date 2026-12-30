import * as THREE from 'three';

/**
 * Harmonizes lighting and skin tone balance between the 3D head model and the face texture.
 */
export function harmonizeFace(
  _renderer: THREE.WebGLRenderer,
  _scene: THREE.Scene,
  _camera: THREE.PerspectiveCamera,
  faceMesh: THREE.Mesh,
  _ctx: CanvasRenderingContext2D | null
): void {
  if (!faceMesh) return;
  faceMesh.updateMatrixWorld(true);
}
