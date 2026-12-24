// Seven phones floating in front of a slatted studio wall, soft neon behind them. Each phone runs one job of the app and swipes between two screens.
// data: { screens: [{ value, note }] } in the order of SCREENS
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, PointLight, Points, PointsMaterial, RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import { clamp, noise, normalsOf, paint, pixels, rnd } from './stage.js';

const W = 1.16; const H = 2.4; const D = 0.12; const PW = 360; const PH = 760; const FONT = '"Plus Jakarta Sans Variable", "Be Vietnam Pro", sans-serif';
/** Column, height, size, tilt, and the body colour of each phone. */
const PLACE = [
  [-2.9, 1.55, 1, 0.2, '#3b3552'], [-2.55, -1.32, 0.96, 0.24, '#c9b8a6'], [-1.18, 0.62, 1.06, 0.1, '#e9e3f4'], [-0.72, -2.15, 0.94, 0.12, '#4a6a78'],
  [0.86, 1.72, 0.98, -0.04, '#d9a9b4'], [1.05, -0.98, 1.12, -0.08, '#26222f'], [2.72, 0.2, 1.3, -0.2, '#6b4cae'],
];
const rounded = (w, h, r) => { const s = new Shape(); const x = w / 2; const y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s; };
const flat = (w, h, r) => { const g = new ShapeGeometry(rounded(w, h, r), 10); const p = g.attributes.position; const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / w + 0.5; uv[i * 2 + 1] = p.getY(i) / h + 0.5; } g.setAttribute('uv', new BufferAttribute(uv, 2)); return g; };

/* ---------- what each screen shows ---------- */
const ink = '#231b38'; const soft = '#6f6684';
const text = (g, s, x, y, size, color = ink, weight = 600, align = 'left', max = 312) => { g.fillStyle = color; g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.fillText(s, x, y, max); };
const pill = (g, x, y, w, h, r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const line = (g, x, y, w, color = '#ddd6ea', h = 10) => pill(g, x, y, w, h, h / 2, color);
const car = (g, x, y, k, color) => { g.save(); g.translate(x, y); g.scale(k, k); g.fillStyle = color; g.beginPath(); g.moveTo(4, 62); g.quadraticCurveTo(6, 40, 40, 36); g.lineTo(76, 12); g.quadraticCurveTo(120, 2, 158, 14); g.lineTo(190, 36); g.quadraticCurveTo(222, 40, 224, 62); g.lineTo(218, 74); g.lineTo(8, 74); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(56, 36); g.lineTo(82, 18); g.lineTo(112, 14); g.lineTo(112, 36); g.closePath(); g.fill(); g.beginPath(); g.moveTo(120, 14); g.quadraticCurveTo(144, 13, 154, 20); g.lineTo(174, 36); g.lineTo(120, 36); g.closePath(); g.fill(); for (const q of [54, 172]) { g.fillStyle = '#1b1626'; g.beginPath(); g.arc(q, 72, 20, 0, 7); g.fill(); g.fillStyle = '#c9c4d6'; g.beginPath(); g.arc(q, 72, 10, 0, 7); g.fill(); } g.restore(); };
const people = (g, y, n, tone) => { for (let i = 0; i < n; i++) { const q = y + i * 74; pill(g, 24, q, 312, 60, 18, '#ffffff'); g.fillStyle = tone[i % tone.length]; g.beginPath(); g.arc(58, q + 30, 19, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(58, q + 25, 7, 0, 7); g.fill(); g.beginPath(); g.arc(58, q + 42, 12, Math.PI, 0); g.fill(); line(g, 90, q + 18, 120 + ((i * 47) % 60), '#cfc6e0'); line(g, 90, q + 36, 80 + ((i * 31) % 50), '#e5dff0', 8); pill(g, 296, q + 20, 20, 20, 10, tone[(i + 1) % tone.length]); } };
const SCREENS = [
  { name: 'Lịch hẹn', top: '#e2703a', page: '#fdf3ec', a: (g) => { for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) { const on = (r * 7 + c * 3) % 11 === 2; pill(g, 26 + c * 45, 366 + r * 54, 38, 44, 11, on ? '#e2703a' : '#fff'); text(g, String(r * 7 + c + 1), 45 + c * 45, 395 + r * 54, 17, on ? '#fff' : ink, 600, 'center'); } }, b: (g) => people(g, 366, 4, ['#e2703a', '#f0b08c', '#8f5a3c']) },
  { name: 'Xưởng dịch vụ', top: '#1f7a78', page: '#ebf5f4', a: (g) => { car(g, 48, 352, 1.18, '#1f7a78'); ['Tiếp nhận', 'Sửa chữa', 'Kiểm tra', 'Giao xe'].forEach((s, i) => { g.fillStyle = i < 2 ? '#1f7a78' : '#b9d4d2'; g.beginPath(); g.arc(46, 494 + i * 52, 12, 0, 7); g.fill(); if (i < 3) g.fillRect(44, 506 + i * 52, 4, 30); text(g, s, 76, 501 + i * 52, 21, i < 2 ? ink : soft, i === 1 ? 800 : 500); }); }, b: (g) => { for (let i = 0; i < 5; i++) { pill(g, 24, 366 + i * 62, 312, 50, 14, '#fff'); line(g, 44, 386 + i * 62, 180 - i * 18, '#bcd9d7'); pill(g, 262, 378 + i * 62, 58, 26, 13, i % 2 ? '#cfe5e3' : '#1f7a78'); } } },
  { name: 'Hội viên', top: '#6b4cae', page: '#f3effa', a: (g) => people(g, 366, 4, ['#6b4cae', '#c08bd8', '#e2a24b']), b: (g) => { for (let i = 0; i < 3; i++) { const q = 366 + i * 98; const f = g.createLinearGradient(24, q, 336, q + 84); f.addColorStop(0, ['#4a2f8a', '#a77a1e', '#7d8796'][i]); f.addColorStop(1, ['#9d7be0', '#edc766', '#cdd4de'][i]); pill(g, 24, q, 312, 84, 18, f); line(g, 46, q + 24, 90, 'rgba(255,255,255,.8)'); line(g, 46, q + 50, 150, 'rgba(255,255,255,.5)', 8); g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(296, q + 42, 24, 0, 7); g.fill(); } } },
  { name: 'Điểm thưởng', top: '#b4823a', page: '#fbf5e9', a: (g) => { g.lineCap = 'round'; for (const [q, k, f] of [[104, 0.78, '#b4823a'], [78, 0.56, '#6b4cae'], [52, 0.36, '#2f8f86']]) { g.lineWidth = 17; g.strokeStyle = '#efe4cd'; g.beginPath(); g.arc(180, 492, q, 0, 7); g.stroke(); g.strokeStyle = f; g.beginPath(); g.arc(180, 492, q, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.stroke(); } line(g, 60, 634, 240, '#e3d2ae'); line(g, 90, 658, 180, '#efe4cd', 8); }, b: (g) => { for (let i = 0; i < 4; i++) { const x = 24 + (i % 2) * 160; const y = 366 + Math.floor(i / 2) * 158; pill(g, x, y, 150, 146, 20, '#fff'); g.fillStyle = ['#b4823a', '#2f8f86', '#c65a7c', '#6b4cae'][i]; g.beginPath(); for (let j = 0; j < 10; j++) { const r = j % 2 ? 16 : 36; const a = (j / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(x + 75 + Math.cos(a) * r, y + 58 + Math.sin(a) * r); } g.fill(); line(g, x + 30, y + 114, 90, '#ead9b8'); } } },
  { name: 'Hợp đồng bán xe', top: '#a83a5b', page: '#fbeef2', a: (g) => { [['#a83a5b', 356], ['#3f5d86', 470], ['#8a8f98', 584]].forEach(([f, y]) => { pill(g, 24, y, 312, 102, 20, '#fff'); car(g, 40, y + 10, 0.92, f); line(g, 262, y + 34, 56, '#ecc9d4'); line(g, 262, y + 56, 40, '#f4e0e7', 8); }); }, b: (g) => { pill(g, 40, 356, 280, 330, 16, '#fff'); for (let i = 0; i < 9; i++) line(g, 64, 386 + i * 24, 232 - ((i * 53) % 90), '#ead3db', 8); g.strokeStyle = '#a83a5b'; g.lineWidth = 5; g.beginPath(); g.moveTo(180, 650); g.bezierCurveTo(200, 590, 216, 690, 236, 636); g.bezierCurveTo(246, 612, 258, 668, 290, 628); g.stroke(); } },
  { name: 'Chờ đồng bộ', top: '#2d3a5c', page: '#eceff6', a: (g) => { for (let i = 0; i < 3; i++) { const me = i % 2; pill(g, me ? 108 : 24, 366 + i * 104, 228, 86, 22, me ? '#2d3a5c' : '#fff'); line(g, me ? 130 : 46, 392 + i * 104, 170, me ? '#8f9cc0' : '#cbd2e2'); line(g, me ? 130 : 46, 416 + i * 104, 116, me ? '#66749c' : '#dfe4ee', 8); } }, b: (g) => { g.lineWidth = 20; g.lineCap = 'round'; g.strokeStyle = '#2d3a5c'; g.beginPath(); g.arc(180, 510, 82, -2.7, 0.2); g.stroke(); g.strokeStyle = '#7d8fc4'; g.beginPath(); g.arc(180, 510, 82, 0.45, 3.35); g.stroke(); line(g, 90, 640, 180, '#c5cddf'); } },
  { name: 'Thiết bị', top: '#6b4cae', page: '#171226', dark: true, a: (g) => { g.lineWidth = 6; for (let i = 0; i < 5; i++) { g.strokeStyle = `rgba(182,150,255,${0.95 - i * 0.18})`; g.beginPath(); g.arc(180, 650, 40 + i * 54, -2.62, -0.52); g.stroke(); } g.fillStyle = '#fff'; g.beginPath(); g.arc(180, 646, 15, 0, 7); g.fill(); }, b: (g) => { const v = [0.3, 0.52, 0.44, 0.7, 0.6, 0.86, 0.78, 1]; v.forEach((q, i) => pill(g, 28 + i * 39, 690 - q * 300, 28, q * 300, 9, i > 5 ? '#b696ff' : '#4d3d78')); } },
];
const screen = (g, s, row, page) => {
  const fg = s.dark ? '#fff' : ink; g.fillStyle = s.page; g.fillRect(0, 0, PW, PH); const f = g.createLinearGradient(0, 0, PW, 300); f.addColorStop(0, s.top); f.addColorStop(1, `#${new Color(s.top).lerp(new Color('#ffffff'), 0.28).getHexString()}`); pill(g, 0, -40, PW, 366, 40, f);
  text(g, '9:41', 34, 44, 20, '#fff', 700); g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) g.fillRect(262 + i * 8, 40 - i * 4, 5, 6 + i * 4); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(304, 28, 26, 14); g.fillRect(307, 31, 17, 8); pill(g, 126, 20, 108, 28, 14, '#0c0a12');
  text(g, s.name, 28, 110, 29, '#fff', 700, 'left', 300); if (row) { text(g, row.value, 24, 224, row.value.length > 6 ? 72 : 104, '#fff', 800); text(g, row.note || '', 28, 278, 23, 'rgba(255,255,255,.94)', 600); }
  (page ? s.b : s.a)(g); for (let i = 0; i < 2; i++) { g.fillStyle = i === page ? s.top : s.dark ? '#4d3d78' : '#d8d0e6'; g.beginPath(); g.arc(170 + i * 20, 716, 5, 0, 7); g.fill(); } pill(g, 116, 738, 128, 6, 3, s.dark ? 'rgba(255,255,255,.7)' : fg);
};

export function build({ scene, camera, gl, key, redraw }) {
  gl.toneMappingExposure = 1.02; scene.environmentIntensity = 0.5; const wall = new Group(); scene.add(wall);
  scene.children.forEach((o) => { if (o.isHemisphereLight) { o.intensity = 0.55; o.color.set('#e4d8ff'); o.groundColor.set('#4b2f52'); } });
  key.color.set('#fff0e6'); key.intensity = 2.5; key.position.set(-5.5, 7.5, 9); key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 7; key.shadow.normalBias = 0.03; Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 26 });
  const add = (geo, mat, into = wall, cast = true) => { const m = new Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; into.add(m); return m; }; const o = new Object3D();

  /* the wall: stained slats, each a little different, with the joints between the panels */
  const S = 512; const grain = noise(S, 5, 5); const fine = noise(S, 90, 2);
  const oak = pixels(S, (i, x, y) => { const k = 0.72 + 0.34 * grain[((y >> 3) * S + ((x * 3 + grain[i] * 60) % S)) | 0] + (fine[i] - 0.5) * 0.2; return [122 * k, 98 * k, 150 * k]; }, { repeat: [0.2, 2] });
  const slatMat = new MeshStandardMaterial({ map: oak, roughness: 0.62, normalMap: normalsOf(fine, S, 0.5, { repeat: [0.3, 3] }) }); const N = 74;
  const slats = new InstancedMesh(new BoxGeometry(0.155, 13, 0.16), slatMat, N); slats.receiveShadow = true; slats.castShadow = true; const c = new Color();
  for (let i = 0; i < N; i++) { o.position.set((i - N / 2) * 0.232, 0, -1.55 + (rnd() - 0.5) * 0.02); o.updateMatrix(); slats.setMatrixAt(i, o.matrix); slats.setColorAt(i, c.setHSL(0.72 + rnd() * 0.03, 0.18, 0.62 + rnd() * 0.22)); } wall.add(slats);
  add(new PlaneGeometry(20, 14).translate(0, 0, -1.68), new MeshStandardMaterial({ color: '#1b1428', roughness: 0.95 }), wall, false);
  for (const y of [-3.95, 3.95]) add(new BoxGeometry(18, 0.12, 0.2).translate(0, y, -1.52), new MeshStandardMaterial({ color: '#241a35', roughness: 0.5, metalness: 0.4 }));

  /* neon: signal waves bent from glass tube, lit one after the other */
  const tubes = [1.35, 2.35, 3.4, 4.5].map((r, i) => {
    const arc = 2.15; const from = Math.PI / 2 - arc / 2; const mat = new MeshStandardMaterial({ color: '#fff', emissive: ['#ffb7a1', '#f29ad0', '#b99bff', '#8fc3ff'][i], emissiveIntensity: 1.6, roughness: 0.3 });
    add(new TorusGeometry(r, 0.042, 12, 90, arc).rotateZ(from).translate(0.55, -2.3, -1.3), mat, wall, false);
    const halo = add(new TorusGeometry(r, 0.34, 2, 90, arc).rotateZ(from), new MeshBasicMaterial({ color: mat.emissive, transparent: true, opacity: 0.1, blending: AdditiveBlending, depthWrite: false }), wall, false); halo.scale.z = 0.01; halo.position.set(0.55, -2.3, -1.42); halo.receiveShadow = false;
    for (const e of [from, from + arc]) add(new CylinderGeometry(0.06, 0.06, 0.2, 14).rotateX(Math.PI / 2).translate(0.55 + Math.cos(e) * r, -2.3 + Math.sin(e) * r, -1.38), new MeshStandardMaterial({ color: '#d9d4e2', roughness: 0.3, metalness: 0.9 }));
    return { mat, halo: halo.material };
  });
  const pink = new PointLight('#ff9fbe', 16, 9, 1.8); pink.position.set(-3.2, -1.6, -0.35); const blue = new PointLight('#93a4ff', 20, 10, 1.8); blue.position.set(3.4, 2.1, -0.35); wall.add(pink, blue);

  /* phones: metal band, glass back with cameras, screen, keys and the hair-thin bezel */
  const bodyGeo = new ExtrudeGeometry(rounded(W, H, 0.19), { depth: D - 0.05, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 5, curveSegments: 14 }).translate(0, 0, -(D - 0.05) / 2);
  const glassGeo = flat(W - 0.012, H - 0.012, 0.185); const faceGeo = flat(W - 0.075, H - 0.075, 0.155); const smear = noise(256, 4, 4); const film = pixels(256, (i) => { const k = 40 + smear[i] * 90; return [k, k, k]; }, { color: false });
  const glass = new MeshPhysicalMaterial({ color: '#07060b', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04 }); const lens = new MeshPhysicalMaterial({ color: '#0b0a14', roughness: 0.05, clearcoat: 1, metalness: 0.4 });
  const cable = new MeshStandardMaterial({ color: '#cfc7dd', roughness: 0.5 }); const hot = [];
  const phones = PLACE.map(([x, y, k, turn, tone], i) => {
    const g = new Group(); g.scale.setScalar(k); wall.add(g); const band = new MeshPhysicalMaterial({ color: tone, roughness: 0.28, metalness: 0.82, clearcoat: 0.4 }); const q = add(bodyGeo, band, g); q.userData.i = i; hot.push(q);
    add(glassGeo.clone().translate(0, 0, D / 2 + 0.002), glass, g, false);
    const cv = document.createElement('canvas'); cv.width = PW * 2; cv.height = PH; const map = new CanvasTexture(cv); map.colorSpace = SRGBColorSpace; map.anisotropy = 16; map.wrapS = RepeatWrapping; map.repeat.set(0.5, 1);
    const lit = new MeshPhysicalMaterial({ color: '#050409', emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.92, roughness: 0.16, roughnessMap: film, envMapIntensity: 0.3, specularIntensity: 0.35, clearcoat: 0.25, clearcoatRoughness: 0.12 }); add(faceGeo.clone().translate(0, 0, D / 2 + 0.006), lit, g, false);
    for (const [px, py, l] of [[W / 2 + 0.028, 0.42, 0.34], [-W / 2 - 0.028, 0.62, 0.2], [-W / 2 - 0.028, 0.34, 0.2]]) add(new BoxGeometry(0.022, l, 0.045).translate(px, py, 0), band, g);
    add(new ExtrudeGeometry(rounded(0.52, 0.52, 0.13), { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 }).translate(-0.24, 0.86, -D / 2 - 0.045), band, g); for (const [u, v] of [[-0.36, 0.98], [-0.12, 0.98], [-0.24, 0.75]]) add(new CylinderGeometry(0.095, 0.095, 0.05, 24).rotateX(Math.PI / 2).translate(u, v, -D / 2 - 0.07), lens, g);
    add(new BoxGeometry(0.2, 0.05, 0.05).translate(0, -H / 2 - 0.02, 0), new MeshStandardMaterial({ color: '#17131f', roughness: 0.6 }), g);
    // the charging lead drops from the phone and disappears down the wall
    const lead = [new Vector3(x, y - (H / 2) * k, 0), new Vector3(x + 0.05, y - (H / 2) * k - 0.35, -0.1), new Vector3(x + (rnd() - 0.5) * 0.8, y - (H / 2) * k - 1.1, -1.25), new Vector3(x + (rnd() - 0.5) * 1.2, -5.4, -1.34)]; if (i !== 2) add(new TubeGeometry(new CatmullRomCurve3(lead), 40, 0.018, 7), cable, wall);
    return { g, map, cv, lit, x, y, k, turn, ph: rnd() * 7, page: 0, at: 0, next: 2.4 + i * 0.85, near: 0, value: -1 };
  });
  const DUST = 110; const dust = new BufferGeometry(); dust.setAttribute('position', new BufferAttribute(Float32Array.from({ length: DUST * 3 }, (_, i) => (i % 3 === 2 ? -0.9 + rnd() * 3 : (rnd() - 0.5) * 9)), 3)); const motes = new Points(dust, new PointsMaterial({ map: paint(32, 32, (g) => { const q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); }), size: 0.045, color: '#ffd9ef', transparent: true, opacity: 0.6, depthWrite: false, blending: AdditiveBlending })); wall.add(motes);

  let rows = []; const draw = () => { phones.forEach((p, i) => { const g = p.cv.getContext('2d'); for (const page of [0, 1]) { g.save(); g.translate(page * PW, 0); g.beginPath(); g.rect(0, 0, PW, PH); g.clip(); screen(g, SCREENS[i], rows[i], page); g.restore(); } p.map.needsUpdate = true; }); redraw?.(); };
  draw(); document.fonts?.load(`800 60px ${FONT}`, 'Điểm 09').then(draw, () => {});
  const narrow = () => camera.aspect < 1;

  return {
    eye: [0.3, 0.1, 15.4], look: [0, -0.12, 0], fov: 27, get aspect() { return narrow() ? 0.98 : 1.06; }, sway: 1.6, hot,
    setData(d) { rows = (d?.screens || []).map((r) => r && { value: String(r.value), note: r.note }); draw(); },
    update(t, dt, { open, live, mouse }) {
      const e = (r) => 1 - Math.pow(1 - r, dt); const mx = live ? mouse.x : 0; const my = live ? mouse.y : 0;
      phones.forEach((p, i) => {
        p.near += ((open === i ? 1 : 0) - p.near) * e(0.1); if (t > p.next) { p.page++; p.next = t + 4.6 + (i % 3) * 0.9; }
        p.at += (p.page - p.at) * e(0.085); p.map.offset.x = (p.at % 2) * 0.5; p.lit.emissiveIntensity = 0.88 + p.near * 0.16 + (open >= 0 && open !== i ? -0.16 : 0);
        p.g.position.set(p.x, p.y + Math.sin(t * 0.55 + p.ph) * 0.05, 0.05 + p.near * 1.05 + Math.sin(t * 0.4 + p.ph) * 0.03);
        p.g.rotation.set(-my * 0.16 + Math.sin(t * 0.5 + p.ph) * 0.02, p.turn * (1 - p.near) + mx * 0.3 + Math.sin(t * 0.42 + p.ph) * 0.05, Math.sin(t * 0.37 + p.ph) * 0.014);
      });
      tubes.forEach((q, i) => { const v = clamp(0.5 + 0.75 * Math.sin(t * 1.5 - i * 0.95), 0.12, 1.2); q.mat.emissiveIntensity = 0.65 + v * 1.5; q.halo.opacity = 0.03 + v * 0.09; }); pink.intensity = 13 + Math.sin(t * 1.5) * 4; blue.intensity = 17 + Math.sin(t * 1.5 - 2) * 5;
      motes.position.y = ((t * 0.05) % 1) * 0.6;
    },
  };
}
