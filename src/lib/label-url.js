import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

/**
 * Returns the unencoded path segment for an Astro route parameter.
 * @param {string} label
 */
export function labelSegment(label) {
  if (/^[A-Za-z0-9\uAC00-\uD7A3 _+-]+$/u.test(label)) {
    const capitals = [...label.matchAll(/[A-Z]/g)].map((match) => match.index);
    const titleCase = capitals.length === 1 && capitals[0] === 0;
    const segment = titleCase || !/[A-Za-z]/.test(label) ? label : `${label}~${capitals.join('-')}`;
    const windowsDevice = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(segment);
    if (!windowsDevice && Buffer.byteLength(segment) <= 255) {
      return segment;
    }
  }
  return `~${createHash('sha256').update(label, 'utf16le').digest('hex')}`;
}

/**
 * Returns the encoded URL to the first page for a label.
 * @param {import('./posts').PostLabelField} field
 * @param {string} label
 */
export function labelHref(field, label) {
  return encodeURI(`/${field}/${labelSegment(label)}/`);
}
