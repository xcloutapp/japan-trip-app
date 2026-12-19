// Paint the OSM-derived park once per perspective. Pins remain full-size DOM controls.
export function paint({ layers, graph, art, park, forest }, tilt) {
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = 3200;
  const c = canvas.getContext('2d');
  c.scale(2, 2);
  c.translate(0, 200);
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
  function dot(x, y, r, color) {
    const p = new Path2D();
    p.arc(x, y, r, 0, 7);
    fill(p, color);
  }
  const paper = new Path2D(layers.park[0]);
  fill(paper, gradient('#b6ce7e', '#83bb78'), '#daedc6', 6);
  // Frame the edge of the park with a grove, keeping paths clear.
  if (forest.naturalWidth) {
    c.fillStyle = c.createPattern(forest, 'repeat');
    c.fillRect(0, -200, 1200, 1600);
  }
  c.save();
  c.clip(paper);
  fill(paper, '#a7ce8177');
  for (const k of ['trees', 'rock', 'plaza', 'water', 'garden']) {
    for (const d of layers[k]) {
      const p = new Path2D(d);
      if (k === 'water') fill(p, gradient('#57cfcb', '#208fbb'), '#bbf3e5', 2);
      if (k === 'rock') fill(p, '#b48c71', '#dcb089');
      if (k === 'plaza') fill(p, '#f6d7af', '#e6bb98');
      if (k === 'garden' || k === 'trees') {
        fill(p, k === 'garden' ? '#79b462' : '#378365');
        const pts = d.match(/-?\d+,-?\d+/g) || [];
        for (const pair of pts) {
          const [x, y] = pair.split(',').map(Number),
            r = 1 + rand() * (k === 'garden' ? 2 : 5);
          dot(x + 1, y + 1, r, '#27634b88');
          dot(x, y, r, rand() < 0.45 ? '#378b58' : '#61a855');
          dot(x - 0.4 * r, y - 0.4 * r, r * 0.55, k === 'garden' && rand() < 0.2 ? '#ffadab' : '#98c967');
        }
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
  stroke(network, '#bd9573', 6);
  stroke(network, '#fff0ca', 5);
  const colors = ['#cc6c4b', '#d79162', '#7598ae', '#629d9e', '#ae7772', '#6a809b'];
  for (const d of layers.roof) {
    const p = new Path2D(d);
    const h = tilt ? 3 + rand() * 6 : 1;
    c.save();
    c.translate(2, 2);
    fill(p, '#37495055');
    c.translate(-2, -2);
    for (let j = 0; j < h; j++) {
      fill(p, '#e5bd8d', '#ad7650', 0.6);
      c.translate(0, -1);
    }
    fill(p, colors[Math.floor(rand() * colors.length)], '#754c45', 1);
    c.clip(p);
    const [, x, y] = /M(-?\d+),(-?\d+)/.exec(d);
    for (let j = 0; j < 72; j++) {
      c.fillStyle = j % 2 ? '#371c2310' : '#fbe6b512';
      c.fillRect(+x - 160, +y - 144 + j * 4, 320, 4);
    }
    c.translate(0, 1);
    stroke(p, '#ffdfa6', 1.6);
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
      const w = tilt ? size : size * 0.78,
        h = tilt ? w * 1.24 : w;
      c.drawImage(art, (id % 3) * cell, Math.floor(id / 3) * cell, cell, cell - 12, x - w / 2, y - h, w, h);
    }
  }
  return canvas;
}
