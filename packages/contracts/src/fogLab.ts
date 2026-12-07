import { z } from 'zod';

export const fogLabMediaType = 'application/vnd.everdoor.private-fog-lab';
export const fogLabByteLimit = 8 * 1024 * 1024;
export const fogLabHeaderLimit = 64 * 1024;
const maxAxis = 1280;
const axis = z.number().int().min(0).max(maxAxis);
const side = axis.min(1);
export const fogLabRevision = z.string().regex(/^[\da-f]{32}$/);
export const fogLabStrategy = z.enum(['tiles-128', 'tiles-256', 'tiles-512', 'rectangle', 'hybrid']);
export type FogLabStrategy = z.infer<typeof fogLabStrategy>;
export const fogLabManifest = z.object({
  version: z.literal(1), revision: fogLabRevision, base: fogLabRevision.nullable(),
  width: side, height: side,
  parts: z.array(z.object({
    id: z.string().regex(/^\d{1,4}:\d{1,4}:\d{1,4}:\d{1,4}$/),
    x: axis, y: axis, width: side, height: side,
    bytes: z.number().int().min(1).max(fogLabByteLimit), sha256: z.string().regex(/^[\da-f]{64}$/),
  }).strict()).max(100),
}).strict().superRefine((value, context) => {
  const { width, height, parts } = value;
  for (const [index, part] of parts.entries()) {
    const invalid = part.x + part.width > width || part.y + part.height > height ||
      part.id !== [part.x, part.y, part.width, part.height].join(':');
    const overlaps = parts.slice(0, index).some(other =>
      part.x < other.x + other.width && other.x < part.x + part.width &&
      part.y < other.y + other.height && other.y < part.y + part.height);
    if (invalid || overlaps) context.addIssue({ code: 'custom', path: ['parts', index], message: 'Invalid rectangle' });
  }
  const pixels = parts.reduce((sum, part) => sum + part.width * part.height, 0);
  if ((!value.base && pixels !== width * height) || value.base === value.revision) {
    context.addIssue({ code: 'custom', path: ['base'], message: 'Invalid frame ancestry' });
  }
});
export type FogLabManifest = z.infer<typeof fogLabManifest>;
export type FogLabPart = FogLabManifest['parts'][number];
