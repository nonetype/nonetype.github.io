import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

/** @param {string} tag */
export function tagSegment(tag) {
  const readable = /^[\p{L}\p{N} _+-]+$/u.test(tag) && tag === tag.normalize();
  if (readable && Buffer.byteLength(tag) <= 255) {
    return tag;
  }
  return `~${createHash('sha256').update(tag, 'utf16le').digest('hex')}`;
}

/** @param {string} tag */
export function tagHref(tag) {
  return encodeURI(`/tags/${tagSegment(tag)}/`);
}
