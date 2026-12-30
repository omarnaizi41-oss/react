/*
 * Omar Air: a demo flight booking app.
 * - Sign in and out (email only, no password)
 * - Search flights between cities and choose an airplane
 * - Choose seats on a flat map or inside a 3D airplane
 * - See your trips, and add hotels, packages and car rental
 * All flights and prices are sample data, saved only in this browser.
 */
import React, { useState, useEffect, useRef } from 'react';
import * as THREE from 'three';

// This data holds city names, airport codes and map positions
const CITIES = {
  Kabul: ['KBL', 34.57, 69.21], Kandahar: ['KDH', 31.51, 65.85], Herat: ['HEA', 34.21, 62.23],
  'Mazar-i-Sharif': ['MZR', 36.71, 67.21], Dubai: ['DXB', 25.25, 55.36], Istanbul: ['IST', 41.26, 28.74],
  Delhi: ['DEL', 28.56, 77.1], London: ['LHR', 51.47, -0.45], Paris: ['CDG', 49.01, 2.55], Rome: ['FCO', 41.8, 12.25],
  Helsinki: ['HEL', 60.32, 24.96], Stockholm: ['ARN', 59.65, 17.92], Vilnius: ['VNO', 54.63, 25.29], 'New York': ['JFK', 40.64, -73.78],
};
// This function works out the kilometres between two cities
const distance = (from, to) => {
  const [, lat1, lon1] = CITIES[from];
  const [, lat2, lon2] = CITIES[to];
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
// This data holds how many kilometres each airplane can fly
const RANGE = { atr: 1400, kam: 4000, b738: 5400, a320: 6100, ariana: 8500, b777: 13600 };
// This function checks if an airplane can fly that far
const canFly = (craft, from, to) => RANGE[craft] >= distance(from, to);
// This function chooses an airplane for the distance
const bestCraft = (from, to) => Object.keys(RANGE).find((craft) => canFly(craft, from, to)) || 'b777';
// This function creates the flights and prices for a route
const flightsFor = (from, to) => {
  const [a] = CITIES[from];
  const [b] = CITIES[to];
  const km = distance(from, to);
  const minutes = Math.round((km / 780 + 0.5) * 60);
  const duration = `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return [['07:15', 1, 48], ['13:30', 1.2, 16], ['20:20', 0.85, 62]].map(([departs, factor, seats], i) => ({
    id: `${a}${b}-${i + 1}`, from, to, departs, duration, seats, price: Math.round((40 + km * 0.07) * factor),
  }));
};

// This function builds the list of seat numbers for one airplane
const makePlane = (label, groups, rows, total) => {
  const letters = groups.join('');
  const ids = Array.from({ length: rows }, (_, r) => [...letters].map((c) => `${r + 1}${c}`)).flat().slice(0, total);
  return { label, groups, letters, rows, ids };
};
// This data holds the airplanes and their seat layouts
const PLANES = {
  kam: makePlane('Kam Air Boeing 737-300', ['ABC', 'DEF'], 24, 143),
  ariana: makePlane('Ariana Airbus A310-300', ['AB', 'DEFG', 'JK'], 29, 230),
  a320: makePlane('Airbus A320', ['ABC', 'DEF'], 30, 180),
  b738: makePlane('Boeing 737-800', ['ABC', 'DEF'], 32, 189),
  b777: makePlane('Boeing 777-300ER', ['ABC', 'DEFG', 'HJK'], 39, 390),
  atr: makePlane('ATR 72', ['AC', 'DF'], 18, 72),
};
// This data holds exchange rates, used to show prices in another currency
const RATES = { EUR: 1, USD: 1.07, GBP: 0.836, AFN: 70, AED: 3.93, SAR: 4.01, INR: 98.8, PKR: 300, JPY: 172.9, CHF: 0.929, SEK: 11.28 };
// This function limits free seats to what fits on the airplane
const freeSeats = (flight, craft) => Math.min(flight.seats, PLANES[craft].ids.length);
// This function picks the sample seats that are already sold
const soldSeats = (flight, craft) => {
  const { ids } = PLANES[craft];
  return ids.map((_, i) => ids[(i * 37) % ids.length]).slice(0, ids.length - freeSeats(flight, craft));
};
// This function gives all seats you cannot choose (sold or booked)
const takenSeats = (bookings, flight, date, craft) => [
  ...soldSeats(flight, craft),
  ...bookings.filter((b) => b.flightId === flight.id && b.date === date && (b.craft || 'kam') === craft).flatMap((b) => b.seats || []),
];

// This function loads saved data from the browser
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
// This function saves data in the browser
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
};
// This function returns today's date
const today = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

// Sky with natural-looking clouds, built from layered noise
let skyCanvas;
// This function draws the cloud picture
const clouds = () => {
  if (skyCanvas) return skyCanvas;
  const W = 640;
  const H = 400;
  const random = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const noise = (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = (x - i) ** 2 * (3 - 2 * (x - i));
    const v = (y - j) ** 2 * (3 - 2 * (y - j));
    const top = random(i, j) * (1 - u) + random(i + 1, j) * u;
    const bottom = random(i, j + 1) * (1 - u) + random(i + 1, j + 1) * u;
    return top * (1 - v) + bottom * v;
  };
  const layers = (x, y) => [1, 2, 4, 8, 16, 32].reduce((sum, f) => sum + noise(x * f, y * f) / f, 0) / 1.97;
  skyCanvas = document.createElement('canvas');
  skyCanvas.width = W;
  skyCanvas.height = H;
  const paint = skyCanvas.getContext('2d');
  const image = paint.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const depth = y / H;
      const cover = Math.min(1, Math.max(0, (layers(x / 130, y / 80) - 0.46 + depth * 0.12) * 4));
      const shade = 225 + layers(x / 60 + 9, y / 45) * 30;
      const sky = [40 + depth * 150, 105 + depth * 115, 190 + depth * 55];
      const pixel = (y * W + x) * 4;
      sky.forEach((c, k) => { image.data[pixel + k] = c * (1 - cover) + shade * cover; });
      image.data[pixel + 3] = 255;
    }
  }
  paint.putImageData(image, 0, 0);
  return skyCanvas;
};

// Encode the picture once, not on every screen update
let skyUrl;
// This function turns the cloud picture into a background image
const cloudUrl = () => (skyUrl ||= clouds().toDataURL());

// This style sets the colors, sizes and layout of the page
const css = `
@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;800&display=swap');
.fx{--navy:#0d2038;--amber:#ffb000;--sky:#eef3f8;--line:#d3dde8;min-height:100vh;background:var(--sky);color:var(--navy);font-family:'Segoe UI',system-ui,sans-serif;padding:20px;box-sizing:border-box}
.fx *{box-sizing:border-box}
.fx .wrap{max-width:1200px;margin:auto;display:grid;grid-template-columns:200px minmax(0,1fr);gap:24px;align-items:start}
.fx nav{background:var(--navy);color:#fff;border-radius:12px;padding:16px;display:grid;gap:8px;overflow-wrap:anywhere}
.fx nav button{background:none;border:0;color:#fff;text-align:left}
.fx nav button.on{background:var(--amber);color:var(--navy)}
.fx .pass{display:grid;grid-template-columns:1fr auto;background:#fff;border-radius:12px;border:1px solid var(--line);overflow:hidden}
.fx .pass>div{padding:20px 24px}
.fx .pass .stub{background:var(--amber);border-left:3px dashed var(--navy);text-align:center}
.fx .big{font-size:clamp(22px,4vw,36px);font-weight:700;margin:8px 0}
.fx .panels{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px}
.fx .panel{background:#fff;border:1px solid var(--line);border-radius:12px;padding:20px}
.fx .cols{display:flex;gap:10px;height:160px;align-items:flex-end;text-align:center;font-size:12px}
.fx .cols>div{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end}
.fx .cols i{display:block;background:#2f7de1;border-radius:4px 4px 0 0}
.fx meter{width:100%;height:14px}
.fx .plane{max-width:340px;margin:16px auto;padding:56px 20px 28px;background:#fff;border:3px solid var(--navy);border-radius:170px 170px 30px 30px}
.fx .seats{display:grid;grid-template-columns:repeat(3,1fr) 22px repeat(3,1fr);gap:6px;text-align:center;font-size:12px}
.fx .seats button{padding:8px 0;font-size:12px;background:#fff;border:2px solid #2f7de1}
.fx .seats button.on{background:var(--amber);border-color:var(--navy)}
.fx .seats button:disabled{background:#c5ced9;border-color:#c5ced9}
.fx .top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:20px}
.fx .top h1{margin:0}
.fx nav{background:linear-gradient(170deg,#0d2038,#1c4273);min-height:calc(100vh - 40px)}
.fx .stats{background:none;border:0;gap:14px}
.fx .stats div{background:#fff;border-radius:12px;border-top:4px solid #2f7de1;box-shadow:0 6px 18px rgba(13,32,56,.08)}
.fx .panel table th,.fx .panel table td{border-color:var(--line)}
@media(max-width:700px){.fx .pass{grid-template-columns:1fr}}
.fx .search{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;align-items:end;background:#fff;padding:18px;border-radius:14px;box-shadow:0 14px 34px rgba(13,32,56,.18);margin-bottom:20px}
.fx .search label{display:grid;gap:4px;font-size:13px;color:#5b6b80}
.fx .facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:14px;font-size:12px;text-transform:uppercase;color:#7a6a45}
.fx .facts strong{display:block;font-size:17px;color:var(--navy)}
.fx .barcode{height:56px;margin:10px auto;max-width:170px;background:repeating-linear-gradient(90deg,#0d2038 0 2px,transparent 2px 4px,#0d2038 4px 5px,transparent 5px 9px,#0d2038 9px 13px,transparent 13px 15px)}
.fx .promo{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;padding:16px;margin-top:28px;border-radius:14px;background:#04143a;color:#fff}
.fx .promo article{display:flex;flex-direction:column;align-items:center;gap:8px;min-height:260px;padding:14px;border-radius:12px;background-size:cover;background-position:center}
.fx .promo h3{margin:0;font-size:20px;text-shadow:0 1px 6px rgba(0,0,0,.5)}
.fx .deal{display:grid;justify-items:center;background:#ffbc00;color:#14213d;border-radius:12px;padding:6px 14px;font-size:12px;font-weight:700}
.fx .deal strong{font-size:26px}
.fx .promo article button{margin-top:auto;width:100%;background:#0062e3;border-color:#0062e3;color:#fff;border-radius:30px}
.fx .offers{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:18px}
.fx .offer{background:#fffaf0;border-radius:14px;overflow:hidden;box-shadow:0 8px 22px rgba(13,32,56,.16)}
.fx .offer>div:last-child{padding:14px}
.fx .photo{position:relative;height:150px;display:flex;align-items:center;justify-content:center;font-size:52px;background:linear-gradient(135deg,#2f74c0,#f4a261)}
.fx .photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.fx main>h2,.fx main h2{text-shadow:0 0 6px rgba(255,255,255,.8)}
.fx .board h2{text-shadow:none}
.fx .sky{border-radius:16px;margin-bottom:20px;padding:12px;background:radial-gradient(ellipse at 20% 105%,rgba(255,255,255,.75),transparent 40%),radial-gradient(ellipse at 80% 110%,rgba(255,255,255,.7),transparent 45%),linear-gradient(180deg,#0b2a5b,#2f74c0 60%,#f4a261)}
.fx .sky svg{display:block;width:100%}
.fx{background:linear-gradient(180deg,#a9d0ee 0,#e9f3fa 260px,#f7f1e3 700px);--line:#dccfae}
.fx .top{background:rgba(255,250,240,.9);border-radius:12px;padding:12px 18px}
.fx h1,.fx h2,.fx h3,.fx .big,.fx .stats strong{font-family:'Playfair Display',Georgia,serif}
.fx nav h2::before{content:'✈ ';color:#d9a441}
.fx nav{border:2px solid #d9a441}
.fx .pass,.fx .panel,.fx .stats div,.fx .trip{background:#fffaf0}
.fx .pass{border:2px solid var(--navy);box-shadow:0 10px 30px rgba(13,32,56,.18)}
.fx .pass>div:first-child::before{content:'BOARDING PASS  ✈';display:block;letter-spacing:2px;font-size:12px;color:#9a6b12;margin-bottom:8px}
.fx .stats div{border-top-color:#d9a441}
.fx .board{border:2px solid #d9a441}
@media(max-width:700px){.fx nav{min-height:0}.fx{padding:12px}.fx .wrap{grid-template-columns:minmax(0,1fr)}}
.fx header,.fx .row{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.fx input,.fx select,.fx button{font:inherit;padding:9px 13px;border-radius:6px;border:1px solid var(--line);background:#fff;color:var(--navy)}
.fx button{cursor:pointer;background:var(--amber);border-color:var(--amber);font-weight:600}
.fx button:disabled{opacity:.45;cursor:not-allowed}
.fx button.plain{background:#fff;border-color:var(--line)}
.fx :focus-visible{outline:3px solid #2f7de1;outline-offset:2px}
.fx .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));background:#fff;border:1px solid var(--line);border-radius:10px;margin:20px 0}
.fx .stats div{padding:16px 20px}
.fx .stats strong{display:block;font-size:28px}
.fx .board{background:var(--navy);color:#fff;border-radius:12px;padding:20px;overflow-x:auto}
.fx table{width:100%;border-collapse:collapse;white-space:nowrap}
.fx th,.fx td{text-align:left;padding:13px 10px;border-bottom:1px solid #27405f}
.fx .time{font:700 20px ui-monospace,monospace;color:var(--amber)}
.fx .trip{background:#fff;border:1px solid var(--line);border-left:8px solid var(--amber);border-radius:8px;padding:14px 18px;margin-bottom:10px}
.fx .login{max-width:340px;margin:12vh auto;display:grid;gap:12px}
`;

// This component (a part of the screen) is the 3D airplane you can rotate, walk in and pick seats from
function Plane3D({ craft, taken, yours, onPick, startInside = false }) {
  const box = useRef(null);
  const pick = useRef(onPick);
  const redraw = useRef(null);
  // This state remembers the value of "outside" while the app runs
  const [outside, setOutside] = useState(false);
  // This state remembers the value of "inside" while the app runs
  const [inside, setInside] = useState(startInside);
  const walker = useRef({ x: -14.5, yaw: -Math.PI / 2, pitch: -0.2 });
  const step = useRef(null);
  const spin = useRef(null);
  pick.current = onPick;
  const angle = useRef({ x: 0.65, y: 1.2 });
  const signature = `${craft}|${taken.join()}|${yours.join()}`;

  // This effect runs automatically when the values it watches change
  useEffect(() => {
    const el = box.current;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.z = 24;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 0.7);
    sun.position.set(4, 8, 6);
    scene.add(sun);

    const plane = new THREE.Group();
    scene.add(plane);
    let seat = null;
    // This function puts one 3D shape into the airplane
    const add = (geometry, color, x, y, z, opacity = 1) => {
      const material = new THREE.MeshLambertMaterial({ color, opacity, transparent: opacity < 1, depthWrite: opacity === 1 });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.userData.seat = seat;
      plane.add(mesh);
      return mesh;
    };
    // This function writes text, such as a seat number, in 3D
    const label = (text, width, height, x, y, z, background = '#ffffff', ink = '#0d2038') => {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = Math.round((128 * height) / width);
      const paint = canvas.getContext('2d');
      paint.fillStyle = background;
      paint.fillRect(0, 0, canvas.width, canvas.height);
      paint.fillStyle = ink;
      paint.font = `bold ${Math.round(canvas.height * 0.7)}px Arial`;
      paint.textAlign = 'center';
      paint.textBaseline = 'middle';
      paint.fillText(text, canvas.width / 2, canvas.height / 2);
      const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas) });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
      mesh.position.set(x, y, z);
      mesh.userData.seat = seat;
      plane.add(mesh);
      return mesh;
    };

    const model = PLANES[craft];
    const count = model.letters.length;
    // Sideways position of every seat column, with a wider gap at each aisle
    const columns = model.groups.flatMap((g, n) => [...g].map(() => n))
      .map((n, i) => (i - (count - 1) / 2) * 0.7 + (n - (model.groups.length - 1) / 2) * 0.65);
    const aisles = columns.slice(1).map((z, i) => [columns[i], z]).filter(([a, b]) => b - a > 1).map(([a, b]) => (a + b) / 2);
    const W = -columns[0] + 0.75;
    const gap = 27.2 / (model.rows - 1);
    if (outside) {
      const R = { 4: 1.6, 6: 1.9, 8: 2.4, 10: 2.7 }[count];
      const white = 0xf4f6f9;
      const glass = 0x10233f;
      add(new THREE.CylinderGeometry(R, R, 23, 48), white, 0, 0, 0).rotation.z = Math.PI / 2;
      add(new THREE.SphereGeometry(R, 48, 32), white, 11.5, 0, 0).scale.x = 2.2;
      add(new THREE.CylinderGeometry(R, 0.3, 7, 48), white, -15, 0, 0).rotation.z = -Math.PI / 2;
      // This function makes flat parts such as wings and the tail
      const surface = (points, color) => new THREE.Mesh(
        new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.18, bevelEnabled: false }),
        new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide })
      );
      [-1, 1].forEach((side) => {
        const wing = surface([[3, 0], [-4, side * 13], [-5.6, side * 13], [-3, 0]], 0xaeb9c7);
        wing.rotation.x = Math.PI / 2;
        wing.position.y = -0.8;
        const tail = surface([[-13.5, 0], [-18, side * 5.5], [-19, side * 5.5], [-17, 0]], 0xaeb9c7);
        tail.rotation.x = Math.PI / 2;
        plane.add(wing, tail);
        add(new THREE.CylinderGeometry(1.05, 0.85, 3.4, 32), white, 0.6, -1.8, side * 4.6).rotation.z = -Math.PI / 2;
        add(new THREE.CircleGeometry(0.85, 32), glass, 2.32, -1.8, side * 4.6).rotation.y = Math.PI / 2;
        // Oval passenger windows, one per row, and doors
        for (let row = 0; row < 24; row++) {
          const w = add(new THREE.CircleGeometry(0.2, 24), glass, 10.4 - row * 0.9, 0.35, side * (R + 0.01));
          w.scale.y = 1.4;
          w.rotation.y = side > 0 ? 0 : Math.PI;
        }
        [11.3, -11.3].forEach((x) => add(new THREE.BoxGeometry(0.75, 1.6, 0.06), 0xc3ccd8, x, 0.1, side * R));
        add(new THREE.BoxGeometry(0.9, 0.5, 0.1), glass, 13.9, 0.8, side * 1.35).rotation.y = side * 0.5;
      });
      const fin = surface([[-12.5, 1.5], [-17, 7.5], [-19, 7.5], [-17.8, 0.8]], 0xf59e0b);
      fin.position.z = -0.09;
      plane.add(fin);
    } else {
    // Open-top airliner: the outline is drawn from the nose (+x) to the tail
    const half = [[9.6, 0], [8.8, 1.5], [7.2, 2.8], [5.8, 3.05], [1.4, 3.1], [-2.4, 7.6], [-4, 7.6], [-2.2, 3.1],
      [-6.8, 2.8], [-9.4, 4.6], [-10.4, 4.6], [-9.6, 1.6], [-10.8, 0]];
    half.forEach((p) => { if (Math.abs(p[0]) >= 5.8) p[0] += Math.sign(p[0]) * 8.5; p[1] *= W / 3.05; });
    const points = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [x, -y])];
    const outline = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const flat = { depth: 0.2, bevelEnabled: false };
    add(new THREE.ExtrudeGeometry(outline, flat), 0xcdd8e6, 0, -1.05, 0).rotation.x = -Math.PI / 2;
    add(new THREE.BoxGeometry(29.5, 0.04, W * 2 - 0.1), 0x1b2f4b, -0.1, -0.83, 0);
    aisles.forEach((z) => add(new THREE.BoxGeometry(29.5, 0.02, 0.6), 0x34517a, -0.1, -0.79, z));
    // Side walls with a window beside each row, and green doors at the front, middle and back
    [-W, W].forEach((z) => {
      add(new THREE.BoxGeometry(29.5, 0.8, 0.1), 0xffffff, -0.1, -0.42, z);
      for (let row = 0; row < model.rows; row++) {
        if (!inside) add(new THREE.BoxGeometry(0.42, 0.34, 0.16), 0x38bdf8, 13.5 - row * gap, -0.3, z);
      }
      [14.6, -0.07, -14.6].forEach((x) => {
        add(new THREE.BoxGeometry(0.55, 1.3, 0.2), inside ? 0xc3ccd8 : 0x16a34a, x, -0.17, z);
        add(new THREE.BoxGeometry(0.22, 0.24, 0.24), 0xffffff, x, 0.15, z);
      });
    });

    const cloth = document.createElement('canvas');
    cloth.width = cloth.height = 64;
    const weave = cloth.getContext('2d');
    weave.fillStyle = '#e8e8e8';
    weave.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 4) {
      weave.fillStyle = 'rgba(0,0,0,.16)';
      weave.fillRect(i, 0, 1, 64);
      weave.fillStyle = 'rgba(255,255,255,.5)';
      weave.fillRect(0, i, 64, 1);
    }
    const fabric = new THREE.CanvasTexture(cloth);
    fabric.wrapS = fabric.wrapT = THREE.RepeatWrapping;
    fabric.repeat.set(3, 3);
    // This function adds the fabric texture to a seat part
    const upholster = (mesh) => {
      mesh.material.map = fabric;
      return mesh;
    };
    // This function makes a box with rounded corners for the seats
    const rounded = (width, height, depth, radius, face) => {
      const edge = 0.025;
      const w = width / 2 - edge;
      const h = height / 2 - edge;
      const r = Math.min(radius, w, h);
      const shape = new THREE.Shape();
      shape.moveTo(-w + r, -h);
      shape.lineTo(w - r, -h);
      shape.quadraticCurveTo(w, -h, w, -h + r);
      shape.lineTo(w, h - r);
      shape.quadraticCurveTo(w, h, w - r, h);
      shape.lineTo(-w + r, h);
      shape.quadraticCurveTo(-w, h, -w, h - r);
      shape.lineTo(-w, -h + r);
      shape.quadraticCurveTo(-w, -h, -w + r, -h);
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: depth - edge * 2, bevelThickness: edge, bevelSize: edge, bevelSegments: 2, curveSegments: 5,
      });
      geometry.center();
      if (face === 'top') geometry.rotateX(-Math.PI / 2);
      else geometry.rotateY(Math.PI / 2);
      return geometry;
    };
    const thighRoll = rounded(0.68, 0.09, 0.09, 0.04, 'top');
    const backRoll = rounded(0.09, 0.66, 0.09, 0.04, 'front');
    const lumbar = rounded(0.32, 0.22, 0.05, 0.08, 'front');
    const cushion = rounded(0.72, 0.56, 0.2, 0.12, 'top');
    const back = rounded(0.56, 0.86, 0.18, 0.18, 'front');
    const headrest = rounded(0.42, 0.28, 0.18, 0.1, 'front');
    const cover = rounded(0.3, 0.16, 0.08, 0.04, 'front');
    const wing = rounded(0.1, 0.24, 0.24, 0.04, 'front');
    const arm = rounded(0.62, 0.1, 0.09, 0.04, 'top');
    const screen = rounded(0.34, 0.2, 0.05, 0.02, 'front');
    const pocket = rounded(0.42, 0.14, 0.06, 0.03, 'front');
    const leg = new THREE.CylinderGeometry(0.035, 0.035, 0.34, 10);
    const post = new THREE.CylinderGeometry(0.025, 0.025, 0.24, 8);
    const seam = new THREE.BoxGeometry(0.19, 0.6, 0.012);
    const belt = new THREE.BoxGeometry(0.08, 0.015, 0.48);
    const buckle = new THREE.BoxGeometry(0.11, 0.035, 0.13);

    for (let row = 0; row < model.rows; row++) {
      [...model.letters].forEach((letter, i) => {
        const id = `${row + 1}${letter}`;
        if (!model.ids.includes(id)) return;
        seat = id;
        const first = plane.children.length;
        const color = yours.includes(id) ? 0xffb000 : taken.includes(id) ? 0x7d8794 : 0x1f5fae;
        const z = columns[i];
        const x = 13.5 - row * gap;
        // Metal legs on a floor rail
        [-0.18, 0.18].forEach((side) => add(leg, 0x6b7787, x, -0.63, z + side));
        upholster(add(cushion, color, x + 0.04, -0.36, z));
        upholster(add(back, color, x - 0.36, 0.11, z)).rotation.z = 0.16;
        upholster(add(headrest, color, x - 0.43, 0.55, z)).rotation.z = 0.16;
        // Raised side rolls and lower-back support
        [-0.23, 0.23].forEach((side) => {
          upholster(add(thighRoll, color, x + 0.05, -0.25, z + side));
          upholster(add(backRoll, color, x - 0.27, 0.07, z + side)).rotation.z = 0.16;
        });
        upholster(add(lumbar, color, x - 0.25, -0.02, z)).rotation.z = 0.16;
        add(cover, 0xf1f4f8, x - 0.37, 0.56, z).rotation.z = 0.16;
        [-0.23, 0.23].forEach((side) => {
          add(wing, color, x - 0.37, 0.55, z + side).rotation.z = 0.16;
          add(seam, 0x123a66, x - 0.26, 0.1, z + side * 0.6).rotation.z = 0.16;
        });
        [-0.32, 0.32].forEach((side) => {
          add(arm, 0x2b3445, x - 0.04, -0.1, z + side);
          add(post, 0x8c99ab, x - 0.12, -0.25, z + side);
        });
        // Seat belt with a silver buckle
        add(belt, 0x3f4652, x - 0.17, -0.245, z);
        add(buckle, 0xdbe2ea, x - 0.17, -0.23, z);
        // Screen and magazine pocket on the back
        add(screen, 0x05080f, x - 0.47, -0.03, z).rotation.z = 0.16;
        add(pocket, 0x2b3445, x - 0.46, -0.22, z).rotation.z = 0.16;
        label(id, 0.44, 0.24, x - 0.5, 0.23, z).rotation.y = -Math.PI / 2;
        label(id, 0.42, 0.24, x + 0.14, -0.245, z).rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
        // Shorten the seats when the rows are close together
        plane.children.slice(first).filter((part) => part.geometry.type !== 'PlaneGeometry').forEach((part) => { part.scale.x = Math.min(1, gap / 1.1); });
      });
    }

    }

    const aisle = aisles[0] || 0;
    if (inside && !outside) {
      seat = null;
      [-W, W].forEach((z) => {
        const face = z > 0 ? -1 : 1;
        add(new THREE.BoxGeometry(29.5, 2.2, 0.08), 0xe9eef5, -0.1, 1.05, z - face * 0.06);
        add(new THREE.BoxGeometry(29.5, 0.4, 0.9), 0xd5dde8, -0.1, 1.75, z + face * 0.45);
      });
      add(new THREE.BoxGeometry(29.5, 0.08, W * 2), 0xf8fafc, -0.1, 2.2, 0);
      for (let x = -13; x <= 13; x += 2.6) add(new THREE.BoxGeometry(1.4, 0.03, 0.3), 0xfff7d6, x, 2.14, aisle);
      // Cockpit door at the front and galley wall at the back
      [14.65, -14.85].forEach((x) => add(new THREE.BoxGeometry(0.1, 3.1, W * 2), 0xb8c4d4, x, 0.6, 0));
      camera.fov = 70;
      // This function draws one window with sky and a shade
      const windowTexture = (shade) => {
        const canvas = document.createElement('canvas');
        canvas.width = 192;
        canvas.height = 256;
        const c = canvas.getContext('2d');
        const oval = (inset, fill) => {
          const x = inset, y = inset, w = 192 - inset * 2, h = 256 - inset * 2, r = w * 0.45;
          c.beginPath();
          c.moveTo(x + r, y);
          c.arcTo(x + w, y, x + w, y + h, r);
          c.arcTo(x + w, y + h, x, y + h, r);
          c.arcTo(x, y + h, x, y, r);
          c.arcTo(x, y, x + w, y, r);
          c.fillStyle = fill;
          c.fill();
        };
        oval(2, '#cdd5df');
        oval(14, '#f7f9fc');
        oval(26, '#8b96a6');
        const sky = c.createLinearGradient(0, 30, 0, 226);
        sky.addColorStop(0, '#1d5fbf');
        sky.addColorStop(0.65, '#a9d4f5');
        sky.addColorStop(1, '#f4f9ff');
        oval(32, sky);
        c.save();
        c.clip();
        c.drawImage(clouds(), shade * 3, 40, 260, 340, 32, 32, 128, 192);
        c.fillStyle = '#e4e9f0';
        c.fillRect(0, 0, 192, 32 + shade);
        c.fillStyle = '#9aa5b5';
        c.fillRect(70, 24 + shade, 52, 6);
        c.restore();
        return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true });
      };
      const panes = [12, 45, 80].map(windowTexture);
      const paneShape = new THREE.PlaneGeometry(0.6, 0.8);
      // Soft blue mood lighting under the luggage bins
      [-W + 0.5, W - 0.5].forEach((z) => add(new THREE.BoxGeometry(29.5, 0.03, 0.08), 0x60a5fa, -0.1, 1.53, z).material.emissive.set(0x2563eb));
      add(new THREE.BoxGeometry(29.5, 0.03, W * 2 - 0.2), 0x243047, -0.1, -0.82, 0);
      add(new THREE.BoxGeometry(29.5, 0.02, 0.6), 0x8a2f3b, -0.1, -0.79, aisle);
      [-W, W].forEach((z) => {
        const face = z > 0 ? -1 : 1;
        for (let row = 0; row < model.rows; row++) {
          const x = 13.5 - row * gap;
          const view = new THREE.Mesh(paneShape, panes[(row * 7) % 3]);
          view.position.set(x, 0.55, z + face * 0.08);
          view.rotation.y = z > 0 ? Math.PI : 0;
          view.scale.x = Math.min(1, gap / 0.75);
          plane.add(view);
          label(`${row + 1}`, 0.4, 0.22, x, 1.66, z + face * 0.91).rotation.y = z > 0 ? Math.PI : 0;
        }
        for (let x = -13.4; x <= 14; x += 2.4) add(new THREE.BoxGeometry(0.03, 0.4, 0.02), 0x8493a8, x, 1.75, z + face * 0.9);
      });
      label('EXIT', 0.8, 0.3, 14.55, 1.8, aisle, '#15803d', '#ffffff').rotation.y = -Math.PI / 2;
      label('EXIT', 0.8, 0.3, -14.75, 1.8, aisle, '#15803d', '#ffffff').rotation.y = Math.PI / 2;
    }

    // This function redraws the 3D picture
    const draw = () => {
      if (inside && !outside) {
        const { x, yaw, pitch } = walker.current;
        camera.position.set(x, 1.15, aisle);
        camera.rotation.set(pitch, yaw, 0, 'YXZ');
      } else {
        plane.rotation.set(angle.current.x, angle.current.y, 0);
      }
      renderer.render(scene, camera);
    };
    redraw.current = draw;
    // Turns the view one full circle, and stops if pressed again
    let frame = 0;
    // This function stops the 360 degree turning
    const stopSpin = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    spin.current = () => {
      if (frame) return stopSpin();
      let turned = 0;
      walker.current.pitch = -0.15;
      const turn = () => {
        walker.current.yaw += 0.012;
        turned += 0.012;
        draw();
        frame = turned < Math.PI * 2 ? requestAnimationFrame(turn) : 0;
      };
      turn();
    };
    step.current = (distance) => {
      walker.current.x = Math.max(-14.5, Math.min(13.5, walker.current.x + distance));
      draw();
    };
    // This function fits the 3D picture to the screen width
    const resize = () => {
      const width = el.clientWidth;
      const height = 440;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.position.z = Math.max(50, 55 / camera.aspect);
      camera.updateProjectionMatrix();
      draw();
    };
    let start = null;
    let last = null;
    // This function runs when you press on the 3D view
    const down = (e) => {
      if (!e.isPrimary) return;
      stopSpin();
      start = last = { x: e.clientX, y: e.clientY };
    };
    // This function rotates the view while you drag
    const drag = (e) => {
      if (!e.isPrimary) return;
      if (!last || !e.buttons) return;
      if (inside) {
        const view = walker.current;
        view.yaw += (e.clientX - last.x) * 0.005;
        view.pitch = Math.max(-0.9, Math.min(0.6, view.pitch + (e.clientY - last.y) * 0.005));
      } else {
        angle.current.y += (e.clientX - last.x) * 0.01;
        angle.current.x = Math.max(-0.2, Math.min(1.5, angle.current.x + (e.clientY - last.y) * 0.01));
      }
      last = { x: e.clientX, y: e.clientY };
      draw();
    };
    // This function selects a seat if you clicked without dragging
    const up = (e) => {
      if (!e.isPrimary) return;
      const moved = start ? Math.hypot(e.clientX - start.x, e.clientY - start.y) : Infinity;
      start = last = null;
      if (moved > 6 || !pick.current) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const point = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(point, camera);
      const hit = ray.intersectObjects(plane.children).find((h) => h.object.userData.seat);
      const id = hit?.object.userData.seat;
      if (id && !taken.includes(id)) pick.current(id);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', drag);
    el.addEventListener('pointerup', up);
    window.addEventListener('resize', resize);
    resize();

    // This function handles mouse scrolling over the 3D view
    const wheel = (e) => {
      if (inside) {
        e.preventDefault();
        step.current(e.deltaY < 0 ? 0.6 : -0.6);
        return;
      }
      if (!outside) return;
      e.preventDefault();
      angle.current = { x: 0.65, y: 1.2 };
      setOutside(false);
    };
    el.addEventListener('wheel', wheel, { passive: false });

    return () => {
      stopSpin();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', drag);
      el.removeEventListener('pointerup', up);
      window.removeEventListener('resize', resize);
      el.removeEventListener('wheel', wheel);
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
      renderer.dispose();
      renderer.forceContextLoss();
      el.removeChild(renderer.domElement);
    };
  }, [signature, outside, inside]);

  const views = { 'From the back': [0.65, 1.2], 'From the top': [1.5, 0], 'From the side': [0.2, 0] };
  // This function switches to another viewing angle
  const show = ([x, y]) => {
    angle.current = { x, y };
    redraw.current?.();
  };

  return (
    <>
      <div className="row" style={{ justifyContent: 'flex-start' }}>
        {!inside && Object.entries(views).map(([name, view]) => (
          <button key={name} className="plain" onClick={() => show(view)}>{name}</button>
        ))}
        <button onClick={() => { angle.current = outside ? { x: 0.65, y: 1.2 } : { x: 0.2, y: -0.25 }; setInside(false); setOutside(!outside); }}>
          {outside ? 'Show seats' : 'Show outside'}
        </button>
        <button onClick={() => { setOutside(false); setInside(!inside); }}>{inside ? 'Leave cabin' : 'Walk inside'}</button>
        {inside && <button className="plain" onClick={() => spin.current?.()}>360° look around</button>}
        {inside && <button className="plain" onClick={() => { walker.current.x = 0; redraw.current?.(); }}>Go to middle</button>}
        {inside && <button className="plain" onClick={() => step.current?.(1.5)}>Walk forward</button>}
        {inside && <button className="plain" onClick={() => step.current?.(-1.5)}>Walk back</button>}
      </div>
      <div ref={box} style={{ cursor: 'grab', touchAction: 'none' }} aria-label="3D view of the airplane seats. Drag to rotate." />
      <small>Green: doors. Light blue: windows. The first and last seat in each row are next to a window.</small>
    </>
  );
}

// This data holds the four pictures, stored as long text
const PHOTOS = {
  'flight.jpg': 'data:image/jpeg;base64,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',
  'hotel.jpg': 'data:image/jpeg;base64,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',
  'package.jpg': 'data:image/jpeg;base64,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',
  'car.jpg': 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3Ojo6Iys/RD84QzQ5Ojf/2wBDAQoKCg0MDRoPDxo3JR8lNzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzf/wAARCAJYAa0DASIAAhEBAxEB/8QAHAAAAQUBAQEAAAAAAAAAAAAABAACAwUGAQcI/8QAThAAAgEDAwIEAwQIAwUFBgUFAQIDAAQRBRIhMUEGEyJRYXGBFDKRoQcVI0JSscHRM2JyFiSC4fA0Q1OSohclRIPC8SY1Y3OyVGR0k9L/xAAYAQEBAQEBAAAAAAAAAAAAAAAAAQIDBP/EACIRAQEBAAMBAQEBAAMBAQAAAAABEQIhMRJBUQMiMmETcf/aAAwDAQACEQMRAD8A1elH9itE6gMwn5UNpg2xL8qLvf8ABPyov4808RxZlJ+NaXwkALdKo/EK/tGq98J/9nStXxietfE3ppsrd6hZ9lQtOCetYddTuM8iuR5FdibIp4HFESwn1CjYzigIfv0fGM1FTbuK4TTgvFc20aiCUmq2/meNSRVnKOtVd+MqazXTjlZfU9cltkYhSaoB4vmBO5T1q61W3Do3FZK6tVUnjvW+Lj/r1VunjGTOCDWw0TVRdxK3PIrzFbddwOK9B8MRBbdMCtWOfG9tlbNuFE0LajCiiqw6Gv8Adqp1Eeg1bP0qm1N9qmrCsnfxDzs0ooQQOKH1O52z9a5bXWf3q6/jz29jSqgc1C4Ucgihp7jqeaENyGJHNMLRsgDih8CJ1YfunNchlJHU1BO8mTjNVHpOg3KyW8ZBzkCr5ZgF615/4SuJFtwJeOeK1YucjiuVmV243Ydq9wFiY/CvPNTuPOutueAa1etzSNA22sWkMjTMxU5Jrp/m4/7XejnbjFQFuKMaylIPBqH7BKex/CumxwyhGbIqAZLgCrH9WTE9DiuxaTKXzg1dh81NBgQYq00wArUMWlSeWBzR1taPbR4wc1ztjtx42HMib+lD3gUdqn8ty/Q0ri2ZgODmpGrAEKAkHFWEDqhAodInQ4K13YwOcGlZmxYylCmTWa11laNgMVcSLK6YGelVtzYuyMHpOmuW2M7oAAvj869HtP8ADX5VhrCw+zXTSEnGa2VlcIUAJwaz/p26f4XL2sX+7Wd1zmJxV+0ileoqo1KBZQQWGDXnnG691/0456w2mRMbtjjjdW4s1IVaqbeziik4I61fW6DauK3ZXLhy4wWtFJ92hVIolGG3rWMrrOUdY4qBpeeKUjEnFQOwU4NJxqXlIbYD9mvyom6H7I0NYH9mvyou55iNdnknjB68gMjVb+FlxCtAa4vrarPwuP2QrV8Ynq7u+EPyqhN23nFSehq/vB6D8qzE0f8AvBI96ka5NPZnegNGAcUFpY/ZLn2o5+KjUMU4ej4T0qvzlgaNtzUUavSuMKSdK7UA8o4qsvR6TVxKMjiq67i3KeKzY6cayWo/vVktRb1EfGttf2jtnArNXmlSsT6D1rrwcf8AW7VPCNxXNb/w6MQIPhWRi0yZMek1stCiZI1BHarWOPrT2/QURQ9v0FEVzdTZPumqLVm9Bq8k+7VTdw+c2O1WFYG6sp7q7wgO3NXVloTBAXB6c1pLbTkU52ip5iq+hBW/r+OU4M4+iq4xjimr4djBBC5Nau3ti+MjAo5LReOKn1WviMamhKuP2f5VL+oVb9z8q2QtlHaurAoPSn1T5jN2OieR06VZLZbVq4WNQOgpFFI6VGpJFFcaf5y4IqBdEiVs7K0flj2peWPammSqRdJiGfRXf1TFnOwVdCMU7yxTUyKP9WR/wflXV0xByEFXflj2pbB7U1cith09FH3RT5NPRh90VYACu1BTnS03cKKkGnJj7v5VZ4pYoikm0tCcgYqL9WJ/DV+VB7UwxgdqurkU40xfaopdJRuoq+2/CmsvFDGak0OI9EGaBudHeMZiJFbArg9KjkiDDpTU+Y87uY7uFsEt865Es79SSPjW0u9PVwSVB+lVM1k0BJC8VZU+VTHaOedvNTFZk4HFF+cqDBGKr77UVjPBFN0zBSJLgZY1L5sqDGKrrTWoHO3eNw4xRrz+aPSOtE3+GS3co7UHJLM7Z3EVKQwPNER7NvIFXqHdT6dzEvyo6f8Awz8qE04fsVo2YfszWW2N1kZZqO8McIKH1ePLtxRXh1CigVr8Ynq9ux6KoZUHnn51oLgemqWVf29SNVZWDbVAox3BXrVcnpQH2p4lyKho2E7mFHwjpVba9RVpD2qVqCV6V2mrTqg43ShpUzRJppFFive1DHpUDacrfu1akCu+mhVMdMT+Gibe1EYwBirA7a56e1EMRcU/Nd4pkrhFJNAyZxjbnmokUMcVA0hds0XEAi7mqhSsI0wOtNtbfzGy3NQ7jNNx0FW9pHtXJoiWKIIOlS4FLNcJoE1cAruOacBQcpYp1czQLFc4pZrlB2u02u0HTXKVcoO0q5SoFSpUqBUqVKgVI0qVA0gGubRTqRFAwqD1FDXVsrKeKLpko9NBldTtUCkgdKzFzbfaCyAc9q2WsqwiYquT7VkBI8TGSQYOelajPL1URaNJbyli3qJrQ2shiRRJjA7mgbm8G3fjNUN/rxiOGO1an1rXx89tpNNE8Z2n8Kzt/qckEu1CcVQw+J90gSEF1PWj2zdASMvWlliceUrdaRKHhXBq0kGYzWU8NXXmQrzWqBzHSzF43pntSiBJNTaMm2pdQXOa5pfB+tPxn9WVx92quRcy81az/dquk/xKRak2+iogCKnH3K4F4NAVZ/dFWcRqns5cHGatImzipVg0Gu7qjDcUs1GsSZpjtgUunNDzzAcA80DZrgJnJoFtUjDEbx+NNu43lU+rFYnxBBdWweaGUkrzj3rUjF5Y2360T+Kp4L0SdDXkQ1W+x1NbHwxdTzQqZOtLxScm5jkyMk0JeTbmCKetQyXPlRcnmordjK2e5qSNWjLaLdyegp17N5abR1PFEIAkdU9xKZ70IDwKFWmmw7sE/OrkDauKEsIvLjFF0CzXQKQFdoHClXM1zNB3NKuZpUCpUq5mg7SrmaQoO0qVKgVKlSoFSpUqBGuCka5uA70HaRppcDvXCw96BwNdJqLzBnFLzVJxQPzSJBHNRGaMHBYZp25cZzQQz2yyA5FUeqaRGyn01oTIB3oS6lVgehoYwF7aJAG3jiqDWtHhvLVmiAyRWo8URTzqY7ZQGPc1VafpF/GF85w2evsK3P6527089sdPmsLopIOprW2iytFwwAHSrm78NiZwTLtb3I6URb+Hoo49vmux7niltq8eMgDwbu8lM1u4/wDCrIeFIgsC1sUGI6la4eKnUBgNUWktliPjU2oHhqG0dwZGHxrKrmceiq6QftKtJRlaBkT10LHVHppAcGpAuFpAcGqBIciY4q3t26VVouJjVnbjpUpFjHgrXTgU2P7oqK8mEcZqKG1K+W3jY56CsnH4iSWVt8gUA+9U3jjxCIpPskb4YjLkHoPavO73VnORGxFdOPFy58nqmq+N9PsF2vKHbHReaz7+I01o7IFIVj3rzKR2kcs5JJ7mtD4SkxMF9jWsxz+ra2T2ARQcVpdCC29sGPFASx7oFOO1N+0lY1jWp63Ols9y91dBF6Z5rQWMOMHtVHodsSPMYct0rVW8e1MY6Vmt8e+w2oXAggJJ7UBoMZuJTK3OTUXiKXKiJf3jirjQoFhtUBxnFPw9q4jG1QKkAqISJnrTvMX3rLSSlmmbx70twPegdmuZrma5mgdSpuaWaB1Km7h71zePegfSFR7196XmCglzSqB7hU61F9tTsc/KgMzXCRjrVfNfMASqk/KoBPPP/k+dBZtMi96glv44x1FVdzE6IS8pP1qlnM7gqrZXOMirIluNatw0sXmJytRec8w9B5BofS7uOO2WOZgMDGSaOhSFyTCRzzUV1PMIyw7V0ZeMlTz2qV1VkKk44qKIoq7PNG4fHrQMjmDPsyPMHUVIcnnABqGZI4pPMWPMrcZ965IjXH/eeW4HRWoHOkbDLkAiumKJkBB47YNRWEssqyLcRqpU7c+9diadw6Mkaup9DA5FBBcWLyx7obp4wfcVTz6Pq0Mm5bjzo8cgHBrTeSZLXy5jkkc7eKijlUGTckiIgxlhwflV1LNYxjcxIftMLrIG43ChZ7zUG2rFAVI7k9a9AkMbw4kVSp6bhQFxodpJP5qAxSAcFTx+FXUvFj4IdQnmV5yAO+Ku4rcRoFDVPLpt3An7PEqgZyDz+FAG4ZGIeMof83GabaSSKfwu/wCyUVrQcx1gPCF0HiXmt5EcxZqVeHim1eUIGzVXol1m6YZ70V4lBEbFetZzw9IxviD71qTpm3t6MrbkHyqGQeqnW+TGvyrsg5rDo5jiuLT8ZFJVogZR+1qxgHAoILiSj4egoQWn3apfEF15NtI/ZVJq6Q+msz4qXdZXK+8bfypCvBtZv5Ly9mmZid7E1WsSTUk/EjD2NRV3eW+lWk8DxG41PywM96zdbL9FgVtfdW6mPI/GpV4+vWfsCiyBI6CsxJgXflr71r765RLV0UjIWsxpdlJNOZWHU8VjjXXl/wCNfo6IkabscACrK4u4o1PPNUVvHPkKuQOhPtR8diBhpCSazW54rbuNr2YMM7QciplnnhTYG+FGvFt4XgUNIgXNNMQR3VwCW81uveu/rC6ydsuSO1RSswlVAhw3en2ljK13vMLhM4+dVOxdre3c2cscD4VcWu/AEjYJ7mnQWqxAbVHxqZlUnGPUOmRU1qH+TKBxKKDuZ7q2lCmBpVP7yUTPIiLH5z45xx3NTgqWHWoKpdSBR2nR4Qpx6xipbe+t7lf2cwJPxo6aOG6jKSIrj2YZFBrplvFCyywIYwcjyxgiqCUiY9+KckXZjQenRyKsjLuFt/3YP3vzrkk14OTHtVjhc9fr7VATJD/nxTMKoyz9Kguo7sqMOpz0qumtb8k7iSKJas5ZrXPqcZoV7u1Q5TBNVrWs3VlP1pfZpBzj8q1ifVEtqDBj5S5+dRPcTs4OcDuBTYIS8pUN07Yoj7G7ggHB+VOjuh5JDJ6WbJ+dcgRyDkAA8Yoq3sijsW9WOSKPt7cOoYLweaaSKtdNWX/Fz8s1LYwX0E6xiRVhB+7jqKuREioWYgAdz2oUsLmMiKTYO04xipq4M3EkhhlaZDbxCQyCMDPvTbZGEKxCZn29ZG6tU8RTcyjBYdRmorjwK0gY5JXpQk0Ece+SKHEp7g8mjmYlWC8HtTMcJkkke1AyGBfIwwILfe5py28MTB1XD9OvWq601LUJ78wyaU8MAyDM8g7dCAOxqzZ+MhQxHSgjuYzMUG51AP7pwD86W3MpZ+qjjBJFdWUkhZEILcgjkfjVZrUF/PJCljevbL0cLGDn457VRaZWRtrISpGRx0qMhpC4ZXQMcBtw/KmzRGaEQy5ZCo3OD1+FCS30dtdrbCG4faAFSO3Ygf8AF0qGjZ1ZYQIUMjA8Lv25+ZpgiScbru1jEntnd+dM1CG6kZHt5pMDgxBggPxJwTQN21nFIH1iEGZxx5KSSDA+IFVK8v8AAyt5SV6XbD9iPlXn/giLEK16HAMRD5VeScFDr8e6NvlWe0KEC9ORzmtTrI/ZnPtWc0pwL7HGc1Z4nL1tYFxGKZO2CKfG37IfKgruTnANYbFRyZp4YVWQy5aigxxVNOMg8yj4GBAqtAy9H244FRR6dKqNat/MRhjgjmrZOlMuYRKhHehj5p8V6Y+lazNCw9DHch9xVPXuHjfwmur2/pAWdOUfH5V5MPDepm/ayW3Yyg4JHSuvG7Hm5cbKqQCTgDJ9hWv8A2tzbaoLsqyoFKnjk5q/8N/o6kRxLfuMkfdXtW8s9BhtFXymGVHel5RePC7qKwsprvLSKQD71obewihjA2jI+FCCe8iXEUcbY9zUMup6qvSwV/k9c+67TIuNqqOAKiY4JOaozrd8v+Lo9z80INcHiGMf41hfx/OAn+VMq/UWbyFpdirkdzXfs0jvjYSuOtC2/iLRNuJpXjPcPEy/0qzsvEWizxgw3kZA478UTYktNNQKrMC2OmaskhCjpQo1nTQCxvIQo77qet1Y3LCVLxCB0CyDFRRBWTzBjbs/OmNKPMZADuAzyOKkMkbqRHMuccEEGuIWKYPJHcnrQRbDncOSR78A1DZG7y4vWiZifSIhwB8aMKksGBwMdMUNJ9ns9zECMSHlhySTQA3cuoQ6tBHbxSPaMPUEUAA/En+lXG48YHz5oZ7fdbiLezA9SxOSPpXJrcyGPbPLEqHlUI9XzoJo5S7OHxtzgDBzUgAkQh14IxtPNRBixO5cAHjnrXBJJ5pBVRGBw2eSflRUDW8q3SmKeWOEH/CRQV+uRxRjMqKXY8fGm+aAdvOSPaoWe5hiAiX7UxJy0jhMfgKIJCqw9SAH2pvkxFs4GaZZzSTxF5Y1RgcYUk/zAqYADoMUEbW8TYBUdeKTxLkEdR+dS1zFBBIqxuHJ2r3AXOTUqYx0I+lONc2jnHU0EcsQmRoXDBD1IPWoWtreC08pYVMS/uYohU9GMnB7Z6fWmyKShC4JA43dPrQNJiiiEkmyMKO54FMt2VlMsfllXOQyd6kaMlVLKpcDnjg/CnBfSOMH29qBu4sCwJ9hkYqPa42ux9QGCAOtSTEqmR274JI+VMmd0MYSKSTJ5KkDb88mgcc7TtwGPv0pp8zysAKH+PSumIB8hiCTkjrmltYlieAR0xyKBgJj2gkntwCaqdYGkyXSx3tuktw2Ng2OSecdQKmnuQkotbaK9h2v63jtvSR3O5uMfGrBtkhGFJJUlXwRj69qorLvTLd2iEj3rDiPZBMURR8QDR1u0scJZsNGMBFAIYAe5J5NdSEpCipIzKDkmUlmI9s5pQtLIfMeOSLHAjYqc/HiomHXdylvbtNIsjBecRoXb6AUPb3CagCyQXKIhwDKjJu+QyDRSokbsyKqlzliOppltcQ3IYwTRyhTglGBwfpRXmXg9cRqBW8h/wAOsR4TGEWtxD/h1eXqcPFJr52wsfhWL0q4zqeP81bLxCD5DY9qxOlx/wDvPJ67q1PGeXr0i2OYB8qEvU5zRdmMQD5VDeYFZb/AsEeGzRqpkYoWM8cUTE+aEdSM7xVjAuBQaH1ijojwKiiUHFSYpkfIpl1OsEZJNQDaiYljJbGazsK28UzSBF3Mc5ruo3rSyEA5PYUD5EjnLPg1uRi1eC43DjH0pwkJ71TW4kifDHIo3zttMNHCT41MkvuaqzM7DIGB8qmxsxkuwZcqe1TF1d20sRxuYZoyOaEvsCE/E9Kzccj71wpI7460TFO6jJDY+VMNaApE/VE/CmRC0JYQrGWXg4HeqyK93plWIJ9x0ogXCFACQM9KijXjTIOyLaOo2DmoZI41kAa3jYMeMRjj51A12IowEVpW9s8n61BH5qzSyyXsjq33Y8Dan96A1rW2/wD6eL/yiovs9v3hVT2wSKHtpJQzPLK20/diIHp+o61AZ7Wa7aS2eNrpBtYsCdooDDBF281f9Mrf3qNoiPu3N0uPaXP86ibcbhZWkk9vLDYUfGlM8vlt9n8tWP3d6nH1xQdP2kfc1C4HzCH+lD3Y1SVMQawYT7/ZlOa7BeQyv5S3EUkyj1rH+6f6U6aWSOIFITK+cbVYD8zVQ77TqygYnsnx/FEy5/Bq59t1hB/2axk+Uzr/ADU1yQkxHEgifH3uDj8a4Cs6RslwWVTndGww/wA8dqBsmoawSpbSUYKc/sr0DPzyBSOu6gjftNAvMdzHLE3/ANVFK3K4JwPzpJNC0pVZVaTbkqHyQPfHagFk8QJIEFzpmsRbWz6YT+ZUnIon/avTwpLw36kdjZSf2qfNOU4706MpkfiXSnjV2nkjyOkkLgj8qePEWkH/AOPiHzyP6VMrn3NPB9zRcoc+IdIEix/rCDcwyPVx+PanprelyFgmoWpKnB/aipcDuAfmK4VU/uL+AoIItd0macwR6hbtIvVd/T+lTnUbLeE+1wEkZ/xV/vXCqY5RP/KKWyL/AMJP/KKHZ5vbU5/3q3x/+6Kh/WmnPceT9stzLHyR5g4pLtXeZo4UUH0kY5HueOKkIUgBdoOeu0Ggauq6ezui3sBZOG9Y4pp1SxMu0XERxwW3jA/vUgKn9wDHHSmx+bvcyOhXOFUJggfHnmoIbzWrG2gMnnpIegVCSSfoDXRqdtJDnzwkhHO0Ftp/DmiFkBGVPeokVYpZHDt+1PQsTz7daojg1O3aBSXnZgOrwMCfoBxXItSDIWmglRgSQqIzZH4CiBJvLgMMrx1zg/GoRcRzbliIlZCA45Uf9fCiK6LVr1SzrpF2YTkpEsQVh8SS2KPivZ3tlkfT545iuTEWXg+2c1HbLFA08FsqLKMsF8tgvwye/wBKktnugjm9WEEH0iElsj6ihA1xqV9FGJP1aoVVLSM9yoCHsPj86ktry4mto5be0hO4ZbbONue+Djn51FdapYiX7FJJIbjKjyYw28Z5B47e9GeVuVdzMGAwSvGaEYHwquFFbSL7lY7wuPSK2cI9FOXpw8U2tpuiashYxBdQH+qttqy5jasrAmL4H41ePjPKdtja48kfKgdQbFHWv+CPlQN8uakavge2bIo6FeaFtY8UbHwRSkPHDijoeRQDj1ijYSFXJPFRoYh2qSe1ZjxNqRVhFGeT1+FHalqYiQqlYbV7wvIzM+O5J7CtcYxy5YmXUlVyB6n7mor3xNYacpN1OC/8CcmsNqWsz3VwbPSI3ZicblGS1GaX+j7Ub9g+oXKwludg9TVvpz2/gq//AEjOSRZ2oA/ic/0qpk8catIxIuREP8sYrUxfo602GRI5Tcyu3GdwUCrBv0eaLHILZreczqMsFlyabEzlWDXxZqDn9rqtyM8HaoFSJ4kMaoo1XUMD49K2r/o60ckBVmU47yjigZv0XwMS0N1J5eOygkGmw+eSkh8UKUIGuXyN23D/AJVYQeLbhVV7fXpJHPWOVF49+tV95+jfU4QGikjZSfTu9JNU8/g3XYjzYSMM4yuDV6TbG/svFOqt5gW9sZFA3BZE25HvwTRll4jvmn886TDcOVwWiuMZHwBxXlWs6FeaK8ST/fdAx2A4Q+2agtr3U7eHz4LmVY0fb9/IBx7VMi/Ve1/7Vwo6m7tNRtiOv7Isv/pzRkHifSJ22RalEZO6udpH414xbeL9WgbcZhI3uw5qwl8Zi6VVntwoIww8tXB+PI61Plft7THcB08xGVkPcMOaUkzqu7y2YjkKvBPyrxs6vps8lvNaTGzkT76RMyBs/wAqPXxNqtpMUt9Seb07lEoDjHwbv9KfK/b1JL3dGGlilhJOPLI3Ee2ccV2JkYvLEz7m4JbOAfka89tvH13GQLyyik+MblT+dW9r460yYjzhc2p75UMPxFTF+mtM0cClpCq8+pgp5P0qR3WWIhhuRh0PGRVTaa9p944FtfWjKeuWIf6CrIELFuzuQ9PVuJ+Q71Ma0NFcW15viazxbQADfMoxu7gD4e9WCbQoSNAFAwAo4x8qEDRwRZjhbZ18uNBn8KhcG7jG55oB0eJJBn5MR3+Romj4TJGrb5jK5ORuAUAe3FIPFbJJMyRRseZXVcA/EnqaHJYY2kAD4ZyK60hwwU8/EcZoujLW8S6hE0YYI2du9cEjOM49jRKyiqaJ5wCZ5FLZyPLXaAPbqc1MJ8d6mGrdXBHWpVfiqmO55x2oqO4FMa0eGBrpz2oVJc1Kr571BJkHIBGRXCSAccHtmuAjtSPxoILmITQqJYYZ2UggSDAz798VJvbeo2jBH3t3f2xQd/LLDJG7XcMMBIyGjLMxBzgHPcfCinUZDFQWHAOORQcuWYROIljYkeoOSox8wKbZW8FrGRbJtV8MTuLZ49zzTzxjvUcqJIyFkDMrZU/w/GgIDHn8ua7uIAwOT+VRAk5yB14qKe5McUhhheeSPB8pfSW+RPGaAkAB92XJbsScVBcJbyTq9xGhMYBV3Ye/t86ggmvZY4pHijgySXVySwXPGMcZx+FcjtIYrhpYERRP9/ahJY9c7uwqid723N0bbc3ndwEPAxnJOOlPguYpt3kyiTHXHOKEu74WMW6SKeUFiuUjJwe349M0Qs6sNrZQk4w3Gfl70E25M7uAemcYNV9xq1ha3UsVwXjlGCd0bYYdiD0xUxu7eOBZJHSGMttUyEKCe2KguNTslkMbzxFl6+ktj8KJay3hnoK2UP3axvhkHitlD92nI4+AdT5Q1mo0/wB7B+NafUh6TWcUYuh86sTl60tqP2I+VDXK5FF2v+CKinXOajQeFMCpkX1UolAXJqOW5SPoRQ8SSuqEbqFvdS2IVTk1W6jqSoCzNyKpLjVZJM+ShY++K1OLN5idQv8Ay1LStyei1ifEdzczmO1gDeZO2DgdvatPa6bPd3CPOS0jthFq9TRbaLVFnlRdlqn3iO9XcYy1T6B4WttF05bm7k8piuXwPU1HWWqTX7A6XCqQA4aQ/exVHql7L4o1gwwNKLSA9IzjdV899Z6Vp8drC0UMr+mONjz86i+NHpyWUQHmOHlPJ8xsmp5r60jMwiHrlGN0a5asK1/PbqonRZSRwynp9a0XhgSqyzL5awTgkg8uB8KlizlvSymtllt2Mf3dufV99v8AlSu7i4uYIkS0RY0UA7TjPxpQTWjSBraMuxcoN5III7HNDXPimztppIQGcRtt3KoxnvzUXoW77LcRXpQqoGA/OPhmhLdbdrlXS0lG05JhfIx8jUEviqyjeMSQZ38gMfzpkOqWE9xP5SS5PqLq2Sx+VXEtiW5sYri73SFXVmwEnGAvzrO6r4c0Zppku7AhY1ysielXx8q0sH+8MFjnYtj7k64xRwTyyglBDkesLgj4fSruGa8yv/BGjNbpMjXFmsnCFjkE/Ws5c+CrgHNpdwzRk4Gcg17HeXNreSsLyEtsGBjggfChvsGlyj9leTwnsHXIqzkzeMeKXXhbWLdNz2buvvHhqrHjurVgGWWIjsQRivcNQ0m6jQvaahK4x1jiVsfTNZq/tb6ZjHNrEMSk4KXECjBx8aus3jjzmPUrlOCQ4/zCjItX3LtkRQP3gwyGHt8K1A8E6fK5kuNftRnltmBim3Pg3w/GmR4jVT8E3CrqZVPbS2ksODIkjAcFjhsURDfzxbGsb6dPL9I2yH0/DFVOoaG8EpWzuYruP+NQV/I0N5GowAN5TkDgkLn8aHbaWvjLWbcYeeK4XuJU5/EVd2n6QYljjSXTgvPrMbdPfFeYrfMrYmQqe/FTx3O4+kgjrUxZyr2O08X6JdAZujC5PCyoV/PpVoLtJomksWguSRwPM4+FeHLKSCCSPYjtU9vM8bB43aN/dCR/Kp8r9Pbn9IQOyB3HC55OOpx7U05615ZY+I9Vs23R3Zk4xiZQ3HtnrV5a+O5AAL+yB92hb+hpi62xciurcFec1QWvirSLzCrc+W5/dkG2rFZRKuYnVge4OamLq2hvDgZ4PzouK7B71n8yA8inrO6+9PldaZJwe9TLIDWZS8daJi1BgeazjU5L7dlSQaaT04qtN1DcKEmGQDnGcUWsyPhl6ihptyWEsW2YrlsFMgBvyz+FPJYPkuNmOmP61EjqpdTIztnPq7Co23SwtHJtTdx6DnA+tMBW7OCCMV3dmhMMsQjhYqQAAx5NJ8SRtE4JUjBbdjP4cimGpJ5HhVAnlbM4ZpXIx/fvT2RN+5k5xtBUngUNGscMYjUqqg5Ic7sk98mlNeQqGxPCsoB2734z8aDrNDdTkvBP+y53MCqkg8DGfV71PL0Eixb2H3V4BU+/wqtt9Vtt0xubu33KchEcEBf685rg8Q6YS3+9LtUZLcn+VXKmwfLAs8LRXYS4jPVWQYP0qP7EFVVs5TbIByiIOv1qv/2i01mYCR2yVGUVjknp8sihz4ktd5kt2nKOBx5WRkd+v/WKZUtiLw9DtxWqiGBVFpCbSK0EfSsOoHUBlDWeKf7zn41pb1crVI0X7bPxrUrFi5sx+yHyps461Nar+yFRXXCMajSh1PUzCfLj61V755cs7YzQeoapBFcSMWDNnAFVF1rxY+k8Cukjjauri3UOpkbcPjTJLy0tI/3SfastcazcSnAJ+lCmSRhudiTVR6N4NuBqGoST4/Z26Z+pqq8a+JEW3ltLN9zykhivajvAu208LX12/G5jz8AKyumWa6hrBdgCPML4HQCs/rcnS78N2R07SvO/iXcwHXNeeapfSalq0s0jusisRGrHAVR869Lu9XTS9QtIR+18w5KgflQH6TotItRAJLUrJcbZoWRQFfH3g3fuPxqy9scp0ynh7xHcxSCK5AuoieVxyPfmvSdJvrW9UNpkw3gY8s8Mv0rze30OaytTeeWxjlbAyMEd8YrknnWE8Uofa5UOjI3Ke1KTp6w7Ws2Uv42jcHPnIe/xFUWteFnu4mk026UxlSV2nIY/0qiTx0LURWmtp9tjdcG4h4dP71bafMZ7Y3miXhlj94zgr8GXtSSrbKqoEv4b+KO+3b0TYpYAYHsKubK3AYS277QOpz0qysdUstQH2PWoo4ps4V8YDfH4US2jz6VOJrc7oScg/wB6aSfxY6ZDJNEshfzFPcUD4i1HTIxJb21wsd1t8syK+GXPYfHpXNS1trK0t7O0hY3V2WVEjUdAMmvML/Wftl4RauU8t9zS49ZOe3tipJq8uWNXe+Ip7GIiS5hu1hVQ6yxEvntlgeCal0fxTpt1KjXEFzCGxuDnKKT8etYuzWJJldk34BDbuTJnOC3yzR1vJ9mm3gIHUfdYAgg8dK1jOt9EVmdmtLm3kTPpKNhsfKp5oluE8u9hiuF9pUzXnLRtGW/aGJ1IxkHkHnNWNprt5bLK6zsYRwin9oAfY+wxk5+FTFlaKXwtolwrDbLaM558v1KfmKAl8DtH67Jbe8Uc/s2w3/lNRWvjexLeXdxtuAJLW/PTk8GrzT9d0i/wbGdZJD+4zeW/4H+lTteqy0lvHYuY5YFgYfeV1wfzqJ9btIRgFpT02xRk1vrm8knQR3NpbzovRLhdx+h6is/rmmxXgxpupSaZLj/s8ijy2PsHAyPrVlS8f4yF/dG8RkTQydw4a4wn/OsvNp7b2ZdqNngRklR9auNX03U9KuSNQtpldvuTOxZXHwboaCS82NyuT8a0xf8A0GUu4BmSMyIP3hT4bhX+63zB7UW+oNKrLGTvH3QBnJogeHZrq3WZF8u4Y8Dtmh/+B4peOtTluKq7SZgxWRfWvBFGynA46VCVFO9T6ffXls4+z3EifDPFRRxGRulGLZFOQKo0ul+I9RGFm2yjuehrR22qCcepCprFaf1C46VptPZSBRdXiSBlzTweOtDxL6eKIijJNZahy7z0p0l9HZcTTYfGdiAsx+grP634iaGY2GkqZbj9+ReifHPb+dZaeGBWZtW1eaUbs+VG20H5kdaZqXljbXnja3ibyYhE8oyDE7gu59tq5/PFU0/6QLp5doS4R1OGiitt2D7ZzWaXVdKsyPsNjGCOjkZNNfxTIAdhRc9cCrkT6rQr4n129Mxhhuo0VQyiVdpc56DA61GLjxLfBnAktPLGRFLNu8z654rLTeJrqTI89ufag5NauGyTcSj/AIquJrXvF4km5ddOhJ/jmZ8fiTUkdvqKW8kc9xowmbgT7SWT5DpWFk1RmPMkrD/Weam064e5aYFFKpGzckk8fWia1qWd0BibxVGmP/DhGa49nZbStx4nvGyMERgLmsF9rfJx9B7V0Xco6GmGt00GheYrvqt+zKBjaQo46dBURg8MZOTfsfcymsYL2fHDUw3k38Z/Ghr6L0vkA1ep90VR6YcAZq7iYba4PVuoboek1WMg3irW56Gq8r66osLYfsxVZ4luPsmk3Mw6qhxVpB9yqDxwcaOyfxsBSepfHkf7aZ9zZJPNSrZyP1q0WOOPAwM0/IArq4q+KxC9abNDgcVZZB6VDOFVdznCig1MCGD9G0pXgtn8zVb4PtDFazXUoOXGAfYVaET3H6NyYkVRv6HrjdUUoksNHMqyII0ixsA5z71itsjqNw91r2Ym585UjJ7YNeheNdHOr+GwE2NcWRB6dscj/r2rx7ULiSFVm8xlnLblI989TXpP6K9ek1O3urbUZC8pYhnJ+8G7/jWc5b9fjd5cM+P0fNGmq+HrScoVZFGcdeOKx+paUsaGR+ADy6/1rXws+h6rPZ6kiRWE58mF89WxkH61mPGLtbWE0CvnLYGPaukcq891JJFnbeCFznHt/wBCuaZqN3pd0tzYzvFIP4T94ex+FPc7ZSDIXO3GR3rgtVmUsMI35GtOT0LR/Emn+JSLW6jW01E/c7RzH4fwtWy8O6pNbsdK1PlGysTScEH+E14NPBNaiMyIVL+qNgeo9wa9J8H66uvWv2DUpc6lEuVkPBkQdDnuwqWN8b2E8bQaroOqtLDczNazhxBIADtz1X4EVnLIxW8cr/Z1WSZRtLMW2jHOM9z7/GvYkjGrae0Nzt+1Wzg7mHAbGEf5H7p+deS6hbPZymKVJEmjkZGikXhQDjOfifhSfxbO9djYi5Rog+0Dv3J7Vb2bPdOP2WwqwKggHp2PwqtTK5lRvJwpOFHHwrS6WYY1S5nP7M/ujufaiBZPCd7qd49yk0qM3LFeR+FHp4U1CK1eE2un3aSY9bM0bfM4NEr4ku7qcWVlsQMMKScAfAmhv1rOBM185gSH0u24847YHUn2p2vTHar4dvNNklV7ZQM8FHLeWfn7fOq2a1uYmIIJUcg16LHrk0tuotoUiiJH+P6mYe+Ogq8OhJr+lLPcLEZDu2yRLtYY9/cUtJx/jy/TfE+s6Uwiil82If8Ady+tfp7Vs9F8VWOq/sry3ME3A59SE/A1U6ho1vYxSW11an7QDhJ1JUY+XegI7C80lHubRw6suJFbkY7fWidxvZGuIEaPyo7uwb79tLypHup7Gsl4i8HR3Fq+peH5SbUH9rAy+u2Px9x8aqPD/im/srs29wHntS3rRjkr7kGvVtMMXlJf6cVYMMnA4YexqeNTOTzDw9pMduG89QzE5DEdK06lUVQqg7SGA98VZ+INICbr2zgVbKQggq3MT91I9iehqg+1oiNvYqUq7qZjEeIYxb6jN5XCCUsp/wArVPpqLPGAxGKm1yATxrLuBSYMiMDnkcr/AGqq02crt7djVZ/V0kaQyY/CjNwaPAqvlbIDCpYJgRgmoqSOTZJWi0qX86zEp2yZHSrnSZhlcnpVRsrblRmqvxdri6TZfZ4nAnmHJ/hWjIJ1jheaU4jiQux+AryHxBq8urajNcux2s3pHsOwqSLbkS3OtSBWitSUQnLN3Y+5NVbzu5yxJPxqPrTlXNaYLex71zJp4SnFcUERJppOaewxUdAqu/C675rtf/7WQ/lVHWi8Fpv1C4X3tZf/AONRVJHGWwAMmpGRIuXILfw12S48pFSLaDj1EUMzbjyc0Qnfd8B7Uyn+jHSmsQTx0or6Fs75FIwR+NW0OoIeAwrzSW6khUtG5B9q5Ya9OZsOeKxeLrOePSrm/UD71BrfKzdazM+po8PqY0FZai32naXJXtmnyv29Ls59y9azvj24C2kSZ6tmj9KuVePr2rMfpCuMNbgHipJ21b0zLzAtXDLVf5hJzmnrKFG5jgCtuSySRQhdzhR3oV2e5bzCuEH3FP8AOoUdroZ6RjovvUoZZICGJU1Fbzw9MLjwTqFs3qkiDEKB9RWc1tw/hwTmZt82GXDcYx0ov9Heqrb6tJYTkCO6TaMn94VRXk507U7/AMO3oAj8wtbu3sTkVF3MZO63y3rhG2iKPJPWtLoV+NLjhuLYlcgMUPOT3yfjWbdJgLkRBTvkCEn7x56Crc+m2CHC4T7pPTt9audYm7desM9l4p0pYpyySEARPt5U471iPEVvqfh65t5NQsRc29ueLgHO8nPLD2xxVZ4e1N7W8G6WXZIuxlDcHjirjRfH7zXEllqCLLboGyJCCSAOxNMLZWNbT11CcyacoKMchN3INTyadNaJtlhkQ9961uZNA8P+IJBeaRdfYrtvVtU4GflUUlnrlrOLLULfz7X92cer/wC1XUx57LZSyxFB6lTJAz0+Iqttpp9PvYriElZo2DowrX6zcwWOomK2RXx95c5IPwFUr26X8rvEpUD1KTwAe4qsWPXNE1Bbu1t9Sjxu8v8AbxqQdykeofnVb+kPSEubJdRtxvKhd7jqYz91v6H5fGs14E1j7BqAs53xa3PpOT9xux/pXqWnLDMW0u4XKsjBQ3RwT6h/I/SsXqus7jy/Q9PW+06ZscwEK3sUYdfoa0nhPTo7y0uNLv0BktJDGx6EZ+6af4d09tD8TX2jXQ3QTLuQnuP/ALV2YXGmeMo5WZRFM3kSjuWxlG+WBir6njNarpEtrcTW24xvFIqbMclTnLfIcfjQFyJ/tk9tckbLdvLVd2cY7575962Pj++kbUore0kFvLO6xGQnGO7c/LArATtDAk4hLOu9gshHJA7/AFq/iUbBdD7Vs25AXscjPavVfCmy20C386RVbLHYD1ya8k05lFgwCg7tuGIyR8K1FvqsdvbEl9rIOD36VL2vG5Wo15rXVoPLWArLztkYdDXnV+kkUrL5rIyMVZR0XH8xViNejmlWKPqeSQxxQWpzebeb2bcrDsPbtSdJe1UNKluNz2gUSqc9PvD4f2rV+D9Ul0uUWs5JhkPIP7pqXR4ENuT0Hw4qLV7clPtcS4w22UDoD2NWk6bxXiUMGTfZ3Q2Sp7Zryr9IUE2j3rWwJIOGjlA4dD0P9K13hfV43hazvnBU8HJ5x70XrmjjV7KbS7yIzXVqrvZyA4LqVOB8ecce4+NZnVavceUxHzdKaFMGZQZFwuCcHP8AeqtMLdMq8LKN6fDPb+dW9jNDZXKGRJAykp6iMADqMf0oHVLZ4Wlkhj/Y28gKyL02tyB+WfxrbkMt3DxlGPIpqsUfFMjTzEWWIg5APFNdjuOetFlGO+VB7ijNLmKyDmqxTuXGaltHMcnWithrkxi8FahKmcsUi49jXlB616lcA33gzWLdeWSNJ1H+k8/zry1utIlOWpVHFRJUyjviqyTelSfao4pCxINTHkYIrixqucDrQRuPaoiKJYZqEjmhEdabwCu7Wiv8UMg/9JrM1pfALhfEdsD+9uH4g1FnrPPGfMfHZjXSg2hs4+dETfs7qdfaRh+dJlVhkjPHvQ0KpXqwFdDRfwk12WEjLLyPaowrHop/Cosr0W4uQVIIFM0+OKQ5J71XXUp5zxQ9tdtG3oaqrS3XlhMLio9PKeaOQao59Vdhhlx8RQUepPFNuB4zRHqllIIVVlJ6dKz3je4854Cvxqki8UMse2h9Q1MXMaSsc46Cs43LvSB5FjTLHFRxkzuGk4jHRfehwGlbzJenZaIXLEDHFFxaWUfr9sfdqSaNY2YgkZ65qO2BDK5I2YxTLqfczRP6lUgrRAhuJILgSxnY6OChHX51qPFNmvjHQotXsEH6zs1xPGvVh/1yKyDsGlYkgKOnxqy0jVbjSrhLm1bDdGU9GX2NFzYoLG8aTbCEUT8gs373/MVb6jcvcRwo0YQwoE46nHOauNb8N2niWJtW8OlYr3G6ezJxk+4rHPezQyvBqMTiVBtO7hlPx96vrHid5/KDkYPH4VULG7l/KBbapYkDoPeiJwPs7MCHLH7wPSoFmOwhSVY8MQeGHtVZt0Zp2sXdj6YpmC+2M4Nbvwz+kG9LR2175LoxAzLx+deZnGTikrEMCOopYS2Pa5f9mdZuxJG32PUj6VdCCeeOD3qsXwHqulCVbWRL20lYEwt+8B0ryrzHD79xDZzkcVvfDXjPV9MtY1857lFxhJOSPr1rNlnjcsvqp1O2kgvJvMt/IIcjywc498GvQ/DGtNqulwSJIPt1kcP7tjofqKyOvalH4h1NriCDyXmI/ZA5BY9TntVJbatN4e1hmTDDG2RQeCD7Vc03HsfjGP8AWGmWfiDT+LqyO9kB5dR95TUXiiGLUtGstctSdrKisy/unOQx+RxVb4Q8XWE8bWz+pJv4V3bWPuO3HfpxQ/gnXILPVr/wtq9xFLZzyFIZFI2+rp8utZ7a2VT+O549YtYdQtW3CCUxTKOqsVHX8Kyllfm0UygN5sPrj6EA/EEc1ceKILnw7q2oaXIobfIJIiw4cdP5VVafZxX1rduZY43VMhWbk/AVqMJLSaSSKNBGN0uWyRjmipobyS0WQRpJuwuxSc5x0Pw/tU3h1XmSJ5PUqOAw9h0rUJpZmkLoEVCwIGT8qjWMFZ2GpwyI0cICMSueM5Pajzb3Egt5ZeAzbSPrW4TQ4oYjM5y6+okEc47VReQStnCQ2VZmZe45zjHypunzizgjMWI1zggU65hEGj3Mj5KNKm7PxzU9qpmk3nAUnqewrviiVIPDttb5HmXU3mY/yDgUGE1GdraSNrVtt0pO1t2Aw67TntxW60XWm1nQ7S5t9y3ltllXPLKDhlz36cfSvMfEjhjGVBAYY5GOnFS+ENck0q/WN2It5DhgTwh7N/Q/A1c6Y3K1njrRrXZFrFhAji/f1Ag4jfGTj2z1/H2rKXNo36lSUtxA+2ZUJw6nIyfiOa9ZjgtryKXTpOLS+XMTtz5U3X+f9fesPPaXdjeXVvc24iSTMMwUYX6D271JWrGe8LIsk01jMfWp9Bz1B7/y/GptZ017R93Vc9aprpJtNu1YErLA2xsHnHY1e3OoG8slcnIYc5960yrYDk4NEBDuDUECVerO3IdARUWNN4TmjN2tvNzFcI0Eg+DDFeb6tYyadqdzZSqQ8EjIfoa2Vg5jlG3PUEH40V+kOGOVLHWfKHk3i+XcOnVJVGOfmKF8eeIp6EVOqgdQxJq7fQJZLUXdogmgPG+PnHzHag20uVVVs5bJBXByK05gidnWMjPTNNMrdkH40b9gnflg528AGnpYSAEKGBHOPeiq0+YxxhQfnXFtppDgAfjVo9hcYDMsgDDIOOopn6umPO1sUAQ0u4PeNc/xOBVz4W0+9tddsZvKDJ5oG6N1b+RoIaZNnhG5q28PsdJvI7tomZowdo+PamEqh1aCSHUbhvTh5WIAYEgZPUdqGV5QOFFW01i80zuVOXYk561z9VSKPunH86YKvzJPZa4Gk6jbzVsNJc8BOTXf1S/dSPmM1cNq0ntgwwM5oGWJoDmrsKGOcYqv1MBc1h0VErO3TpUHlHrU0RzNt9zVxHppdM4qs4zsgZT8KKtgWUF+cUXeWJjGMEUKnoXBqVeMyiGY8Y5om2HrBP1oAORk0bbFgC2Mmo3asVVQRtB55Gegoa9kDbgjYPw7VKZAI2GeGHT2qqnAXDZORVZ1FuZSV689alRss3X1dvahV5IGfxNTxOqZdulE1Z2NzNaTxywStE4bKsvB6d60VxPo/iaJYtehFvedFvIhjPzrLxspBIGcDoanG4gnGcZIoofX/BWoaWpuLXF7ZEnbLFycfGsweMgjB+Pat9p2s3mnYFrLtHVweVf4YNHTR+H9fQHUrQ2VyTj7RD0J+Iqs48zBIpxCbFwx3nOQRwPatjqn6Pb+FGn0ueO+twMgoecVkbq1ubR9l1A8TDs64omOMEKEhXByMHtir+03JAhTptxVFbBmkRI3UF+zHAHzzWiivQ8Cp5MORx5iDtSkTWEiW8cs8xAlAIiA5+tUVzZSzJ9oRtxY8j2q6RlZcZB56e1Dy4+yXDIpjK5HI6n4VGqqLG9nsmf7PI0bujIWQ4ODwRQ6O0UoO4hlPvTvKdonnUelSAx+JrjDeBx6hx860w9F0zUYfGNlDZajOF1eAgQTyHqRxgn2IH0Iz3oPU/Deo2l0xMQIyfMbp6j1z7fXisPbyvA4kjkKSIcqR1zXpfh39ItvcxxWviCFtyAKt0nXH+b/AKIrNmeNy76F0m0vrKdXMZER5ZWXIcewPSvTdHt7G8t/MW4VumAhwR8x71UWlvp92vm6JqEJ3c7VcIT8+qn8BUk8+qaXFm40Y3ES/wDexxjJ+OVyD+VZvbpLjRanAkVj5NpaBmlO0kYGPiTWGuLO7+0vN5WW5UdgKsD49sEiZJoLiGUjADJnFBTeJ7S6ZELmJP4thJx8qSUtlOgtZJcRu4it09c7+wH96z2u376nqLSgFYlxHFH/AAqOgo7Xdb+2xrZ2MbR2g65Hqc+5qrgsLydt0UUjknk4Jqsst4mH7WMc/D51VpBI1wkKqwkfgAjBbPwrQa5bo9yNxC7T3PfPvQgshfSRxw+Y83I3hsqT25NajnY2/gLWBd2v6ovXC3ERxFk+rg8fUHj8K0niOBr6wbUUAEkC+XeR+5H3WH/XtXk+mW9xZ62DcE200WWySDgjsea9l0u6iu7SO+K7oZl8m7Q+3T8j/wBcVm9dt8bsx5V4otBNCl2oBIXy5Tnn4GqDSZCDJayHleQPevTvEWii0mmtWbzLV1G1iuMqe/0ry7U7eSwvM9HjbBPuOxrUrNmLCaDEW4DpSsZgj4J4NS20y3Nucd1zzVcW2yYz3objSR8sCDWj0+KLWtLutDuSAtwu6Bj+5KOh+vSsjp1wJECselW9pIYmV4yQVOQRUaZPS9V1PwzqciROYpI3KSxMMq2DyCDXpfh3XvDmvlUv7NrO5YZJhGVPxx/asz+kTTFvYYPEdogPmYivVA+7JjhvrWFjuZoSvlsUZTkMOo+tVnx9DJ4e8MPyuqRDPZ8D+dSf7KeH3PGqQHPcsv8AevBk8RaqFUfanYr0JOc/P3qz/wBp5EthP5oluGTY1vLAGUH+MHH5VMv9X6n8e1r4O0Y4xqMLADCgsDj5c09fA+mEDbeIR25FeEjxbdjrZ2J/+Qv9qnHi+Tyx/wC77XzO/wCzwv8AemU3j/HuP+wdgcbbhfwFcPgCzxxOv4V4pbeMzGXMumQOSuFKOy7T79aktPGLMFjmhSD/APW3SN9CA1Mv9XeP8ez/APs/tj0mXj/LXD+j634xMP8Ay147F45uGbbHZSF8fuXMv/8A1Uq/pBljBV4LpHHtdyfh1p/y/pvH+PXP/Z9DyPOX/wAtcX9H8YziVfqleU/+0eUIQovkYjgi8c4+lTR/pLkXcHfUH54K3bDj5Yqd/wBN4/wNZs0ikY5FQX1u7Akg4FHeG42vLsoo9I61pb3RsxYC81THmKQFbodRzWrtJgsYVhzVdq9obSdcjFSQXKMBgjiiJtQXzVIA5rN3i+XOVPWtPu8xgFwaz+vp5d6RQoRW5oy2k/aAdsVXI3NExS7c8Uw0dcyLtGDwOarJpi3zzUlxKc4x170M7AnjpVS11TyM96LjJYOBwpGMUGnJ5o2EYIB7jOPhQgpWKAMx4xyKfE4V98b8M3c5xUa+nJPIPAFdUFQUwACdxx1qKIjlT1u43uRhc9M/GibRgWxjkjrn8arQxLoFG4t1A7UYEkhfZKhRxgkHqO9VGg0u5lt2V4ZWjPupxWkFzbajEY9Vs47hTxnADfWsjaSjy1TewIkzjHpHbOe9XmnXDDO3bk8ZIzgfCpSVDqH6PNC1IltNuGtJD+43A/Pj+VZPWP0ea5pxLwL9oiB4KnBP9K9HgkHpI9+najrWeS3lfM0g3uSccqBt4AWp21krw2aS/sG23dvJG3QeYnH401tWd7UxMmd3BOc8V7tLJa3seL/T0IYdsAj59qzmpeBNC1Bz9lTyWKHad3l4bPfjBqypeP8AHkryAW6RoCqsdxGeGrkEUkhcxgHYu9jnjAra6l+jLULfDWkokQ9A65A/4hWauvD+sWSMr2cuwHJaIbh/errNlV108LbTErK2PVuOeaihYqwwCSDzRCSyQSYkCll6K64OfrWg0m/8OdNT0pkmZCvnMzsgJ/eKg8n5VdTFMl6Y3DRF4m7FWxWm0TxxrOmyoq6jJ5QOGLDdxQM+k6EJxEmru/vLHFuUH2IyCD9DRC+FLVyI7XXNPaUHBimYxn8xj86nTU+vxrrL9J0d7GF1zTbO5Gdv3QW+eMf1qxXxH4Sm2u2iumAR6Bx8e9Y+1/RvreFmV7Qpu+8lwCCPpR0ngrV7Zf8AdoBNu5byZwx+WM5rORuXl+tJ/tZ4cgybbRC7DpvA/rmgr/xreXUUi2kS2seAFVMekd+3J6fLmsvPp91ZylLyCWI9jIhWoF84ySRzRBVThGHVvfNMh9UF4idPs2/diXcML7iqmC/vSqx72KewA/CrbW7cOi7RuJ6Y71XW0alCvIc8buvH960531y9KSsJY4WTgZXrj4k1tPBviY6XGbW7V5LWYANn9w+4rGzRMpwScHoQelWtqGgt0eM+YhJHuSflUrU6enXd/pupaKfIuY5XhP7LbndtPUEGvOfFdlvg3bQSn3iOpU9D9KJ07UbeIIgZFZ+oweuasb6WGe2JIyhHU9wak6W9sBoswiuDDKcA8Uy7O2YkdM0tWtms70lex6+47Go7ltyqw5yK1GKLsbgpIOeK01rKHQGsXGxBBzV/pd16QrUsXjWw0m5tz51ndoWsbpfKlVjk4/iHyPIrA+IdHGhazLY3ocoPVFLGf8RD0YZrVxPkAg0dqmmr4n0T7IMHUbQFrRu8i9TH/UVFvbEWugR6go/Veq2ryH/ubj9k/wAueD+NSTeDPEcQ/wDyyZ1H70QDj8RVEu6OXY4KsGwwPGPnV1p3irU9LQpbXJxnAG49PgQRWmQc2hatDnztPuV+cRFDNZXSfft5h80NayD9I+vAhVuZ8/5ZWP5EmrG1/SZqkrbZfMbgn1bGz+K0OmANvIDhkkU/FDTSjqOV/FSK9KT9IcxybqwikHUZso2IHx4FPTx1o9wcTaTp7H/NZgfyaoZHmcDNHMjLkkdlzk1yWOV2abadhbr2r1JfE3hZ9ryaLpyE/dYLIn8jU6al4PkiMTaXDHEzZKJeSKpb3wRihjyHa2f+ddEbntn6160bLwNckn7BIpPUx3qH+YpDwz4Mk5WPUV+CvGf60MXvgfQTZ6f58y4ll9WD2FX1zbqFJIqyhQLGAowBQeouscLsxwAM1y3a75keYeLlD6hsUdBWc+zFTgZrXz2b3l1JOwPqPFdj0YlhlOK6OalsLSU4xzVN4siaK/UP3XNemWWmqgHFYn9JVv5OpQHHBjpL2cp0yC9amUn+1QrUw4XOKrEMcn3zUdPYfiaYetBInyouE+/YUGnXrRSHJHfHcUIJPGGycDjGakkYoAMY3e47fCoUkXbmPkGpQwkb9rkqSNw6H5VGjoWlifz4WCtGd249qfGWLFskknPXvUTKplZgpVDghQc498VLHyxC8Ak7cnt8aqLK0YgoF7Zx86t7CUKU6ce/NVEflh1Csdqjkkc5xR1sxOzceRnj2PtQaO1mLOdzYyee2M9qsIH3uOGYkAAZ5zVJavlsk8se5q0tWw4KuQQc5QcjFStSrABREjleXOFy3TnnI6+9IMxVCiJu7l+Rj5UJbqPMeaRQJpD626k/9ewovcMqqkbVLBm2/ePbHwqKmhLR48pmVm/hPap3kWUkXUEcvG0lhhj9RQu8CQJGC2E3s+eFPYfPrUiYwxJOScnPXNRUF7oWjaiG8+32sfSd6iQfLPUVmr39GNlKN1hLtbP/AHMmPyatgPgBntT19I6Z+NNpkryDUPAF9bu3kXEUp3Y8uVSjZqrudL12wjMc1vc+XtAPlkOpA6ZHwr3lJ5UH3zxx702SK3uIys1unJxuT0n8qv0nx/Hg9hr11p52giJ853KGif5ZGK0lj4+vEh3yyu4HOJEWT8+D+dejXHhvT7tSr4YMeRJEp/lWf1L9Gmnz/wDZ4IgSc74nKE/Q02VM5RFY/pAhkA80QupOwr5jDHf7rBuKJm1Pw9esWvtPhLOMpJZvkkEcZAwQevY1mbv9HN3Ccwzzx5/jTeo+tVE3hDVraM+XNbyKpxggjmmT8PqtheeGdI1WLbp8+oQHoPMtHcc/EAGqK78CahAQYmjusZyYpNjE9shsVRvoniGF2VF6jB8q44PNRmy8RJg7LsbuRsueP51cqWwdd6Hq1jHEbu2NqrEjdcTKAce3f8Kgj1FZEEawBMcZBGT8ab9m8TzWP2J45WgJLMJCCTn3PJxUCeFdUkCbY0Ukere3Cn881U1NHLaoZy4XcoBUs/OfpmnrryxtG/nMcZwojAA/HrTk8GX2FNxdqi5/cQtj8KJi8D9DK8zA9jwfyods1q98t7MNg7AYFHWej3Fxp6vt6VrdO8DqpVjCVHckZqxv4I9NtDFCBnuaaY8zmtHjOMHI7U+1kMTirO53GYs3QnmhZYQTuUY+FNMXdjNvQDH51Z2U/kSecHdfLG5dmM7u351mrGYxuFPHcVdwMGHNRQ3j7SVvIR4gsYwASEvY1H3H7P8AI/zrC16pp959ndllQSwSKUlibo6HqKxPi7QDo16slsTJp9z67aT4d1PxFEsUlvM8EyyxkblPfofgafdXHnyh1ijiAAAWPOPzqClVRIJnGNp2kd14NcB5GOtMp8IzKgPTNBYx6itzJbwaif8AdolKKFGNmeh45PaobuWBJQtvIXwPU4ztJz2Boa7j8q5kT+FsVFQwe+omSCOExxKqADKxgE/Enrml9tDD1u+R7GgKVNH1O0m1azurTS3j+VHxGDyferXa8o9fA9qabZR2rlHovalgsyMcCjo7fAwQKK8kA1KsdNJxQxQAYrzf9LMe29szngqa9RVDmvOP0wR4exfHuKvH1nn/ANXnkSMclVJxycDpTge9a79H13YQ2mqxX4QbosoXHXrnFZB2BZtvTJxXRy/DHJA44qNT6uRmuuaaOtGUsZouHjbtI/ChEGTx1omLLLx196LBMa54GAM9hUyxsSScAc4FRwhifywanVCWG12BDerjjFRo1gpAjK+oEHdn8qIgi3bhuAUqRuK5x3/GurGABhj88cE1IsW5SuTtJ5H9aoltlBC8ksR0xz0qytSFYHYG7YahLYspJXI9IBxwMfGrS2K7zuRQrKAMLgA5zj8BRBkOWJbBOAMcYxnrVlGCQTzwR0HahYVkChWDAD04xj4/1o6EFCGQlMD7xP8AKpViQ4h3GTjYAx56Drmp4T5jYaQKAuFZunvUCoAnl8lPic5p68jbnnrUaSwTrKpMayccEsMbiOpHw61MruzyMQAhb0qo+6Pn3qBwJAEJ9AYPjPU4H41IQNwBIIHqGOcf86KIB/H+lPBP3sEkkDJPbH/XFQqrMN4Bx1yadkvtUZPOevftioJ43Vi2DypIOOxHapVPpyRjAyfhQqMuAVwAOmDxXXAkTy23FC2W9WM9x+dFGq2D8aR3meNw6qqEgqAfV+dDiUqCwXc2CQCep+P1p8bvtG8gt3IGKmLosSSqQQVxg8ZPXtTTIrptkSKaVQCylRz8efrUCygswwcDue5NOyASVO07gWIHXHagEkgtYzI97ZwLAzqkZC+oFjgbsdOelK7stLt4Gle2TC9QJCDn4DNTlIJgnmRhsEMoJzwDkGuSOqTxCTDu5O07eUwM5+VEyIv1dYlRtgIXAwAxGKRsrRTxaoPqTzRIPTPqGPfrQsRnE84YERBgULdenqHHXnFNMd8i3XgW8Q5z93vT/NKklQq/IAUsewpjDj4UA900jrnccfOs5qlsZFOO9aZlJByKr7q33KeOa1GbHnmoWY5wOarNhU4YVstUsDyQKzl5AVOCoBHetMq9UwcirC0kOQO1ChSOtSxekk9wM1BaqcjIzRkP2W9s5dL1Q/7nMch8cwv2cf1qrtZ1mjDI2VNFIQRx0NBhtd0a60XUHtLpfUvKOPuuvZh8DVdXrX2ez16w/VmpsqSR8WlyesR/hb/Kfyrz3W9Cu9Hu3truIq6nj2I9xViWKanw8Sof8wrpQ5ximjKsD8aIP1+LytScYxvRXH1Aquq/8XRjzdPnA4ls0/IkVQ0HK7SpUH1FGQRTmxVdDc5OBzRaPu61yel04J4qRV+FIKPapVFRTdoHavO/0xoPsNk+OkmPyr0civP/ANMIJ0e2IHAlFa4+s8/+ry+4uY2soIolxIud5HcULmmE13NdHmcJzSXH1pue1dXiqJ46JjXjK9R2oaPANFxAEnrkDoKiwbEgcuvK8A7vc+1F2ySBQJcNhRucdzQsCeZ5ZXI285HfiraKMeWEABUdRmo0asWVPvn8D71ILfcZfLVhDwOT3GM0WsZGAcFcdelPNvhZGDJuABHPc8VQz0sigRKiqPURn1fE1YWybSMgZwD15qBIiAGCnZnazY4yelWtrCTEshK7QSAMjr8qJBERnwVBIYhVDHllA9vmDiiB6YS4BIb04HXn2ptupBXcM+rc/PJPfmi1MhZ23NtZjtTsi+35mstGeWoKkfurtWnPsGGBbHAy3v2FSZXBIGCPzruFJQEE4BPToaNI5N+1fIRVk6F2OeM88e+OlSAEk84yRkUxiUZ5G5XdhUAyx+NTAZOO5oIJylx5lod726kbm/dc+wHXpjNT9lVQFUdlH5UgBnOe3SnjYHG70x++fh/eoOHONoOBgjikTsIAyVC5LHoPhUFrJcTiJpYxENpLqR3LHA+i4P1oggAZwcHHGPeg6kgJXBzu5A/v7U7ccckdeSfamKMOcEdM4rvxHYdPegf5pBQFSWPUew9zT0fC5JHAyagyFZsEs7NkjPT/AJcV0hU3kttLkAsTz8KKmyS5cMcbQMY4+eKUDStCpmC+aRhsd6ajbs46Dj45pRM5LFxsVW4PuMdfhzmoOtIVkVVUCMLyxPQewqbBL5zxjpQt3cR2kPmz+lAMsduQo9zjtU8R8yMMDwe/vminkZxTSoGc05iFyWOABkn2pOTujATcGzz7cUEMinAC4ye9RSR5HSjCgb2OOlRMA3CsD9c0TFRdWwbqM/Os7qWmKQcDGa2jxbu4xQVzag54rUrN4vNLi0aJiCMUP5f7ZXXO5QQTnqOMVpddU/blsbSATXTJ5jZbCxr7sf6VS3FlcQnMk0YPskRI/EmqyZEoTJAwWJJ570+wfypDblW7srE5BGen0zQrRXJ6TqR8Y8f/AFVzN5E2THC+OAQxBx9aC6iULuZTgt1q3gns9asxYatgbPTDckZMf+VvdfzFZuG7kH+LBKgxyQu4fiM0bbyo4zGylSf3Tn50FXrng6e0uTFGMsw3Iuc7190P7w/P3FZmaxeNykwKdskdK9TtdQ/YCzvoFurFjkxscFD/ABIeqmle6D9tQyWIGrW/70bkJdRD59HHx61dMef67FJLoOks6+uIywn4gYYHP1rNkVuptHt7ndBY6h5bqT/ulz+zZT34PBPyNUWoeGr+yb9rC49sjg0ZqixSxRT2ssWQ8Z/CoNpHY/hVTX0Tbx7WFWUSDqKZHEPap1wOlcdeqQ8DAp4YAVFurm6oqQtWH/Syhbw4rfwyrW1GSayX6UU3+FpcDO1lP51Z6zz8eKVw101zvXZ5iHGCOtdXuTXW5xgYrqjvQSJRkQGQehA5oWIcH4CjIV5zio1FjZoytGcZUgjOen0q5ijyn3QQTyD7d6rbSFZPLbDIEfLPn04IwM/nVxZq4yJOACR6emM8HNRU8S7zuABUkBcdRSdVExDDDBRx1GO1RXmpWlr6XkXdzwOcVWSa9GWzFGTz1PcVRoI1bblSQg5x2Jqxt42ZV2IzADqBkdOayEWvShgfKQrx6T3/ALUTB4gu1ABA2EglASM4oNrbna6sCODnHv8AOio8kZfBJzk9PoK89tfEOoMxETxLEDgPID1+g6Z70Z/tJqSbjJsyhG4dfw9x0/Gpi62w4KoSWJXJYCn5IZQo5z6mJ6f9GsR/tVfAYxGQevGO9SxeLLkhi0SehSxA6kDqB8amLsbMlQryyyKqr6mz1I74HeuRZkUFFf1LuwRggVk4vFxfAmh2jBwRzzipo/F1u6ftbd1J6gHOP+uKYbGmDKJBESBJjcUI5Azj6VJjkc9OcVnI/EdgyyGJdkzYAO3pzg57nvR8WvafLH5gn2oDzkdCTjn60XYtQoAyOFziuYGST1PUnv2oWPUrSTlLhCPnUr+TcAIZARuDEAjnByPzFQTEjAOeCcCu47dfhSU5wRXQPvjnGMdeooprIJFKv3ABxxmnlAxUkAkE4+tcXaNoA47Y7UnV2I2tt5Bx8AeaDojVM7cgZJ9PUmo4nna6aMxkwBM+awxls8AD5VMEJfJPHGQDgZBrqq3o9RBB9WR1qDghBjZJj5iljkN0wT0+I6VyWN5E2xSFeeXzyOmcfnSknCzRxPHu3kjIPQYPJ+HT8akQSGZWDjyxklTyfnmipeBy2OcDOOtNdpNyGMK6Z9eOw9xUqdiAOTyelPXG04AHuBUUPbukzEqjI5UEhhzjmueWluv7iJnPH8R/pRZUBtxPGKY4VpSFClhjdkdqIgMYMgYE5xyO1NeLOaIOELLjhVyABXQoYAjkEUVj47Pd4p1eNshpLWFkYDGB6hx9eaH1bTp54ibwrJIRglRgD5f3NXmpxmy8QaXdgkQzB7SQZ4BPqQ/iCPqKsrqzWRD6fka1rPzryy5tTE5ODQxUsMECtpqul4BIX8azU9qYyeMVpz8VokeAp6mB3YDDtVgJoJiBdKfMPAni4kHz7N9fxFQFOc9xTdpB47VQSLhreZIZ2Db/APClX7sg/oR7fhmj7eaSNxLFIyOp9LKcGqaZRcQNDISFboe6nsR8RTdKu5ZGeO4c+bEdjr2J7EfAiiNcdWs9SUxa3ZRXRHBmUBZB8/f61HHoMDqf9ntbki3f/DTPt+m1sqaqUwGLe9PYZ5qYunz6RrqyNHqGgW9wF5Eqr5QYe+5Tt/Kqe9tNNinMV7pl7BKoHoWWNxj4E4rQWesajZDNvdyquPu5yPwNGtr/AJ5BvNO065kA++8Az+VU6bMGln2pAV0KScCuL0Fk09VHU10KFHPWmM2aI6XHQVnf0gpv8KXmR0XNX3ANVni6LzvDV8v/AOkas9Tl48BI6U0ipSOMU0j4V2eYypABnjpTQMmpEH50E8CZYfE96PhUbcAdTzUFuox05orzBCu446YA9zWa3FpbTC3tm80r5Tc8j+VVl/rUsvohJRMYOD1oK4uJJiTk4HQdhQwBbtVS1IrM8m58sTyc0REnAIFMiiORxR0MJOBihI7Eh6gUVGQuPSDznmonkgtwDNKic45aon1XT4yAZw3POwE4oqzaCK2QAn9kcmNwCQw9vmOhFDqS7szZAJAUHqAAB/ShP15YrwJJSvfahpp16xH7k+f9H/OiasAvUY5GKXlgnOPyqvPiGy2+mKZm7AqB+eacviGxz/hzA46EDr880NHiMj5+9IR4oJfEdiSu+KZePUdvT+9SRa/p7rlzJG2ehQmhosRjqPfIpwiBbkkEk8mh/wBcaaek4zjOChH9KlTVdNYSBbtFdl2qwbGM9evw4oJArRtlJCQOd4Ug5z0+WKkR5YiNkjqO2DUQvLL1f7xHjrkOCKIxCckSIwH+YGgli1K9hIKTuee/NTx67qcaALOvpU7Q4zn4f86BWELtUMC2PekYmVmyMDg5ourmPxTebVDwq7AgjHGaOt/F0bKDJbspIyox1H9qypTj+XNNeOUj9mRwATntzUyG1uYfE+nsfXuU0amtadMhAnB+DV54yHPJ+ZrhVwMgbvfNTF+q9QhvbaVtiyqzEdjwfl+NTQ+XsRVCAqCFGfyry5XlU5jcg/M0Xb6jexsNk8mM555xT5X6enAbEyFyeuB3NODSYXAU5I4z2rz+38R6imAzhh8asoPFcnHnQhsexqfNa+41VxCvqcYYnA2MeCOmPlU6xg7MrtOPmfxqgtvFVo8hDgq2BxirGDVrGT7s4yeBuPvUyrsHlTs2q+WAAyefxrk3pVSoyQeB71wPHIhELqMrgMDyKlgVlgVXk3uByx71lpW6/YPqOmyW0QKyPho3/gccqfxAruiX3600uK4K7JcbZYz+7IOGH0OatUGR13A1nr1ToWrNfjI029YC5x0hl6Bz8G4B+ODV/wDEvSwurUSKQQKzGr6WRuZRx8K2noYDkerp8aFurdXBBFJcS8ZXl1xbssjblwOx96gKcGtlq2lA5ZV/CszdWksOeDx3FdI5WYrmSq6f/d9Ut5R0mUxt8SOR/WrzZkcdaqdaTb9lYdftKY+uaqD45vTkYJ+NERylgKFKlRwKkjdSSAwLDqAaAtvUhGcfGuKhCjafxNRKyrxnHuKmVsjr+FB6iqZpMyoOOtRzXCoMA0GZ9x61xejRRck1zOeB1qCMsxGOlFIAvPeg4qdzzQ2uJ5mjXaDvE38qLzk1Hervspl90I/KrC+PnVlwSBTCO1FXCbZ5V9nI/OomWurz2IMYNPTrSIp6L0x1oyMhYAbj0FRzSCVskYAGKaxIAT45NPVQYwmO+c0aMTdyAcBhg0RBAWbAH/KnQQ7jgYGOST0A71W6hqBmBgtiVgHVu8nz+FDwXc6jBbHbAPOfp1wo/vVbPf3UpO+dkU/uIcChQSxCxglj0x3o+20iWQ5nYRj8TRO6A3KDnGT8a4ZW6DgVpbfQ7RRyrSH3LcfgKlL6PYlVkih3dwq7iPnTVxlQ754bFcAYnjJrWNrljEQ0NipUHHMSgEUrfxNFEhWSxtmHJ2qOPqTRGVMTgnuAcZFIROSML+Nau38W/ZrZ4UtUaN3LNufdnJzjBHy6YpJ4rgXBXS7Tbnpk/wBqDKmNwPUp3d+uRUksDpMUQFyMFSAfbPStSviuHav/ALms2A9TjqGPPuPl+FdHiC0lQ+ZoatucH0PjA9ulBkQ0qtuUsGbqR3rirIVZgrFV+8QMgfOtg+vaa1wEm8PRbCCQgLAk9znqflTzqvhzymV9HuYWPpO2UkMMZGfr2/lQYsMR7/hSzg4z+VbCeTwwWSKGOUK2A8rYYg+4HHH/AFzRBsPB1w6rFf3MO7oZIg2MDvg8UGMSSQMNku1gMhtxBFFLqN2EBinkVv3z5ud3twa1UHhvw3dtL5OsCMI+weZGct7nA5xXV8D2U7H7Jq1nMN2MiQrjjOcn+VFysxFreoopAlDDOeUBoqPxPfBmeRYXY9SykE1bN+j+6+yfakmh8rPB81ST7fjQz+BNUUuFQkL1K4YdM4zmnSZXF8VERKz20TbuNquQRj5ipU8U227L2kinoxBBoGbwprEcJ3QP5Zw2TGfjjtQNzpF7bN+0tuCQu3pgngUGoTxDpMw9ZaMr0LKRn8Pwo6PUdMnI8u5jJx2bmsGbO4EeTbSZBIJ3ccGofL2/4qyKffaDQ16bCIp5ERHBRvvMCDgfKnQxNNvECFygLMAOgzjNeZRsYjuilwc45yOvwoiHUb+ISrDcyAMNrAydvb5UXXo/l5wxDcHgg8f86cODwDWEj8Q6vCAG9YUHqp7854+Qo6PxpOZM3FurDgelug+FBs47meLmORx9elH22u3sRAMhx/mFYuHxbYyffWWP5rnH4UfDq9jNwtwoIbb6jjn25qYu1ubXxU/AniGPdTVvDren3sTRTY2uMMjjIIPUV54jK/KsORwc8VOsdwkXneW/lZxvxwPrUvGNTnWzisLqxT/3Ncxz2oOVtblj+zHsjjJA+BzUx1G5QEXWlXiY6tEBKv8A6Tn8qyVpqE8BDLIw+Gav7HxAxwJxke9ZsanI+41bTCMTXHkse0yNH/8AyAqpvF0+5BaG7t3/ANMoP9a10N5FcJ6JMj2zQl3pljOSZrO2kJ7vAp/pTVs1gLmGKHLGZAB/mFUE7rqOo20VufMht38yWReVyOgz716PceH9NVi8em2Qb3+zr/aqy80/r6QAvQAAD6AdK3K53jVCyAjpmmJbrHnauM0bJA0faowDzkfKqyg8septo+dPj5QFeh6VOAMc13aD1oNozFz8amt7QsctU1tbhcE9aNBAGBXLXfEHlhRgU3BogkU3ioqIDmnOMxOPcGnjFdA4NB4Dq0Pl6ldLjpK386BZTjmr/wASwhNdvFx/3pNU86Yx2rq42BdvNPQDPPtmnFcdqcR+zyKqGxgliaLtoBJIFJCDuTUUKcYojzFtYJLlwMRDIB7t2FQV+s3WxfsUOQT/AIzfyWqZz2FSPIzbpZDl3JJJqLHeqz6t9IiEcbTBUf35ww+VGR3waIysgSJeCWOT8qpE3rCTyB0+dJj5MShjluqr2X40NFXuoSy8FmiiPRFPqb50A0oAxGMe571GSWJLHJPeuUDmZjjJ6dKbk12uUCFKu0qBAkAgE89aWT71ylQODuvIYipBdTqMCVwPbcaipUEr3UsmPMkZtvTJzinm7kYHdtOfeNf7UNSoCIp9g5Cv/rzx+Bp4ufWGVdv8W1zz+NCUqA9b+dOFmmVM8AN0FGRa9qEfkqmpXGyM5UMc7T7jmqYqyhSeAwyKW49+aDV2vjHV7W4Nx9st55JPU3mIDz05yOvFWFt471CWWeS8sra+jl5kR+gHTgE4H0rCHB6cUjnuKG1vbbxlp006rqmnBoVJbbEipj+EDABAHzPyqzTU/Bd/F6jLbzEdZM4B+nFeYbjS3E8Uw16hHonhfWC6adqUayKOkoGGPTjoetQXv6Pl3oIJVkiyQXUYAx7/ANPfFecBzjBJoiC/urdgYLmaMjkbHIxQ2NXeeAr62jeXY8aA8MTjI96q28ManCuUUsgyc4yKjtPFuuWokWPUJZEl++sp3hvxzVkPH+ptAsEltZkgbfMWPacZB7H4UOmdm0+5SVoTEpkXBIXjr0+FDyBoztcEAdAVrbz+MdGvlzeaRNDPjaXguDgjOeR35AOKN83whqi+i/WB9vC3EbJz8xkU1cefQ3dxbn/d53T2CsRVzb+Kr6KKOCRhLGjhyrkjc304/Kr288DefF5umyxXSkZDWzB8fPnispe6NcW5Jct35ZSCefaidtZYeLbGf03aGBsfvcqfka0VrKk0YkhkV1PIKnIryBg8T4I5HUYomxv7izcPaTNC3cA5U/MUxZXs1tNLE24P15wO1Xlnqe8BJT9a8gg8azxKourUEjq0ZwG/tRsPjuEEboplGfgazjU5vYCwcZB4oK4hDZyM1g7X9IVkqBTM4/1JRsXj/TpP/iFH+oEVPmt/cXlzZA9BzVZNZrgGMk+4K4wajPjbT3OFnhPuS2Oamj8R2E45khPxVxV7ZuUG9uwIx701gynmrAX1lLnDKfkwNcLWx7/lVTG1MgApvmVHjmnYrm7Hb6W80wCnAUD1Y1IpJqJRUydRUHkfi+Hb4huuOrA/lVFMm4DA4HvWs8cxbPETHHDIDWeljZnxt9IGQa6OVVfl88imyLhlA47mjTHk88UO65mPsDiqh0S4HFA+IJtq29mvHHmP8z0H4fzq2t4wzgNwO5+FZi7uDc3dxcn95vT8u1Gagx5kwQdM4rjKWchFOM8ClCSh3jr0FFQg8BTz1JrTJygRxgyD0xjOPc+1Au7SOXY5Jom+f7sQ/wBTfOhaiuV2lXKBV2lSoOV0UqQoFSXAOSMiu/Wlx7ig4evFKnN25B+lL6rQMrtdxz1FLHyoG0qcrbSen1pBuegPwoHTH0xjuFqOp7pg7qwB5Qdahot9croJrlKiH4BGR07/AApbaap5qy0iBLuRoGIBxuUn+VEA4+ormMVop/D8sa7gNy5xx2oV9IlXjbkfCquVT0qsXsHUcqTj8aga1YduKIG3Nt25O3OcfGuq+G3EK/H7wzmpTAfam+SfaglinVDujeW3bHWNiR+HX86uoPE+rwWX2aV7e/tM8eagkKk89T6hWe2Edq7GXjcMhZSOhBwaGr55dI1iR9h/VshTP7Ri8Zb2GBlc8++KqdQ0q804I9xHtVwGR1OVbPselLdDP/2lSr9poxz9R3/nU8V7e6cnlMwms5DnbnKPj+R/Oiq+GQfcboex6VKoMJ3Km9M8o1STwwTv5lij4bJaH+D5HvUUEoB24z7VEX+m2Wl6lGGiGyQcsjHpRUOgW2oM8xnEpJwNigADt0rMYeCTzbZirdwO4rT+EtQj+xPAjKsoJbb70aVtxoMc2p/q+wcF0G6aR2wkYHXJ+FEXHhW0itw6auST0draRYif9ePz6UPokrOb3cfWzbm+OCT+GefpVjL5hcl5GOepLZ4oKy20K7bzFjnKTRnDKH/Ag9xUp0rWY+FupMf6qs9BYwawIATtaM8EfdHXH0NaZljz2oPQRTgRUAY08E1yehLwa6Ki3GluNQTCpEPNQKTUydRRWA/SHHjVYJPdMVndmR9K03jseZcIc/cJFZ1OmPhXSeOV9BNEByR0quVcux65NWtzhQxzg9KrwBnJFVk2+l+z6XcyjglfLX5n/lWUf0xquOvNX3iOTFtbQD99i5/kP61RyDzJ1Rfgoqs30+2geX7o4FWKwrDB6vvN1PsO9Gw26wRBVHNV2pOERgvYbR8z1oZirkYySMx7nNNpUqIWD7UsV0EjoacJHHRjQMpc1KZnIwSD9BXUnKnlEb4EUEIzSyRRX2mE/etY/oSKXnWh+9bMPk9ANuPTNdDsB/yonNgf3J1+RBrvl6ef+/mX5oDQDGRjjOOPhXTMx6hfwov7LZEZW/APs0Zro06Jvuahbn55FACXyc4H4VzdnsKsP1PK3+HPbP8AKUVxtFvgMiJW/wBMin+tBX0qLbTL5etrJ9BmomtLlPvW8o+aGgZI4bbjsuKZTmR16qw+YptAjXK7XKK7Renzm2nWVTjAIoSpSCoA/GiL79fuFxmpU10Dbnr3OOazfWu8j50w+q1i6xbygF0XPfI61N5+nz8MoBxwR2rHqxFSxzFe5ph9NT9msnjG4jIPOO9R/qq1mJ8uTH+riqJLohuvWiI7vBxvNMXYPk0Rc4Vxn2qGTQpQfSRzTo7k5H7XntzRcMkhLMJTgnnngUMipfSbiMH0jHXimJBcQqysm6JvvI3Q/wDXvWmignl5U5JokaXesOIQfkKGMJcQSWriaEsIyeD3U+xpwYXm5mULMBkBf3v+dblvDt3NEwNruDDDDpWS1vw/f6IyzyQyrbs3okI+6fY/9c00sBAbo1MYORgMp7moBM0MwlhJVwe3eid5lBkjIWUD1r/EPemLZvMWaJQ+5iqj3+NVEsN00Vz9stdoJPrib8/pV9F4j05Yspo7vckenMx2A++Mf1rNzabdwEB7eQMOvFR/ZbjOBDL9BUGw0Tas0t9ezxC4m4CK3CD2q4N7E3SVMf6hXm7QXEZy0cq/MGm/tB3k/Chr6X2U4DinZpvNcnpdC07bSXNdJNBwCpo+tQjOamSoMF4kbz9TvYf/AAwp/GqErsU57Vc3Led411O367rdWFAXEe0H4cV0jlVNeHKkc0Io54ou66mooV3SIOxIFVGf19t2rCM9IUUY9uM0HpUfn6jGMZwdxp9/L5uoXs3+c4qbw6B9pkbuFwPrVZ/VvKyqxXJ71n9Sk3Oq/Nj9aurxsAhT1NUTRtd3rJGM84+gqLltyIDGwAI5U9CKaa1Nvp8FvpzSzkDaM/Osu7bnLAYyc4rPDn9On+v+X/zzXKVLn2ruCTjmtuLn40qcFJOADmuBSQT7UHBXPrTvxrlAqX4UvrSoEfhil+FL8KR+lBynZZe5H1rlIknrQOWeVfuyuP8AiNTJqF4n3LqUfJzQ1KgsRrWpx4C3kvTuc11tc1Bhh5Uf/VEp/pQEnUfIUw0BrarcN95YD/8AJX+1N/WEh6xW/wD/AKVoOugUBkkyzquY0XZ6mKrjND5LHnuaewCKI+45b5+1cAyOn1qo4Bz0p4UmuqvHTmp0XnpkGiI1jyPjUkcO5sYohIc84xRMcOSMDHyouBWsSqoc5Ln0gHmufZCOBknrxV3CqiPlcN03DqakjtC7AIpJPAAouKOOBu6knHHYUXFJdfYjakL5TPvPp5LDgc+1XVvZKxBYYUnqB0oyLT0yx4I7AgjP/Ogqbee4jI2MxHuKvLG/vjBLN5gSOIDcWPU9gB1JqeDTVI6c+2KtLHTYYmaSSzFwyrhBuxtPvUUHHrl/ysecDgEjrTbmfU9SheGb1xOMFWGQfpWgtdKQ+oqck/dI6VZw6eseAiYYjOeMY+VTZFkteWv4BmlcPBKICTnHUfSr2w0/WNGtltIJNJYRDO9rTc3Pu2a3LWePTtBz70ObAKOFGO3FT6X5xk55Nc8vzJrfTHT+I2b4/nUKz6gr4Nnox/8AkuP61q/sCRluPQ3Lrv2g4oea1to5FiYMJmI2KFyGHc5+FXYmVnjeahj1aXpDD2xIKHa7lH3/AA9pR+PmOP6VqjaEZUDJxgcVDHaQEHerD2wOKHbWbcVzbUzfCo8GuT0OAU4LSFPAoGBea6xwMCut6Rmo1JPJoPNDcbP0myLniSDbRerxeVM4HQ1Q6u5tf0mwOx4ZgPoa1+vwboywHI5ro4/1irpRuNMt8LJuP7oZvwFTXIyTQ8h2Wl0452wt/KqjFE5ikY9WarXQEPlSSe7YqpbiBfiavtGASwXP7xJq1mG377RnsoJqms7n7NP5uCT8DVjqz4ifPfAH86pqlmzFnKy7FhqeotelFXcsajlSe9Ace1IAE8nFPaPC5DqfrSSSZDlzvK7TBjuDXSR2z+NSxW0krBUC5Puwqc6Vd54i3fIg1WQqMobJLj5GkMEnBf6VO2n3ajLW8gHyqJreZPvRuPmpoHIisjEmXj2WmKFx95h/w00F1yAWAPUZPNdEkgGFcgfOg6+Now5PwK1xcAZ3gfSumWRlALkqDXVnlHAbj5Ch04wHp9an6dKawA6MppzSu5BbBx/lFLzG9l/8oodI8fEUiPlTi3Odo/CuE5/dFByuV3FLFA6X7w/0imU9zuIPsMUygVTwKFUyt24QHuajjTzGAzgdz7CpXbPpUAKBgZ7CkQwDdk8k1IiEDPNcVOnPFTKpyAQa0mnIoPUVMi9gBTo4RwetGxQD0gH51FRxxMVAXAyfrVgtuY44nYA+axCj5dakhhB6DtRsUJyOOgx9KNGQ24wKNhtuwHUVNbW5wDjj41ZW9uCaiIIbfPXOasYLUD9xTkY+VTwxYAGBgHPNGJGAAc8e1S1qRHDZ7PvKRj3qxht1AU7RtPQ1HEp2M3GF6kkYH40RF6uhGB1JPGKlakSghbryAY3wM5V8nHyoqNFZ87PVjkigo1SMO0aBS/JIH3j2zTxJxiUcNx8GrLQ5Cr7SpHpPqyCKkkiUldu4Fh97bxig4HigQlF2rnnBJosTqQEfLZ71GoZ9l3hjtJ9twAqJ7XAPqAx9MUYMMNxHJXG3PGKRRXkXKpjHzNNMVE1szHaYJHx2K8ZqPyVR2WRJuOnlx5FXIDPhX3HriReMU1oWeNPJk2YzncMk1dT5RCT3ru4UMCc07dmo2IDZqRSKFQ81JmoJHwetNUd6aDnvTiTig8T8dTeV44SUfuFD+delXiCe0Vuu5M/lXlv6QT/+Kp/ggr07QpRd6BaTdcxgGul8cePtYe8QxzyKfeg7z/8AK74jr5J/mKvNfttlyzDvVNcLu06+QdTAf6VYjCv/AIMY+ZrS6VCq6fFNM22NVyTWac5ijHtkVaLNJqCW9lFlYY1G8iqxEWsSiTaRwHYsB8KrKO1Tm42r91BgUDQKlXaVB0Yz0qWOTa4/xAPZWxUNLPNBaRXTKPT9sHyfNS22pzjdulujg9gDxVSr4/eb6GkkjAnDsPkaDRfrZfKclZXYDgtbqR9ahj1S2eIGe2gLHt9n4P4GqhbqQIy+fKAR0B4NKK6lRQBM4A6DGaC1l1DTserTYWH+UstM+16I/wB/Tpk/0Tf3oGW8lkh2tcMwDZ2la4t5KM/th07oKIO3eH3/AHb6P6q1OW38Pv01C5j/ANUAP9arPML7GaRM56FelOkkJH3oD/wYoqy/VukMf2etIP8AXCwpw0O0cfs9bsW+DEr/AEqkQbn5KDPv0omOHIPqtT82oLP/AGZkb/C1HTnH/wDkAfzrv+ymoAZWewb5Xcf96qIoS8ZIWE4J6vg1BLhWK7Qp77Tmguv9mdQz/iWZPwu4/wC9Raj4fvtPtPtNwIfL3BQY50fJPwBqnopJCsSBj0+6v9aDhHlJsB9R+9/amqBzmulcmnpGSRx1qsuopPai4Y88YrsEajG5ck/lRcMWMMAaLI7DDx3x71YW8AyMj8aVtE204yAeozVnawDuOajTkFuGABAB96PgtyD0+lTRQAds0YkY4yKCOCPbu9yfoOlGptTaW43HAJ7moUB3YAOOevapVxgMfvqSFz296iiUIMgI6qCKIQ5Y5PBPYdBQkb4IBJUdz7CplfblVY7TyeO9RRisCMEA89akM6RKzO4C5yxJoW3DSSKgcKzcDPc0vtRNrJDF5Utyp+/t9MLjsc/e+VFHCUEDoN3QDvXS5IAMjgKegbANV6EmONZpWlZerueSfepkmVeQ+3HwzmmLoqQifAZ22LyUXgH2yeuPhUy3HqHBA988VWNLIdqiRlUdQvG7509HJ5qYaNu72VTCls4MjybSh6be5J7cVKt8fPiiUFkcEEgH0475qrmv7a3yZpo42xye9Ut7450yzRthL7WwSDxn+tMPpuBcAjKMfTztX+tOtrh8uJV2gH089q8tn/SDM1r5lpHlVOM9Cfxqnl8d6rKxZWK/ANUxZb+R7JtrmOeBTipx9+mYYdWqNnBTmnkHFBC6Z7gxqeB3qxEZKjNCI1yKcTwfeuGM0woc1B4f+kIEeKJz7qK3f6Nbxbrw4ICwLwsQR3ArEePoz/tNKCOCgxQ3hPW20DV0kcn7PL6JR7D3rrmxwlzk9C12ENIc1nY4PMmkgUczRuo+eK1uqBZoxJGQyMMhh3FZtn+z3UcwH+G4Y/LNSLfXmEqNG5Vhg5rR6OsdvphmA9TA7j8a0niPwg1xf3CQf4Tft7ZgONrc4/GsdLPqOkRzWEsaFSesiZI+RrTHivviRdOD7D+VDhdzBVPXpUknmzyNI+WZjkmm7Dnnj50NGTaRexKXMQZQMkqc8UBUyvPGPRI4H+VqiIPcGpN/WuV43wsGlgg9K5gV1cAgkA/A1WXAD0xSoizuPs13FP5aShGBMbjKsPY1Lqlxa3dyZbOyWzQ9Y1csM/DPSh1gKuVNbGKOdGnjMsQPqQNgsPnU2oy2lxOGsbVrZNuChfdk+9TvcXJm6EpE13aaW01UczSzSwaWDQcB5p2/ttU/SuYpYoFnjoK4BTgpY4AJJ7CpljCep8E/w9h86GuQxZwzf8IPeuoNzgnJz7c0mYuSWPNSxRnqKrPpwh7MT5gJBUjpRMUXqC5x7n2p0cXBY545LGiEi5wM/hRZHYIucirCO3O5Aq8nlvgO1dtYA3Xjj2zVvbW3ABGOBUaRWtsOMg5HtVrDAB0HFSW9vtA4zRYjAHIB+FQNjUKwG04xnPtTnIDqBnrjrxz/APan4ymex9xSXG4Bxlepb2opudpHJOetdGSRnj51wJtIAzj+lPVVJJ6+n270RzcMZB6+5qRWYt6PfkHpXEjA6Dg9qeqkEDA570U5ZMFcZBPWngqoXbxgZIC1GYyyKFbBByakRN2V4VSMEE44qKRYKm93VI1GWY9vpTkkZlZE2huPU3Yd6B1S9i063P2+REhwG8osMse2RWE17xrcXn7KxVYowT+0xy3x/wDvVxNbfUvEFlpUZM8yswH7vQ/1rGar48ubhvLtF8qMnBYj88d6yMt1NKGEsrNvOWJ5JNQ5x04omrbW71pXQR373IIy7bSgz7fGqpCAwLYIHam5pVQWt86AKgCgdfj864L1/wCFaFpHHap8xr75f19Rq2ewpk7gDaoGTTGcRqWJ4FRWpa5k8zqO1cnbRNtaKDuI578UYSAMClnauOlMzzzRcImmU84rjLxRHiv6Rkz4kJA/7sVjLxSDnNbn9IwI8QoccGPH51i7/txXWPPybHwL4lSSJdH1J8DpBIx/9Jq71KzMcjZHWvJlYqwYHBHII7V6F4W8URX8UWm6mcTH0pMx4PsDSwl/G/8ABd9BqFqNOucfarUYjJ/ejPb6VD4v8JW96hcIA/y61m7mC70q8S6tyyPG2VcVs9J8Qw63aqx9FwCVeI9QR3HwrPfsdOrMryy48NzQSMqx528+1Vk1gRwVHPwr2O+sILxSHUHNZ6+8P9Wj5FanJzvF5pJYLnlB+FM+xoBwGB74atpdaS64HlAY5J7n51WzafIS5ChB2CjIrSMtJAFH3v8AzKDTfswPWOM/8JFaOWxIwCVPc8ZNRLZqsytIm9A2SoONw9qCh+yx9fLA/wCIimtZoOzfRh/atBfRR3E2+G38lBkBdxb86glsioG/HTgA9KIpGsVCBiXGf9J/rTPsY/8AEYf8H/OrgWZPTIPxpgtfWMrn37Aigq/sfdZgfmjVz7K3/jJ/5W/tVsYCchF2r1wO1RPaPG52vlcdRzQVptWBx5sefk39qlFkuBuuIskdg39qIeJvj9a6u4xMo5Hc45oBWs0U4M2T7KhriW8ZP7x+Zx/epRCzMMNnHapEt3ydoGB3zQQbNmQuAPZeKTIC3oBAx3otovQuVwR0Cjk1LFANg9LB+oNDAMcPPKg+3NGW1uSAMZNTwWqqMEGikiJIHtxkCiyG2oeEsFCnepU7lzjPt7VNDCT0HWpI4Cev4GrO0tc4wOBUVyztDxxirmGEIoJySe1KGJI/vEY+Pai1KgnP7vPIqK5ggMEX1DGM9DmnGPnzCMtt259hXHOQjFGyDxg8cimMw8zfyWCgHB/65qKcSFl8vBxt3E9R7YpY3K65/wAT4cgVxy2449PGB/enJjDBl6cDnjHXNVDwASAxwSMZNPbaCNqnHTd8ffFMWMsWKlcDqTxxXQQCM5xjrQTRqcL/ANc10d93PPPFRliVGWwAMEdqi1PUbXTbdpLiRUVTxk8tUUXtRVDyEKEHU/Gsnr3i61sC9vYsZZiTuY4O325/pWb8S+KrnUJGgg3RQKMDDcn51mCfr8a1Izb/AATqF/c6hOZbqVnJPA7D6UITSJrlEKlSo2z0y4uwXRQkQ6yOcKKKCqWC1nuXCwQvIx7Kuasc6XYdQ17MPog/vXJdfvSvl27LbR9NsK4/Oglh8Maiyh5xDbp7zSAflU36g0+Pi4122VvZIyw/Gqpr+R4wsmXcfvsxJqVdVIAHkqcfGsW8vyOnHjwvtfQ103nMIUPHfFH2lv5MY+VVNvDKtzvbIX2qyNw/QA4rLcFYJPIprrQ7TN8ajaZzwM1FF0snGDQFxdNDCznPA6VS6V4hbUb6W3jV8RfeOOKprJ/pLspRfw3YX9mAQT7V57fn0j296958Sact/psiOvJXrXhWpxtCXhbqjFa6cXHnMV2BSQ7W/qK5TTWnNqtK8UTwWxs9RLzWr/vBvWvxBrU25trtor3R7rbLGNwPQj515ckhU+4ou0vZbVt1vIVPtUq7Xr+m+KJICsepqoY8LOBlWJ9xWgtJYJIF2Or+7IAAa8e0/wAQyyp9nu2jRVX0sRkVdWOrCJlltJjC+eR+6T8qz8tzk9IktY5lIcA59qrrnRlbJQYqmsPFRiGLyPcCcl4/7VorPV7S6H7GZST2zg07jXVUVxo5U8g4+NAS6dtH3COwyK2xaNxzjmoJbOOTkY/CrOTN4/xhpdPA4wcVFNC7KqMcqvQAYxWwn0/LDAwB1JPWgptOwfu1dY+ayzWoAG5CVHcDFQSW49uvt2rWN+sFdI98Ytl6jB3n4ZoO6tVlmMiRFFI4Xdux9TV0sZlbbqTj5GoJLYFsAtx2JwDWiksSegIqE2BHUFqIz/2Vsr6ePekLcFxHtIPOT7Vohp7EAY4qUaeAOR1+FBm/1edw54znA71LHZbR6+vxrRGz2ryM/DFMa1J5A5oKJbfa/GMDuf5U/wCzqCML8jVzHZ8+tCp+NSfYlU5zu9xQUgtycZWpY7YEkHAPxq2a13AAZHYfCpre12spKhsc7TxmooK3tOOBzVnBb7V9qciLGu/72cAADpUs8eUIJ9PTpU1Ue0MwjYbk+8SemQelSF1wq7dxPAx+VMlWPoVAOTj/AJVCTsLcAEknrRU772UxyArgjnucdajDKTuByC3JX2pjbgwztAwCQOTz0rrr6ZD0YKSoA6n2+FEPyV77xhnyB93Hwp4bKkkZ4AIxyc1EjMAAxG7AwP51OGDEEAcDHA6H2oHFvUAvXOM0TFjGAisxPBPahGlWJS0zBUA3ZPAxWL8ReLt/mW2k5WNmyzk5Gfh/ehuNBr/im30lJIoVMk7bht7da841LUrrUpjLdyFvZey/IUKzs7FnYsT3JzTSaqWlkY757U0mkTXKBU6NGkYLGpZicADqaltbWS5ciMcD7zHovzq2sEUbodP5YD9pcN/9PtRXLPTobZla7Bmn6iBei/6j/SodenlMkUTkqAmSinCj5CrWNVgHpGTnk+5qi1mQyXzZ/dAFABSruK6FPtRDaVP2N7Vwgg4IoPpsEZz3qUJ3zUA3EUhKeQT0rk9KR8NwPwqMnbyagMwV8ZyfYU26n8uEyNxiiWqfxdrJs7IpECZZPQgHcmjPB2kmw09Wm5mk9ch+Jqk0qQa9rpYx7obXoT0LVv1QRxgdKl9WXrAV83oZT0Irw/xzZfZtRkkUehznj3r2zVcCM84OK8p8YMsoZWGeuDW+LnzYA02usCGIptbcXa5SzSoruSOhqe3vrm2DCCZkDdQKHrlBaW2qSB/2rsq45KjOTR8GqRLD5pu9j4OEAJOazldzRW60/wAW3tsEzJ5sYOQDzWjsfG9q4C3IMZ9xXlNve3FsjpDJtDjB4GcfD2pfbZ2YmR95P8VDa9ztddsriMMk8Z+GeaPaRGTIAJ7CvBl1FU2+UJIj+8Q2QTVxp3iO8gdES+GwncPMPC1MX6ewNEvG3GScc9hQ72agEDGenWsVa+OmxIs9s0h3g7oyQCOh6e9X9h4w0y5yjOYn7hvbFO12VZmyHOBx8fammwXGduT1qa01S3u4yIpovSeMNnNHblb2GKi5FVdR2sZt4LfZLPJnfsfPl8Z5HX2pv2ZV9bI7heoXg/ias44o1ffHtDN95lGCT86fsDerPU9xTTFRPbCaRivoUcKuMD/74qMWvBBGQB1+FXhTcgiO0KMkYFcWLGNnIYc4HGP601PlSm0AUbVOP81c+yZAGMYH4mrwRZxwMY79q75AUNnqAc8GmnypRZkA+kA4xk9qelrsOD7d+tXH2cekY+8OcjOKFurRrh45HdUiUnCKmMn501flXfZykh9PLnLd8ntUcxUgMCMZx1q0nhU7VZegypJ/65oCaA7WAGGI9J9qJYrrgjIIYDnCnH4iobgNtBBBIPQc5HtRMyEcNlsHjP51AUPkkx9yuFzjIP8AatMoS5GAcAkjHw/65pyhuSSc5zjNIoFVyVJ5BAzU0ceMM4xngYNA5VLYGPunP41DqGo22m27S3bBR7d2qr17xDbaSDGjebcY4Qe/ua8+1HUbnUZzNdSFm7DsvyoLLX/EV1qzlNxith0jB6/OqQmm8Us/AUR3d7CluPvXM49qcJGU5B/KgbU1vGjZeViEXrgdfhXBczAYD8fIU4XlwBgSHGc9BRU5kkul8mDZHEv7m8DPxOetF2sN5FFsji3DOfS4JP50F+sbteDID8Cin+lSLqc+MGO3b526f2oiw8vUBgi0mI+C5oLZDNM3nPtkLYw2RjtzTF1Ig+q2tifcRbf5EU37ZAzky2UWD12M4P8AOgK/V+ZhCm1nIzgOORUh0e65ItpD8eMUKl3p27LWUgx/DLwfxFELeaZtwDexH3VwaGHrpVyvW0mpHTZn5NrIfrT0v7MAbdV1BPmucf8AqopL612jOu3Q+cZoY9vwxGUOK5LGQNw6+1OjZN5XP0pssh3EDtXJ6DIlXzBkde9UHjHUFgiEEWDJJ6UAPc96uzPlXboQMCvPrFZNe8XEXjf7vA2FBPWnZsb/AMJaTHpunIMAufUze5q4kYseDXEeG2iClwBjvUSzwEkiZcH41FV2rnETZJ+deXa+rPcPgZFel69d2cMRaWZAPnXnepNDdyH7PcIc9Oa3xc+TC3tq8cp9JOfahCpHGK1NzavnDMpx8etAy2sWPvKD3Fbc8UeKVWM1gQNylT8jUS2hOcnBogKu09kwxFNIxQNpV3FKg5Sp1cIoOUq7SoHxTSwtuhkdG91OKJtJlkkCXMuxOSGIzg0HSoLP9YmCZxaSy+WGOxjwSOxIq5svFmo2iK8VyCrcEM3OayddoPSNN8a3rkhrNZiRg+XwfnxVna+O7FpMTeagAwdzZ5/DmvJUdkJKMykjBwcU9Z5FI9WQDnBqYu17fbeJ9LuQBHdICw6P/KrK2v4LniGeEnkffrwxL60YTPJbssmMRqh4zjqT161211XyUbKSGX9yQSkbfp3pi/Ve9xzh1cBm44YjqKek8caFnJ9K5AHJbHQV4npOvX7Sskd/5T4yu/gMfn8qPg8a6pG0jG5R9rdWb73yzUxfp7Ckv3QwH3Ru5713rkNhuSflXmNt461CS3eWS3ieNPvPxkGi4P0hqIQJbY9cFsGmL9xv5VUnAXv3+VCTxDGAG9gfjWXj/SFp+3Dxuvt6v+VTjx3pjIWeOYKP3yuF/GmU2LGeEqcOM/T+VCSxRiaSVV2Bj3bjHyoK48c6WV3KHbJ4PX+lU1742iulEFrZsctndjHTtzVjNxoJ1S3iLzyKmOSQe1YvxB4tXDW2mndnhpe30ql1q91i/c/a0lWMniNVwP8AnVQYpA20xsG7jHNVHJHaRy7sWYnJJOSa5TxBKQD5b4JxnacU9bWZj/gyEfBaCGlRa6fcuQEt5cn3FEJoeoSS+UkBZx94gjaPrQVlKrRPD+qvkpp9y6jusZPzps+kXcX2cfZbrdMMgGEjJz0HvRFdXQPn86tf1LqUEuJrC4jYYOySE/P2qKXTrhW9ULjPOCuKCvKYbAII9xXQp5x26mjGtnQ4Zcbe3tT4dNeVT6ZN24KCF9Az7miARtyd5YH4DNcfaXJRSq9gTnH1oxLGR8hcDaCec8/LFRpbSTOF3xj2LttH40xQlOYHPOOnap8kwmLdHt354A3E9OvXFRtGwJUggg9xQRr1GRn4Uj8eT70dPYtCQEZJyFDO0JLKoPucdulD+U3QnHwFB9IDSkMpIc1MLGEHDnNPhlMj5AP9qeZNz42Ywa5a9OBo9LhDsxHBpW+hWENwLiG3RJAchgvSirqdljxEuSaEha68v9odp9qdp0PvI4J49kgyD8apv9nrKNiU3AH2Jo7MjdetSguI+V5FFyVldZ8MWlwjh3cr7FqxlxoltASsbHAPBr0DXLm4xiKPHuax98r4bHQ8ke1bjlyz8Uf2VVk/a7sEVX31hAshKueenNXbyJ5G6XHtgVXzQIz5ycHkA+1VAttpqSQtulO4c4qpu4WhJLE1oZLlINoRMkdaqtRaOYGTuecUSzpTumec81GV560VsyCQKjWAufbFaYDkEVypZF2sV64pmOKgZXc0qWKK4aVKlQKkBSrq0CxSrtcoOV2lSoOV2lXKDtcNKlQdBIGATinxzyR52ORn8KjpUE0EwjlRpVMkYPqTOMijDqmbOa3EZ2sxMYLZCA9qraVFETXk00EULkbI+mBgn5nvQ+aVKgdvb+JvxqRbqdG3LM4b3B5qGlQEG+umADXEhAOQC3Q046lesu1rqUjrjdQtKiDP1pf9ruUfWuJqV6hYpcyAtyTnrQlKijjq98QN1w5I6NnkV0avecZkDYOckZP41X0qC7tvE+qWybY7qQEdCJGH9aNj8d64nW7lPzcn+eay9doNpD4+vyMTrA//AO7Ajf8A00VH40EgxcaPpk47/wC7rz+GKwNLp0oa3jeI9LmvY5JvDNqIwpU+XJImSfkeKdPq3hWTP/4emRgpC7LptoJ98isIssi/dkYfWnC5nHSVqD0l9a8JXUIhkgv4Acbni8vLcDjOAccdKha18HXIC/rG/iOSTuhViSe5IPNefi8n7sD8wK6L2Qfup9BihrfHw/4YmYCDxI8SkeoPbEbvng0rfwjo8gYp4jsdoOB5kbg1hBfkY/ZIa6L/AB1gQ/U0On0eZdmPLb8aekoPIXJ71DIo8rDEDHYU6MekhWyvXNcnoGgNsyFBP8qglySW3/SovMdcEZJPSn7CcBxyeagSOyerqo96luJC6AgY+VDyhmby14x+dOj3qMMPoapql1mdBC208/Css4JRpGYYPdq1epxoJJAoAZux6Vmb1HAEc6hQcgt2rUcuSpt7cSXITblCc+9E6hbWKx42P5o/OuxzrAu52AWPo470w3n2mNsAFgcqSOtVGdu0CudoxzzQN7abUBRWINXUqXJly0UYDHjJrl7bSQHdK3DDOAKoz32Y8blI45qw0K5isbkGe3EsDcPmuIJJMnjb0JNCj9lMVWQYHPB4pZsJ/wAbpniVLSPU3NjxC4yB7GqwbNuPzo/UFM0i+jjHY1BBb5Vtw4Hek6icu7oQqopoPbFEBNz8JxTWRlYqyYPtVYQY7mkRzU+1i208fA1Cw5oGGuqM0jiujoaK5SroGa4RigVKlSoOUqVKgVKlSoFSpUqBUqVKilSpUqIVKlSopUqVKgVKlSoFSpUqDlKlSoO0qVKiFSpUqBUqVKilSpUqD6WdR5fnTZ3+wqE6gJmEMMRQFeuKOePy4/MY5AHT3oGTKZdUIlbgNtrk7pFfYRGGL+zHtRIlCNy2XA6ioEQh13Y5HIqdY4kLNuGG4JoQ8qS/mDnPemTrnCtnHuKmO1FVVl3DsKGzKm52I8sHJNFVepomwzRoGZP4j1rIXMUs25xKWQn7uOBWu1W9BjdYFJI+HT41mbsTwRxPO6/ZCctKowQfjW45cgS2KakyK6thBnCcZ+Yrv2aSON5II8BTtBz1FGz/AGQXAEU033ABKOFOaFXT1CYGoqRk5gP3s9qIrbm3AVXcklTuxnmuahcz3ECz2sY2J26kURPaXEaq049R6EHtVcNkllM8NxJEUPAI4YVRWyXNxdkgKq57AVFHazlnCxjgc5FFW8bov2lSDHjLsOoqYNazWrSPKySFvRk9aCr8ljIpQHKjkA1GZJCWjGAj/CjkwsqtE67geSe9EyabcOrToqrGeSQKaYpFWEIQjEuvaobmZ5gu5RuXiiJLPajyFgpHOc9all09pIRNbD9mo9TMeTVZVUpYthz0phDIeQQD70aLdnkVto2FsbqnuILcs8bP+0HCk8UT5VD47Gko4NT31sbaRUbHIzkHNKGJWt5GLcqelDEAyOcUnbPzqQROyEjoKZsIGSMUDKVdxXKBVyukUsUCrldpUCrlKu0HKVKlQKlSpUCpUqVAqVKlQKlSpUCpUqVAq5XaVFcrtKlRHa5XaVBylSpUCpUqVB7/AG/iuyvJUtbS2upJW9QzEQSP6USusvGzRjS712U9lBx+dUP6PbEw209/dRP5rMEjyf3R1raPLFt3lFAPsfUa5R6L/wCVUXGrw20P2u5tr+KNOXbyxgfTNOsdfGpWzyWWl3joOhcBN3xGTVgLmCbLeYGjA5XqKeZCpCxqPKYeoEYP0oK64vdSGxIdDlLkZOZlwB86EtdU1mTzY7jQcIOhM6jNXkHmuxMkxEGOF/pQ+obUeLayBM5HPB+vaqVQm91GcM36jmIzyRIo49utQG4FzDLaLpUpQt6YZZRVneXjeWC5FqrH0MXyKp4pbqMvukFw5B8pkXYx+VViqO5jvY7h4ptHk8tnGBHMOTUN7fyGZkTTXiKnAJkBPyzR91Jd2WpCXzHSMsA8Mjjfux1Hwp73Nqsmxg8mwnEjYGT9O1aZUgke5gjf7DOskbFSxm4JqFL+by1t3s1Fvu6SHjNWcTXV/bs3kg7H5MeFwf60y60yGdROtwEdhnAOB9aCvF7bMDarpJAPGRLtBoR828fmLY5hHGVlB2tVo2n3F9arBbu0iKOgTlz7iu/YLuytN1zC5Af1CNfu49/eiKY3v7JkXTVVwclmbpS/WtxHEYxa7Ay4I3nGKuhZ2hvGLvJuADRq3c/GuansncStHCBBjcF+8TRcUcDStEo+zeYpyAoPSoJfOhs93CqGOY81ooLeWXz5xblreNeCONx7g1W3KQI6JHsZTyY8k7fqagqvtPmOJkgUKMenJIzUjmQzu5tIgXGeSTRSWCyQPMsyxAcBN2Dnsear5Ekmw5L5H3j1Bqsh7mKW4cBtqlRjrRWmu2mMWkigk3DgS1PJaRGAGKcB4xnaT94/ChoE+0yZut20tyFWixDc3ck5dfJiG5sgquMUKUkyfT860sun2ccYcTAEDITNVU5ZiZfMXaeGTPNIlitO8jbsAI+HWmbWAJK0SInidS6yKG5UsOMURcB1wyhXQjpiqkVxViuewpu046dKMhQ5KMGCnk8dK5PApL+UxfuMCgGiLMwVQCT7intDIFyVAHuK5Z4F1EDn72OKuNSe3aMrApjePhtx6/So1JsUhJ6YFc/dxgfOpHB3DoQaaVGeCB9arJlSwwNN93H1NN25Ap3lHOA3JHahDHUoxVhyKb9BXcEk5pbTnGPwoG12nMPYYx2puKDh60qd26UgpNBwZ9hSpxXC0tq5A3ce9A2kKfIgU+lgw+FR0HT8BXD8qVd4x0oFSrldoODIrtcpUCzSpUqDoPNdLZ6ACm0qD6f/AFd9lTEQTCYCrG3OKFuQ0inh+PYDk0qVcpXosNsrdLQiLadhHRR+9k9aJu2BZF2EqBnfu6fClSoQoHj8thIzg8+nBGKimhdbVzbqoQ9FA4P1NKlQU1vctE720m/bEMEsM4+WetKadDGQYVMByFnPDClSrTDPGOVkguJrQzK7kF1IBb24PJqwia3NiLaFUF6DuwqlyBnvSpVUBJLcaf5sstq+JQSsbjPw7djTYLUzXvmXNtF5Eql1iTGAw96VKglid9NlVbViZnQk7WO34D2qtS6W51HzYY5LWUMBIpfcJGPzpUqA8RyzagFe5LlQd8ATdx+Hao59FjuLmKaF0WNwCkanDHHU4PelSoILDRZ7OAyz3JhSV2AZz6evf40Bc2SfaXVnDWySHc+CSD9KVKhUF0q2EnlyaezYXIyfj15qFrJmzM/mRnAMahcnDUqVEMaxtLxpIt/2WRGH3lqaC0itWLJEJYhgGRsgdeaVKqArhbUTSRorGQykJu9vaqy4gO5CE8sx8OhWlSonqTynFzvYBgqj0NkZzU7afDMJbieRYCCSqKCV/HrSpU0kNuIx9nIeTYEA24z37Uz7EWVZfUkZG0nIABpUqCiVjHcBlPKvkH61prlbKWKSQSotyWAdHzyD3FKlRASafGroDIFLE7S3Rh8KFmjhR3AQKRg7TSpVSoYdjT4mBjjPT2FNkUq4G3rz70qVERKjnJCjj406LlipJ3E/KlSoiUQDKM2EDHBL54+NMKBC4Yhj2IHalSot6N9LKCFAPTiueWrsoiByeCD70qVESRRDcQUUEdfMbAFMjjB3bjjHQjnNKlRUeznnGe4pBd24g4HxpUqDoicKHKZTpXCmMBiMjtSpVBwpl9oGCTSkhkicpIpVh2pUqq50bj3zXNvXHQGlSohYPXFLilSoOjg+9KlSoP/Z',
};

// This component (a part of the screen) is the main app with login, pages and booking
export default function FlightApp() {
  // This state remembers the value of "user" while the app runs
  const [user, setUser] = useState(() => read('fx-user', ''));
  // This state remembers the value of "bookings" while the app runs
  const [bookings, setBookings] = useState(() => read('oa-bookings', []));
  // This state remembers the value of "email" while the app runs
  const [email, setEmail] = useState('');
  // This state remembers the value of "from" while the app runs
  const [from, setFrom] = useState('Kabul');
  // This state remembers the value of "to" while the app runs
  const [to, setTo] = useState('Dubai');
  const FLIGHTS = flightsFor(from, to);
  // This function changes the From and To cities
  const changeRoute = (start, end) => {
    setFrom(start);
    setTo(end);
    setCraft(bestCraft(start, end));
    setChoice(null);
    setPicked([]);
  };
  // This state remembers the value of "date" while the app runs
  const [date, setDate] = useState(() => {
    const d = new Date(`${today()}T12:00`);
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  // This state remembers the value of "passengers" while the app runs
  const [passengers, setPassengers] = useState(1);
  // This state remembers the value of "message" while the app runs
  const [message, setMessage] = useState('');
  // This state remembers the value of "page" while the app runs
  const [page, setPage] = useState('Overview');
  // This state remembers the value of "choice" while the app runs
  const [choice, setChoice] = useState(null);
  // This state remembers the value of "craft" while the app runs
  const [craft, setCraft] = useState('kam');
  // This state remembers the value of "extras" while the app runs
  const [extras, setExtras] = useState(() => read('oa-extras', []));
  // This effect runs automatically when the values it watches change
  useEffect(() => write('oa-extras', extras), [extras]);
  // This state remembers the value of "codes" while the app runs
  // This state remembers which trip you are about to cancel
  const [confirmId, setConfirmId] = useState(null);
  const [codes, setCodes] = useState([]);
  // This state remembers the value of "currency" while the app runs
  const [currency, setCurrency] = useState(() => read('oa-currency', 'EUR'));
  // This effect runs automatically when the values it watches change
  useEffect(() => write('oa-currency', currency), [currency]);
  // This function shows a price in the chosen currency
  const money = (euros) => new Intl.NumberFormat('en', { style: 'currency', currency }).format(euros * RATES[currency]);
  // This state remembers the value of "picked" while the app runs
  const [picked, setPicked] = useState([]);

  // This effect runs automatically when the values it watches change
  useEffect(() => write('fx-user', user), [user]);
  // This effect runs automatically when the values it watches change
  useEffect(() => write('oa-bookings', bookings), [bookings]);

  // This effect runs automatically when the values it watches change
  useEffect(() => {
    if (choice) document.getElementById('seat-picker')?.scrollIntoView({ behavior: 'smooth' });
  }, [choice, page]);

  // This function counts the free seats on a flight
  const seatsLeft = (flight) =>
    freeSeats(flight, craft) - bookings.filter((b) => b.flightId === flight.id && b.date === date && (b.craft || 'kam') === craft).reduce((n, b) => n + b.passengers, 0);
  const mine = bookings.filter((b) => b.user === user).sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = mine.filter((b) => b.date >= today());
  const spent = mine.reduce((sum, b) => sum + b.total, 0);
  const shown = FLIGHTS;
  // This function checks if a flight has already departed
  const hasLeft = (f) => new Date(`${date}T${f.departs}`) <= new Date();

  // This function saves your booking
  const book = (f) => {
    if (!date || date < today() || hasLeft(f) || seatsLeft(f) < passengers || picked.length !== passengers) {
      return setMessage('That flight can’t be booked. Choose a later date or fewer passengers.');
    }
    setBookings([...bookings, { id: Date.now(), user, flightId: f.id, from: f.from, to: f.to, departs: f.departs, date, passengers, craft, seats: picked, total: f.price * passengers }]);
    setChoice(null);
    setPicked([]);
    setMessage(`Booked ${f.id} to ${f.to} for ${date}, seats ${picked.join(', ')}.`);
  };

  const next = upcoming.find((b) => new Date(`${b.date}T${b.departs}`) > new Date());
  // Spending by travel month, from this month forward
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() + i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { key, label: d.toLocaleString('en', { month: 'short' }), value: mine.filter((b) => b.date.startsWith(key)).reduce((n, b) => n + b.total, 0) };
  });
  const top = Math.max(1, ...months.map((m) => m.value));
  const places = [...new Set(mine.map((b) => b.to))].map((to) => ({ to, count: mine.filter((b) => b.to === to).length }));

  // This function opens the seat chooser for a flight
  const openSeats = (f) => { setChoice(f); setPicked([]); setMessage(''); };
  const taken = choice ? takenSeats(bookings, choice, date, craft) : [];
  // This function selects or removes a seat
  const toggle = (seat) => {
    if (picked.includes(seat)) setPicked(picked.filter((x) => x !== seat));
    else setPicked([...picked, seat].slice(-passengers));
  };

  const routeFlights = next ? flightsFor(next.from || 'Helsinki', next.to) : FLIGHTS;
  const featured = routeFlights.find((f) => f.id === next?.flightId) || routeFlights[0];
  // This function returns tomorrow's date
  const tomorrow = () => {
    const d = new Date(`${today()}T12:00`);
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  const featuredDate = next ? next.date : new Date(`${today()}T${featured.departs}`) > new Date() ? today() : tomorrow();
  const shownCraft = next ? next.craft || 'kam' : craft;
  // This function opens booking when you click a seat on the dashboard
  const pickFromDashboard = (seat) => {
    setDate(featuredDate);
    setCraft(shownCraft);
    setFrom(featured.from);
    setTo(featured.to);
    setChoice(featured);
    setPicked([seat]);
    setPassengers(1);
    setMessage('');
    setPage('Book a flight');
  };

  // Sample offers. Photos come from the public folder.
  const hotelNight = 85;
  const carDay = 38;
  const offers = {
    Hotels: [
      [`City Center Hotel, ${to}`, 'Per night, breakfast included', hotelNight, 'hotel.jpg', '🏨'],
      [`Airport Inn, ${to}`, 'Per night, free shuttle', 60, 'hotel.jpg', '🛏️'],
      [`Grand Resort, ${to}`, 'Per night, pool and spa', 170, 'hotel.jpg', '🏝️'],
    ],
    Packages: [
      [`Weekend in ${to}`, 'Flight, 2 nights and 2 days of car hire', FLIGHTS[0].price + 2 * (hotelNight + carDay), 'package.jpg', '🧳'],
      [`One week in ${to}`, 'Flight, 7 nights and 7 days of car hire', FLIGHTS[0].price + 7 * (hotelNight + carDay), 'package.jpg', '🌍'],
    ],
    'Car rental': [
      [`Economy car in ${to}`, 'Per day, 5 seats', carDay, 'car.jpg', '🚗'],
      [`SUV in ${to}`, 'Per day, 7 seats', 72, 'car.jpg', '🚙'],
      [`Van in ${to}`, 'Per day, 9 seats', 95, 'car.jpg', '🚐'],
    ],
  };
  const saved = extras.filter((x) => x.user === user);
  // This function adds or removes a hotel, package or car
  const toggleExtra = (name, price) => setExtras(
    saved.some((x) => x.name === name)
      ? extras.filter((x) => !(x.user === user && x.name === name))
      : [...extras, { user, name, price }]
  );
  // This function builds one offer card with a photo and button
  const card = (name, detail, price, photo, icon, label, action) => (
    <article className="offer" key={name}>
      <div className="photo">{icon}<img src={PHOTOS[photo]} alt={name} onError={(e) => { e.currentTarget.style.display = 'none'; }} /></div>
      <div>
        <strong>{name}</strong>
        <p>{detail}</p>
        <div className="row"><strong>{money(price)}</strong><button onClick={action}>{label}</button></div>
      </div>
    </article>
  );

  // Show the login screen until someone signs in
  // This function cancels a trip on the second press, so one wrong click does nothing
  const cancelTrip = (id) => {
    if (confirmId !== id) return setConfirmId(id);
    setBookings(bookings.filter((b) => b.id !== id));
    setConfirmId(null);
  };

  if (!user) {
    return (
      <div className="fx">
        <style>{css}</style>
        <form className="login" onSubmit={(e) => { e.preventDefault(); setUser(email.trim().toLowerCase()); }}>
          <h1>Omar Air</h1>
          <p>Demo sign-in. No password is needed.</p>
          <input type="email" aria-label="Email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <button>Log in</button>
        </form>
      </div>
    );
  }

  return (
    <div className="fx" style={{ background: `url('/clouds.jpg') center / cover fixed, url(${cloudUrl()}) center / cover fixed` }}>
      <style>{css}</style>
      <div className="wrap">
        {/* Side menu and currency choice */}
        <nav>
          <h2>Omar Air</h2>
          {['Overview', 'Book a flight', 'My trips'].map((name) => (
            <button key={name} className={page === name ? 'on' : ''} onClick={() => { setPage(name); setMessage(''); setChoice(null); setPicked([]); }}>{name}</button>
          ))}
          <small>{user}</small>
          <label>
            <small>Pay in </small>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {Object.keys(RATES).map((code) => <option key={code}>{code}</option>)}
            </select>
          </label>
          <button onClick={() => { setUser(''); setMessage(''); setPage('Overview'); setChoice(null); setPicked([]); }}>Log out</button>
        </nav>

        <main>
          <div className="top">
            <div>
              <h1>{page}</h1>
              <span>Welcome back, {user.split('@')[0]}</span>
            </div>
            <button onClick={() => { setPage('Book a flight'); setChoice(null); setPicked([]); }}>New booking</button>
          </div>
          {page === 'Overview' && (
            <>

              {/* Flying route banner */}
              <section className="sky">
                <svg viewBox="0 0 600 170" role="img" aria-label={`Route from ${featured.from} to ${featured.to}`}>
                  <path id="route" d="M70 130 Q300 -10 530 130" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="6 8" />
                  {[[70, featured.from], [530, featured.to]].map(([x, name]) => (
                    <g key={name} textAnchor="middle" fill="#fff">
                      <circle cx={x} cy="130" r="6" />
                      <text x={x} y="112" fontSize="26" fontWeight="800">{CITIES[name][0]}</text>
                      <text x={x} y="158" fontSize="14">{name}</text>
                    </g>
                  ))}
                  <path d="M18 0 L4 -3 L-4 -16 L-9 -16 L-5 -3 L-14 -2 L-18 -8 L-21 -8 L-19 0 L-21 8 L-18 8 L-14 2 L-5 3 L-9 16 L-4 16 L4 3 Z" fill="#ffd166">
                    <animateMotion dur="7s" repeatCount="indefinite" rotate="auto"><mpath href="#route" /></animateMotion>
                  </path>
                  <text x="300" y="120" textAnchor="middle" fill="#fff" fontSize="15">{featured.duration} in the air</text>
                </svg>
              </section>

              {/* Flight search box */}
              <form className="search" onSubmit={(e) => { e.preventDefault(); setChoice(null); setPage('Book a flight'); }}>
                <label>From<select value={from} onChange={(e) => changeRoute(e.target.value, e.target.value === to ? from : to)}>
                  {Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}
                </select></label>
                <label>To<select value={to} onChange={(e) => changeRoute(from, e.target.value)}>
                  {Object.keys(CITIES).filter((c) => c !== from).map((c) => <option key={c}>{c}</option>)}
                </select></label>
                <label>Departure<input type="date" required min={today()} value={date} onChange={(e) => { setDate(e.target.value); setPicked([]); }} /></label>
                <label>Passengers<select value={passengers} onChange={(e) => { setPassengers(Number(e.target.value)); setPicked([]); }}>
                  {[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}
                </select></label>
                <button>Search flights</button>
              </form>

              {next ? (
                <section className="pass">
                  <div>
                    <div className="big">{next.from || 'Helsinki'} ✈ {next.to}</div>
                    <div className="facts">
                      {[
                        ['Passenger', user.split('@')[0].toUpperCase()],
                        ['Flight', next.flightId],
                        ['Date', next.date],
                        ['Boarding', new Date(new Date(`2000-01-01T${next.departs}`) - 40 * 60000).toTimeString().slice(0, 5)],
                        ['Departs', next.departs],
                        ['Seat', next.seats?.join(', ') || 'Not chosen'],
                      ].map(([name, value]) => <span key={name}>{name}<strong>{value}</strong></span>)}
                    </div>
                  </div>
                  <div className="stub">
                    <div className="big">{next.seats?.[0] || '--'}</div>
                    <div className="barcode" aria-hidden="true" />
                    <small>Sample pass, not valid for travel</small>
                    <p><button className="plain" onClick={() => setPage('My trips')}>View trips</button>{' '}
                      <button className="plain" onClick={() => cancelTrip(next.id)}>{confirmId === next.id ? 'Press again to cancel' : 'Cancel trip'}</button></p>
                  </div>
                </section>
              ) : (
                <p className="panel">No flight booked yet. Search above to find one.</p>
              )}

              {/* Your trip numbers */}
              <div className="stats">
                <div>Upcoming trips<strong>{upcoming.length}</strong></div>
                <div>Passengers booked<strong>{mine.reduce((n, b) => n + b.passengers, 0)}</strong></div>
                <div>Total booked<strong>{money(spent)}</strong></div>
                <div>Average per trip<strong>{money(mine.length ? Math.round(spent / mine.length) : 0)}</strong></div>
              </div>

              <section className="panel" style={{ marginBottom: 20 }}>
                <p><strong>{PLANES[shownCraft].label}, {PLANES[shownCraft].ids.length} seats</strong></p>
                <h3>Seats on {featured.id}, {featured.from} to {featured.to}, {featuredDate}</h3>
                <p>Click a blue seat to book it, or drag to rotate. Grey is taken and orange is yours.</p>
                <Plane3D
                  craft={shownCraft}
                  taken={takenSeats(bookings, featured, featuredDate, shownCraft)}
                  yours={next?.seats || []}
                  onPick={pickFromDashboard}
                />
              </section>

              <section className="panel" style={{ marginBottom: 20, overflowX: 'auto' }}>
                <h3>How full today’s flights are</h3>
                <table>
                  <thead><tr><th>Flight</th><th>Route</th><th>Departs</th><th>Seats sold</th></tr></thead>
                  <tbody>
                    {FLIGHTS.map((f) => {
                      const size = PLANES[craft].ids.length;
                      const sold = size - freeSeats(f, craft) + bookings.filter((b) => b.flightId === f.id && b.date === today() && (b.craft || 'kam') === craft).reduce((n, b) => n + b.passengers, 0);
                      return (
                        <tr key={f.id}>
                          <td><strong>{f.id}</strong></td>
                          <td>{f.from} to {f.to}</td>
                          <td>{f.departs}</td>
                          <td><meter min="0" max={size} value={sold} style={{ width: 120 }} /> {Math.round((sold / size) * 100)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>

              <div className="panels">
                <section className="panel">
                  <h3>Spending by travel month</h3>
                  <div className="cols">
                    {months.map((m) => (
                      <div key={m.key}>
                        {m.value > 0 && <span>{money(m.value)}</span>}
                        <i style={{ height: `${(m.value / top) * 70}%` }} />
                        <span>{m.label}</span>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="panel">
                  <h3>Your destinations</h3>
                  {places.length === 0 && <p>Book a flight to see where you travel most.</p>}
                  {places.map((p) => (
                    <p key={p.to}>{p.to}: {p.count} of {mine.length} trips<meter min="0" max={mine.length} value={p.count} /></p>
                  ))}
                </section>
              </div>

              <h2>Flights from {from}</h2>
              <div className="offers">
                {['Dubai', 'Istanbul', 'London', 'Delhi'].filter((c) => c !== from).slice(0, 3).map((c) =>
                  card(`${from} to ${c}`, `Direct, ${flightsFor(from, c)[0].duration}`, flightsFor(from, c)[0].price, 'flight.jpg', '✈️', 'View flights', () => { changeRoute(from, c); setPage('Book a flight'); }))}
              </div>
              {Object.entries(offers).map(([title, list]) => (
                <React.Fragment key={title}>
                  <h2>{title}</h2>
                  <div className="offers">
                    {list.map(([name, detail, price, photo, icon]) =>
                      card(name, detail, price, photo, icon, saved.some((x) => x.name === name) ? 'Remove' : 'Add to trip', () => toggleExtra(name, price)))}
                  </div>
                </React.Fragment>
              ))}
              {/* Deals cards: each button shows a sample promo code */}
              <section className="promo">
                {[
                  ['Flights', 60, 'flight.jpg', 'FLY2027'],
                  ['Packages', 80, 'package.jpg', 'TRIP2027'],
                  ['Hotels', 50, 'hotel.jpg', 'STAY2027'],
                  ['Car rentals', 15, 'car.jpg', 'DRIVE2027'],
                ].map(([title, off, photo, code]) => (
                  <article key={title} style={{ backgroundImage: `linear-gradient(rgba(6,18,48,.65), rgba(6,18,48,.05) 55%, rgba(6,18,48,.6)), url(${PHOTOS[photo]})` }}>
                    <h3>{title}</h3>
                    <div className="deal">
                      <span>UP TO</span><strong>{money(off / RATES.USD).replace('.00', '')}</strong><span>{title === 'Hotels' ? 'off select hotels' : 'off service fees'}</span>
                    </div>
                    <button onClick={() => { setCodes([...codes, code]); navigator.clipboard?.writeText(code).catch(() => {}); }}>
                      {codes.includes(code) ? code : 'Get Promo Code'}
                    </button>
                  </article>
                ))}
              </section>
            </>
          )}

          {page === 'Book a flight' && (
        <section className="board">
          <div className="row">
            <h2>✈ Departures from {from}</h2>
            <div className="row">
              <label>From <select value={from} onChange={(e) => changeRoute(e.target.value, e.target.value === to ? from : to)}>
                {Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}
              </select></label>
              <button aria-label="Swap cities" onClick={() => changeRoute(to, from)}>⇄</button>
              <label>To <select value={to} onChange={(e) => changeRoute(from, e.target.value)}>
                {Object.keys(CITIES).filter((c) => c !== from).map((c) => <option key={c}>{c}</option>)}
              </select></label>
              <input aria-label="Date" type="date" min={today()} value={date} onChange={(e) => { setDate(e.target.value); setPicked([]); }} />
              <select aria-label="Airplane" value={craft} onChange={(e) => { setCraft(e.target.value); setPicked([]); }}>
                {Object.entries(PLANES).filter(([key]) => canFly(key, from, to)).map(([key, p]) => <option key={key} value={key}>{p.label}</option>)}
              </select>
              <select aria-label="Passengers" value={passengers} onChange={(e) => { setPassengers(Number(e.target.value)); setPicked([]); }}>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} passenger{n > 1 ? 's' : ''}</option>)}
              </select>
            </div>
          </div>
          <p>{Math.round(distance(from, to)).toLocaleString('en')} km. Suggested airplane: {PLANES[bestCraft(from, to)].label}.</p>
          <p role="status">{message}</p>
          <table>
            <thead>
              <tr><th>Departs</th><th>Destination</th><th>Flight time</th><th>Seats</th><th>Price</th><th></th></tr>
            </thead>
            <tbody>
              {shown.map((f) => (
                <tr key={f.id}>
                  <td className="time">{f.departs}</td>
                  <td>{f.to}<br /><small>{f.id}</small></td>
                  <td>{f.duration}</td>
                  <td>{seatsLeft(f) > 0 ? `${seatsLeft(f)} left` : 'Sold out'}</td>
                  <td>{money(f.price * passengers)}</td>
                  <td><button disabled={!date || date < today() || hasLeft(f) || seatsLeft(f) < passengers} onClick={() => openSeats(f)}>Choose seats</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <small>Departure times are local. Routes, times and prices are sample data.</small>
        </section>
          )}

          {page === 'Book a flight' && choice && (
            <section className="panel" id="seat-picker">
              <h3>Choose {passengers} seat{passengers > 1 ? 's' : ''}: {choice.id} to {choice.to}, {date}</h3>
              <p>Look around the cabin and click a blue seat. It turns orange.</p>
              <Plane3D key={choice.id} craft={craft} taken={taken} yours={picked} onPick={toggle} startInside />
              <div className="row">
                <strong>{picked.length ? `Your seats: ${picked.join(', ')}` : 'No seats chosen yet'}</strong>
                <button disabled={picked.length !== passengers} onClick={() => book(choice)}>Confirm booking</button>
              </div>
              <h4>Or use the seat map</h4>
              <p>White seats are free, grey are taken and orange are yours. The first and last seat in each row are by the window.</p>
              <div className="plane" style={{ maxWidth: PLANES[craft].letters.length > 6 ? 480 : 340, paddingLeft: 10, paddingRight: 10 }}>
                <div className="seats" style={{ gridTemplateColumns: PLANES[craft].groups.map((g) => `repeat(${g.length}, 1fr)`).join(' 18px ') }}>
                  {[...PLANES[craft].groups.join(' ')].map((c, i) => <strong key={i}>{c.trim()}</strong>)}
                  {PLANES[craft].ids.map((seat, i) => {
                    const { groups, letters } = PLANES[craft];
                    const column = i % letters.length;
                    const afterAisle = column === groups[0].length || (groups.length === 3 && column === letters.length - groups[2].length);
                    return (
                      <React.Fragment key={seat}>
                        {afterAisle && <span>{Math.floor(i / letters.length) + 1}</span>}
                        <button aria-label={`Seat ${seat}`} aria-pressed={picked.includes(seat)} className={picked.includes(seat) ? 'on' : ''} disabled={taken.includes(seat)} onClick={() => toggle(seat)}>{seat}</button>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
              <div className="row">
                <strong>{picked.length ? `Seats ${picked.join(', ')}` : 'No seats chosen'}, {money(choice.price * passengers)}</strong>
                <button className="plain" onClick={() => setChoice(null)}>Close</button>
                <button disabled={picked.length !== passengers} onClick={() => book(choice)}>Confirm booking</button>
              </div>
              <h4>3D view. You can also click a seat here, or drag to rotate.</h4>
            </section>
          )}

          {page === 'My trips' && (
            <>
        {saved.map((x) => (
          <div className="trip row" key={x.name}>
            <span><strong>{x.name}</strong><br />{money(x.price)}, saved to your trip</span>
            <button className="plain" onClick={() => toggleExtra(x.name, x.price)}>Remove</button>
          </div>
        ))}
        {mine.length === 0 && <p>No trips yet. Book a flight from the board.</p>}
        {mine.map((b) => (
          <div className="trip row" key={b.id}>
            <span><strong>{b.from || 'Helsinki'} ✈ {b.to}</strong><br />{b.date} at {b.departs}, {b.flightId}, {PLANES[b.craft || 'kam'].label}, {b.passengers} passenger{b.passengers > 1 ? 's' : ''}{b.seats ? `, seats ${b.seats.join(', ')}` : ''}, {money(b.total)}</span>
            {b.date >= today() && (
              <button className="plain" onClick={() => cancelTrip(b.id)}>{confirmId === b.id ? 'Press again to cancel' : 'Cancel trip'}</button>
            )}
          </div>
        ))}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
