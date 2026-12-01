import { inflateRawSync } from 'node:zlib';

/**
 * Minimal, dependency-free zip reader for skill imports (stored + deflate only).
 * Reads the central directory, then each entry's local header. Rejects anything
 * we do not want to handle: encrypted entries, ZIP64, unsafe paths, and archives
 * whose declared uncompressed size exceeds the cap (zip-bomb guard).
 */

export const MAX_ZIP_BYTES = 2 * 1024 * 1024;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 10 * 1024 * 1024;

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

export interface ZipEntry {
  path: string;
  data: Buffer;
}

export class ZipError extends Error {}

export function readZip(buf: Buffer): ZipEntry[] {
  if (buf.length > MAX_ZIP_BYTES) throw new ZipError('Archive exceeds 2 MB.');

  // End of central directory: scan backwards (comment can be up to 64 KB).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError('Not a zip archive.');

  const count = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new ZipError('ZIP64 archives are not supported.');

  const entries: ZipEntry[] = [];
  let declaredTotal = 0;
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== SIG_CENTRAL) throw new ZipError('Corrupt central directory.');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const uncompSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const path = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;

    if (path.endsWith('/')) continue; // directory entry
    if (flags & 0x1) throw new ZipError('Encrypted archives are not supported.');
    if (path.startsWith('/') || path.split('/').includes('..')) {
      throw new ZipError(`Unsafe path in archive: ${path}`);
    }
    declaredTotal += uncompSize;
    if (declaredTotal > MAX_ZIP_UNCOMPRESSED_BYTES) throw new ZipError('Archive expands beyond 10 MB.');

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== SIG_LOCAL) {
      throw new ZipError('Corrupt local header.');
    }
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);

    let data: Buffer;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw, { maxOutputLength: MAX_ZIP_UNCOMPRESSED_BYTES });
    else throw new ZipError(`Unsupported compression method ${method} in ${path}.`);
    entries.push({ path, data });
  }
  return entries;
}
