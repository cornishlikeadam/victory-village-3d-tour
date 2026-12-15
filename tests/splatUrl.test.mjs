import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCEPTED_SPLAT_FORMATS, resolveSplatUrl } from '../src/lib/splatUrl.ts';

const BASE = 'https://victory-village-suite.vercel.app';

test('passes absolute https R2 and Vercel Blob URLs through unchanged', () => {
  const r2 = 'https://pub-12345.r2.dev/splats/sail-2106-v1.spz';
  const blob = 'https://xyz123.public.blob.vercel-storage.com/sail-2106-v2.spz?download=0';
  assert.equal(resolveSplatUrl(r2, BASE), r2);
  assert.equal(resolveSplatUrl(blob, BASE), blob);
});

test('prepends base origin only to relative paths', () => {
  assert.equal(resolveSplatUrl('/splats/sail-2106/room.spz', BASE), `${BASE}/splats/sail-2106/room.spz`);
  assert.equal(resolveSplatUrl('splats/sail-2106/room.ply?v=1', BASE), `${BASE}/splats/sail-2106/room.ply?v=1`);
});

test('accepts all supported splat formats (.spz, .ply, .ksplat, .splat, .sog, .rad)', () => {
  assert.deepEqual([...ACCEPTED_SPLAT_FORMATS], ['spz', 'ply', 'ksplat', 'splat', 'sog', 'rad']);
  for (const ext of ACCEPTED_SPLAT_FORMATS) {
    const url = `https://cdn.example.com/scans/room.${ext}`;
    assert.equal(resolveSplatUrl(url, BASE), url);
  }
});

test('rejects non-https absolute URLs and unsupported formats', () => {
  assert.throws(() => resolveSplatUrl('http://cdn.example.com/room.spz', BASE), /non-https/i);
  assert.throws(() => resolveSplatUrl('//cdn.example.com/room.spz', BASE), /non-https/i);
  assert.throws(() => resolveSplatUrl('javascript:alert(1)', BASE), /non-https/i);
  assert.throws(() => resolveSplatUrl('https://cdn.example.com/room.obj', BASE), /Unsupported splat format/i);
  assert.throws(() => resolveSplatUrl('/splats/room.glb', BASE), /Unsupported splat format/i);
});
