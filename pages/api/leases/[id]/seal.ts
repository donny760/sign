import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '../../../../lib/db';
import { sealAndRecord } from '../../../../lib/sealAndRecord';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query as { id: string };
  if (!id || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
    return res.status(400).json({ error: 'Invalid lease ID' });
  }
  const db = getDb();

  const lease = db.prepare('SELECT * FROM leases WHERE id = ?').get(id) as any;
  if (!lease) return res.status(404).json({ error: 'Lease not found' });

  const allSigners = db.prepare('SELECT * FROM signers WHERE lease_id = ?').all(id) as any[];
  const allSigned = allSigners.every((s: any) => s.signed_at);
  if (!allSigned) return res.status(400).json({ error: 'Not all signers have signed yet' });

  try {
    await sealAndRecord(id);
    return res.status(200).json({ ok: true });
  } catch (err: any) {
    console.error('Seal error:', err?.message, err?.stack);
    return res.status(500).json({ error: 'Sealing failed' });
  }
}
