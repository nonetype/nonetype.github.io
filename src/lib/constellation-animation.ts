import { constellations } from './constellations';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STAGGER_MS = 550;
const REVEAL_MS = 900;

export function createChart(): SVGSVGElement {
  const { stars } = constellations[Math.floor(Math.random() * constellations.length)];
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '-3 -3 106 106');
  const edges = document.createElementNS(SVG_NS, 'g');
  const points = document.createElementNS(SVG_NS, 'g');
  svg.append(edges, points);

  stars.forEach(([x, y, magnitude, connectsTo], index) => {
    const delay = `${index * STAGGER_MS}ms`;
    for (const earlierIndex of connectsTo) {
      const [startX, startY] = stars[earlierIndex];
      const edge = document.createElementNS(SVG_NS, 'path');
      edge.setAttribute('d', `M ${startX} ${startY} L ${x} ${y}`);
      edge.setAttribute('pathLength', '1');
      edge.style.animationDelay = delay;
      edges.append(edge);
    }

    const brightness = Math.max(0, Math.min(1, (5 - magnitude) / 6.5));
    const point = document.createElementNS(SVG_NS, 'circle');
    point.setAttribute('cx', String(x));
    point.setAttribute('cy', String(y));
    point.setAttribute('r', String(0.58 + brightness * 0.54));
    point.setAttribute('opacity', String(0.19 + brightness * 0.15));
    point.style.animationDelay = delay;
    points.append(point);
  });

  const hold = 15_000 + Math.random() * 15_000;
  const lastRevealStart = (stars.length - 1) * STAGGER_MS;
  svg.style.setProperty('--reveal-duration', `${REVEAL_MS}ms`);
  svg.style.animationDelay = `${lastRevealStart + REVEAL_MS + hold}ms`;
  return svg;
}
