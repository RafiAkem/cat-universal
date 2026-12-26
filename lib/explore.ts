// Lets people explore a 3D board: tap a part to select it, zoom in, and drag to turn.
import * as T from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export type Explore = { select: (ref: string | null) => void; mark: (refs: string[]) => void; zoom: (by: number) => void; distance: (d: number) => void; dispose: () => void }
/** Parts are groups directly on the board, with their name in userData.ref. */
export function explore(o: { canvas: HTMLCanvasElement; cam: T.PerspectiveCamera; board: T.Group; ctl: OrbitControls; draw: () => void; onPick: (ref: string | null) => void }): Explore {
  const { canvas, cam, board, ctl, draw } = o, ray = new T.Raycaster(), parts = board.children.filter((c) => c.userData.ref), line = new T.LineBasicMaterial({ color: '#ff8a1f', depthTest: false }), alarm = new T.LineBasicMaterial({ color: '#ff2a1a', depthTest: false })
  let alarms: T.LineSegments[] = [], frame: T.LineSegments | null = null, base = 100, factor = 1, down: [number, number] | null = null
  const at = (x: number, y: number): string | null => {
    const b = canvas.getBoundingClientRect(); ray.setFromCamera(new T.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), cam)
    // The first thing under the pointer counts, so a part hidden behind the board is not picked
    let g: T.Object3D | null = ray.intersectObjects(board.children.filter((c) => !(c instanceof T.LineSegments)), true)[0]?.object ?? null
    while (g && !g.userData.ref) g = g.parent
    return g?.userData.ref ?? null
  }
  // Parts are small, so a near miss counts too, more generously for a finger than for a mouse
  const hit = (e: PointerEvent) => {
    let ref = at(e.clientX, e.clientY)
    for (const r of e.pointerType === 'mouse' ? [6, 11] : [8, 15, 22]) for (let k = 0; k < 8 && !ref; k++) ref = at(e.clientX + r * Math.cos((k * Math.PI) / 4), e.clientY + r * Math.sin((k * Math.PI) / 4))
    return ref
  }
  const look = () => {
    const to = new T.Vector3(); if (frame && factor > 1) { board.updateMatrixWorld(); to.copy(board.localToWorld(frame.position.clone())) }
    const dir = cam.position.clone().sub(ctl.target).normalize(); ctl.target.copy(to); cam.position.copy(to).addScaledVector(dir, base / factor); ctl.update(); draw()
  }
  const press = (e: PointerEvent) => { down = [e.clientX, e.clientY] }
  const release = (e: PointerEvent) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) o.onPick(hit(e)); down = null }
  const hover = (e: PointerEvent) => { if (e.pointerType === 'mouse' && !e.buttons) canvas.style.cursor = at(e.clientX, e.clientY) ? 'pointer' : 'grab' }
  canvas.addEventListener('pointerdown', press); canvas.addEventListener('pointerup', release); canvas.addEventListener('pointermove', hover)
  const drop = () => { if (frame) { board.remove(frame); frame.geometry.dispose(); frame = null } }, calm = () => { for (const a of alarms) { board.remove(a); a.geometry.dispose() } alarms = [] }
  // Measured in board space, so the frame also fits when the board is flipped
  const around = (g: T.Object3D, m: T.LineBasicMaterial, room: number) => {
    const turn = board.rotation.y; board.rotation.y = 0; board.updateMatrixWorld(true); const box = new T.Box3().setFromObject(g).expandByScalar(room), size = box.getSize(new T.Vector3()), solid = new T.BoxGeometry(size.x, size.y, size.z)
    board.rotation.y = turn; const f = new T.LineSegments(new T.EdgesGeometry(solid), m); solid.dispose(); box.getCenter(f.position); f.renderOrder = 9; board.add(f); return f
  }
  return {
    select(ref) {
      drop(); const g = parts.find((p) => p.userData.ref === ref)
      if (g) frame = around(g, line, 0.5)
      look()
    },
    zoom(by) { factor = Math.max(1, Math.min(5, factor * by)); look() },
    distance(d) { base = d; look() },
    mark(refs) { calm(); alarms = parts.filter((p) => refs.includes(p.userData.ref)).flatMap((p) => [around(p, alarm, 0.9), around(p, alarm, 1.2)]); draw() },
    dispose() { drop(); calm(); line.dispose(); alarm.dispose(); canvas.removeEventListener('pointerdown', press); canvas.removeEventListener('pointerup', release); canvas.removeEventListener('pointermove', hover) },
  }
}
