import type { NextApiRequest, NextApiResponse } from 'next';
import path from 'path';
import fs from 'fs';
import { SIGNED_DIR } from '../../../../lib/db';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query as { id: string };

  if (!id || typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid lease ID' });
  }

  // Sanitize: only allow alphanumeric and hyphens (UUID format)
  if (!/^[a-f0-9-]{36}$/i.test(id)) {
    return res.status(400).json({ error: 'Invalid lease ID format' });
  }

  const filePath = path.join(SIGNED_DIR, `${id}.pdf`);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Signed PDF not found. The lease may not be fully signed yet.' });
  }

  const stat = fs.statSync(filePath);
  const fileStream = fs.createReadStream(filePath);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', stat.size);
  res.setHeader('Content-Disposition', `attachment; filename="signed-lease-${id}.pdf"`);

  fileStream.pipe(res);
}
