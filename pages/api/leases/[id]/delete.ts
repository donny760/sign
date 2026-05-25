import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs';
import path from 'path';
import { getDb, UPLOADS_DIR, SIGNED_DIR } from '../../../../lib/db';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'DELETE') return res.status(405).json({ error: 'Method not allowed' });

  const { id } = req.query as { id: string };
  if (!id || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
    return res.status(400).json({ error: 'Invalid lease ID' });
  }
  const db = getDb();

  const lease = db.prepare('SELECT * FROM leases WHERE id = ?').get(id) as any;
  if (!lease) return res.status(404).json({ error: 'Lease not found' });

  db.transaction(() => {
    db.prepare('DELETE FROM audit_events WHERE lease_id = ?').run(id);
    db.prepare('DELETE FROM signature_fields WHERE lease_id = ?').run(id);
    db.prepare('DELETE FROM signers WHERE lease_id = ?').run(id);
    db.prepare('DELETE FROM leases WHERE id = ?').run(id);
  })();

  // Delete files — best effort
  const uploadPath = path.isAbsolute(lease.pdf_path)
    ? lease.pdf_path
    : path.join(UPLOADS_DIR, path.basename(lease.pdf_path));
  try { fs.unlinkSync(uploadPath); } catch {}

  const signedPath = path.join(SIGNED_DIR, `${id}.pdf`);
  try { fs.unlinkSync(signedPath); } catch {}

  return res.status(200).json({ ok: true });
}
