import type { NextApiRequest, NextApiResponse } from 'next';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../../lib/db';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { token } = req.query as { token: string };

  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'Invalid token' });
  }

  const db = getDb();

  const signer = db.prepare('SELECT * FROM signers WHERE token = ?').get(token) as any;
  if (!signer) {
    return res.status(404).json({ error: 'Invalid signing link' });
  }

  const lease = db.prepare('SELECT * FROM leases WHERE id = ?').get(signer.lease_id) as any;
  if (!lease) {
    return res.status(404).json({ error: 'Lease not found' });
  }

  // Countersigners are locked until all primary signers have signed
  if (signer.signing_group === 'countersigner' && !signer.signed_at) {
    const primary = db.prepare("SELECT * FROM signers WHERE lease_id = ? AND signing_group = 'primary'").all(signer.lease_id) as any[];
    const allPrimarySigned = primary.length > 0 && primary.every((s: any) => s.signed_at);
    if (!allPrimarySigned) {
      return res.status(200).json({ locked: true });
    }
  }

  // Log document viewed event (only if not already signed)
  if (!signer.signed_at) {
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.socket.remoteAddress || null;
    const ua = req.headers['user-agent'] || null;

    db.prepare(`
      INSERT INTO audit_events (id, lease_id, signer_id, event, ip_address, user_agent)
      VALUES (?, ?, ?, 'Document viewed', ?, ?)
    `).run(uuidv4(), lease.id, signer.id, ip, ua);
  }

  const fields = db.prepare('SELECT * FROM signature_fields WHERE lease_id = ?').all(signer.lease_id) as any[];

  return res.status(200).json({
    lease: {
      id: lease.id,
      title: lease.title,
      status: lease.status,
    },
    signer: {
      id: signer.id,
      name: signer.name,
      email: signer.email,
      role: signer.role,
      signed_at: signer.signed_at || null,
    },
    fields: fields.map((f: any) => ({
      id: f.id,
      signer_id: f.signer_id,
      type: f.type,
      page: f.page,
      x: f.x,
      y: f.y,
      width: f.width,
      height: f.height,
      value: f.signer_id === signer.id ? (f.value || null) : null,
    })),
    locked: false,
  });
}
