// Slots for Three.js: fills in a slot's numbers from a mesh and a camera.
//
//   import { trackMesh } from "minato/three";
//   renderer.render(scene, camera);
//   trackMesh(slot, billboard, camera, { hiddenBy: [walls, crates] });
//
// The mesh is a PlaneGeometry, whose front is where its image is.

import { Raycaster, Vector3 } from "three";

const EDGES = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]];
const GRID = [-0.4, -0.2, 0, 0.2, 0.4];
const CHECK_MS = 100;      // looking for what hides it costs more than the rest, so it is not done every frame
const ray = new Raycaster();
const eye = new Vector3();
const at = new Vector3();
const seen = new Vector3();
const checks = new WeakMap();

export function trackMesh(slot, mesh, camera, { hiddenBy = [] } = {}) {
  mesh.updateWorldMatrix(true, false);
  camera.updateWorldMatrix(true, false);
  const { width, height } = mesh.geometry.parameters;
  const point = (x, y) => at.set(x * width, y * height, 0).applyMatrix4(mesh.matrixWorld);

  let check = checks.get(mesh);
  const time = performance.now();
  if (!check || time - check.time > CHECK_MS) {
    check = { time, covered: hiddenShare(point, camera, hiddenBy) };
    checks.set(mesh, check);
  }
  slot.track({
    corners: EDGES.map(([x, y]) => point(x, y).toArray()),
    view: camera.matrixWorldInverse.elements,
    projection: camera.projectionMatrix.elements,
    covered: check.covered,
  });
}

// The share of the slot's on-screen points that something stands in front of.
function hiddenShare(point, camera, hiddenBy) {
  if (hiddenBy.length === 0) return 0;
  camera.getWorldPosition(eye);
  let inView = 0;
  let hidden = 0;
  for (const x of GRID) {
    for (const y of GRID) {
      const target = point(x, y);
      seen.copy(target).project(camera);
      if (Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1 || Math.abs(seen.z) > 1) continue;
      inView++;
      const distance = eye.distanceTo(target);
      ray.set(eye, target.clone().sub(eye).normalize());
      ray.near = camera.near;
      ray.far = distance - 0.01;
      if (ray.intersectObjects(hiddenBy, true).length > 0) hidden++;
    }
  }
  return inView === 0 ? 0 : hidden / inView;
}
