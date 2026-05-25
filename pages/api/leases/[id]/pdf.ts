import type { NextApiRequest, NextApiResponse } from 'next';
import path from 'path';
import fs from 'fs';
import { getDb, UPLOADS_DIR } from '../../../../lib/db';

// Serves the original (unsigned) PDF for rendering in the signing page
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query as { id: string };

  if (!id || typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid lease ID' });
  }

  if (!/^[a-f0-9-]{36}$/i.test(id)) {
    return res.status(400).json({ error: 'Invalid lease ID format' });
  }

  const db = getDb();
  const lease = db.prepare('SELECT pdf_path FROM leases WHERE id = ?').get(id) as any;

  if (!lease) {
    return res.status(404).json({ error: 'Lease not found' });
  }

  const filePath = path.isAbsolute(lease.pdf_path)
    ? lease.pdf_path
    : path.join(UPLOADS_DIR, path.basename(lease.pdf_path));

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'PDF file not found on disk' });
  }

  const stat = fs.statSync(filePath);
  const fileStream = fs.createReadStream(filePath);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', stat.size);

  fileStream.pipe(res);
}
