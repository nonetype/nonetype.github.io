import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

/** @param {string} tag */
export function tagSegment(tag) {
  if (/^[A-Za-z0-9가-힣 _+-]+$/u.test(tag)) {
    const capitals = [...tag.matchAll(/[A-Z]/g)].map((match) => match.index);
    const titleCase = capitals.length === 1 && capitals[0] === 0;
    const segment = titleCase || !/[A-Za-z]/.test(tag) ? tag : `${tag}~${capitals.join('-')}`;
    const windowsDevice = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(segment);
    if (!windowsDevice && Buffer.byteLength(segment) <= 255) {
      return segment;
    }
  }
  return `~${createHash('sha256').update(tag, 'utf16le').digest('hex')}`;
}

/** @param {string} tag */
export function tagHref(tag) {
  return encodeURI(`/tags/${tagSegment(tag)}/`);
}
