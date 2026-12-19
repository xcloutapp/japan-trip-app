// Sample inside each atlas quadrant to avoid borrowing pixels across the seam.
// Keep pattern coordinates fixed in park metres as the camera moves.
function texture(c, image, quadrant, metres) {
  if (!image?.naturalWidth) return null;
  const size = image.naturalWidth / 2;
  const tile = document.createElement('canvas');
  tile.width = tile.height = Math.round(metres * 2);
  tile
    .getContext('2d')
    .drawImage(
      image,
      (quadrant % 2) * size + 4,
      Math.floor(quadrant / 2) * size + 4,
      size - 8,
      size - 8,
      0,
      0,
      tile.width,
      tile.height,
    );
  const pattern = c.createPattern(tile, 'repeat');
  pattern.setTransform(new DOMMatrix().scale(0.5));
  return pattern;
}

// Paint the OSM-derived park once per perspective. Pins remain full-size DOM controls.
export function paint({ layers, graph, art, park, forest, surfaces }, tilt) {
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = 3200;
  const c = canvas.getContext('2d');
  c.scale(2, 2);
  c.translate(0, 200);
  const terracotta = texture(c, surfaces, 0, 152);
  const slate = texture(c, surfaces, 1, 148);
  const waves = texture(c, surfaces, 2, 176);
  const flowers = texture(c, surfaces, 3, 74);
  const canopy = forest.naturalWidth ? c.createPattern(forest, 'repeat') : null;
  canopy?.setTransform(new DOMMatrix().scale(0.38));
  let seed = 31;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gradient = (a, b) => {
    const g = c.createLinearGradient(0, 0, 400, 1160);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  };
  c.fillStyle = gradient('#b4dec8', '#80bfb5');
  c.fillRect(0, -200, 1200, 1600);
  c.lineJoin = c.lineCap = 'round';
  function fill(p, color, edge, w = 1) {
    c.fillStyle = color;
    c.fill(p, 'evenodd');
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = w;
      c.stroke(p);
    }
  }
  const paper = new Path2D(layers.park[0]);
  fill(paper, gradient('#b6ce7e', '#83bb78'), '#daedc6', 6);
  // Frame the edge of the park with a grove, keeping paths clear.
  if (canopy) {
    c.fillStyle = canopy;
    c.fillRect(0, -200, 1200, 1600);
  }
  c.save();
  c.clip(paper);
  fill(paper, '#94ba6540');
  const water = gradient('#54dbce', '#126aa4');
  const paving = gradient('#fff0d0', '#e6b58c');
  const stone = gradient('#cc9367', '#866456');
  for (const k of ['trees', 'rock', 'plaza', 'water', 'garden']) {
    for (const d of layers[k]) {
      const p = new Path2D(d);
      if (k === 'water') {
        fill(p, waves || water, '#796449', 3);
        c.save();
        c.clip(p, 'evenodd');
        fill(p, park === 'tds' ? '#0068a055' : '#0d90704a');
        // Soft shallows and a bright lip on the inside of the embankment.
        stroke(p, '#80e8df55', 15);
        stroke(p, '#b2fff270', 6);
        stroke(p, '#fffad9', 1.6);
        c.restore();
      } else if (k === 'rock') {
        fill(p, stone, '#82573b');
        c.save();
        c.clip(p);
        c.translate(1, 1.5);
        stroke(p, '#f8d2a3', 2);
        c.restore();
      } else if (k === 'plaza') {
        fill(p, paving, '#c7946d');
      } else if (k === 'garden') {
        fill(p, flowers || '#79b462', '#457045', 0.8);
      } else {
        fill(p, canopy || '#378365', '#28453355');
      }
    }
  }
  const network = new Path2D();
  graph.forEach(([x, y, ...ends]) =>
    ends.forEach((i) => {
      network.moveTo(x, y);
      network.lineTo(graph[i][0], graph[i][1]);
    }),
  );
  function stroke(p, color, w) {
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke(p);
  }
  stroke(network, '#49372055', 8);
  stroke(network, '#bc8b61', 6.5);
  stroke(network, '#fff0ca', 5);
  // Keep the same roof colours in both views. Only the facade height changes.
  for (const d of layers.roof) {
    const p = new Path2D(d);
    const [, x, y] = /M(-?\d+),(-?\d+)/.exec(d);
    const alpine = park === 'tds' ? +y < 325 : +x > 770;
    const blue = rand() < (alpine ? 0.78 : 0.24);
    const rise = 3 + Math.floor(rand() * 5);
    const height = tilt ? rise : 1;
    c.save();
    c.translate(2, 2);
    fill(p, '#27323d66');
    c.translate(-2, -2);
    for (let j = 0; j < height; j++) {
      fill(p, '#d89d67', j === 0 ? '#774d38' : '#e1b484', 0.9);
      c.translate(0, -1);
    }
    fill(p, blue ? slate || '#62869b' : terracotta || '#cc7755', '#664635', 1);
    c.clip(p);
    fill(p, blue ? '#7895ae38' : '#d9a06633');
    c.translate(0.8, 1);
    stroke(p, '#ffe4b8cc', 1.5);
    c.restore();
  }
  c.restore();
  // Landmark artwork is decorative. Routes and controls stay on the projected graph.
  const landmarks =
    park === 'tds'
      ? [
          [1, 553, 749, 134],
          [2, 1000, 153, 149],
          [3, 914, 272, 102],
          [4, 740, 273, 122],
          [5, 319, 1091, 100],
          [8, 627, 571, 108],
        ]
      : [
          [0, 624, 626, 115],
          [6, 336, 680, 128],
          [7, 889, 469, 120],
        ];
  if (art.naturalWidth) {
    const cell = art.naturalWidth / 3;
    for (const [id, x, y, size] of landmarks) {
      const w = tilt ? size * 1.15 : size * 0.94,
        h = tilt ? w * 1.24 : w;
      c.drawImage(art, (id % 3) * cell, Math.floor(id / 3) * cell, cell, cell - 12, x - w / 2, y - h, w, h);
    }
  }
  return canvas;
}
