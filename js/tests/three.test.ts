import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, type Object3D } from "three";
import type { Pose } from "../src/minato.ts";
import { trackMesh } from "../src/three.ts";

const material = new MeshBasicMaterial();
let camera: PerspectiveCamera, sign: Mesh<PlaneGeometry>, slot: { pose: Pose; track(pose: Pose): void };
beforeEach(() => {
  camera = new PerspectiveCamera(60, 16 / 9, 0.1, 100);
  camera.position.set(0, 0, 5);
  sign = new Mesh(new PlaneGeometry(4, 2), material);
  slot = { pose: { corners: [], view: [], projection: [] }, track(pose) { this.pose = pose; } };
});
const wall = (x: number, z: number, width = 100) => { const mesh = new Mesh(new BoxGeometry(width, 100, 0.1), material); mesh.position.set(x, 0, z); mesh.updateWorldMatrix(true, false); return mesh; };
const close = (got: ArrayLike<number>, want: readonly number[]) => {
  assert.equal(got.length, want.length);
  want.forEach((v, i) => assert.ok(Math.abs(got[i] - v) < 1e-6, `${Array.from(got).join()} is not ${want.join()}`));
};

describe("trackMesh", () => {
  test("gives the corners in the world, from the top left, clockwise", () => {
    sign.position.set(10, 0, 0);
    trackMesh(slot, sign, camera);
    [[8, 1, 0], [12, 1, 0], [12, -1, 0], [8, -1, 0]].forEach((corner, i) => close(slot.pose.corners[i], corner));
  });

  test("follows a mesh inside a group that moved and turned", () => {
    const group = new Group().add(sign);
    group.position.set(0, 3, 0);
    group.rotation.y = Math.PI / 2;
    trackMesh(slot, sign, camera);
    close(slot.pose.corners[0], [0, 4, 2]);
    close(slot.pose.corners[1], [0, 4, -2]);
  });

  test("gives the camera's matrices", () => {
    trackMesh(slot, sign, camera);
    close(slot.pose.view, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -5, 1]);
    close(slot.pose.projection, camera.projectionMatrix.elements);
  });

  const covered = (...hiddenBy: Object3D[]) => { trackMesh(slot, sign, camera, { hiddenBy }); return slot.pose.covered ?? NaN; };
  test("nothing in front hides nothing", () => assert.equal(covered(), 0));
  test("a wall in front hides all of it", () => assert.equal(covered(wall(0, 2)), 1));
  test("a wall behind it hides nothing", () => assert.equal(covered(wall(0, -2)), 0));
  test("a wall behind the camera hides nothing", () => assert.equal(covered(wall(0, 8)), 0));
  test("a wall across one side hides about half", () => {
    const share = covered(wall(-50.01, 1));
    assert.ok(share >= 0.4 && share <= 0.6, `${share}`);
  });
  test("a wall inside a group is found", () => assert.equal(covered(new Group().add(wall(0, 2))), 1));
});
