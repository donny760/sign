import type { NextApiRequest, NextApiResponse } from 'next';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../../lib/db';
import { sealAndRecord } from '../../../lib/sealAndRecord';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { token, confirmedName, fields } = req.body as {
      token: string;
      confirmedName?: string;
      fields: Array<{ id: string; value: string }>;
    };

    if (!token || !Array.isArray(fields)) {
      return res.status(400).json({ error: 'Invalid request body' });
    }

    const db = getDb();

    const signer = db.prepare('SELECT * FROM signers WHERE token = ?').get(token) as any;
    if (!signer) {
      return res.status(404).json({ error: 'Invalid signing token' });
    }

    if (signer.signed_at) {
      return res.status(409).json({ error: 'Already signed' });
    }

    // Verify the signer confirmed their identity with the correct name
    if (confirmedName) {
      const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
      if (normalize(confirmedName) !== normalize(signer.name)) {
        return res.status(403).json({ error: 'Name does not match signing record' });
      }
    }

    const lease = db.prepare('SELECT * FROM leases WHERE id = ?').get(signer.lease_id) as any;
    if (!lease) {
      return res.status(404).json({ error: 'Lease not found' });
    }

    // Enforce signing order: landlord cannot sign before all tenants
    if (signer.signing_group === 'countersigner') {
      const primary = db.prepare("SELECT * FROM signers WHERE lease_id = ? AND signing_group = 'primary'").all(signer.lease_id) as any[];
      const allPrimarySigned = primary.length > 0 && primary.every((s: any) => s.signed_at);
      if (!allPrimarySigned) {
        return res.status(403).json({ error: 'All primary signers must sign before a countersigner can sign' });
      }
    }

    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.socket.remoteAddress || null;
    const ua = req.headers['user-agent'] || null;
    const signedAt = new Date().toISOString();

    // Validate that all submitted field IDs belong to this signer and this lease
    const signerFields = db.prepare(
      'SELECT id, type FROM signature_fields WHERE lease_id = ? AND signer_id = ?'
    ).all(lease.id, signer.id) as any[];

    const validFieldIds = new Set(signerFields.map((f: any) => f.id));
    const dateFieldIds = new Set(signerFields.filter((f: any) => f.type === 'date').map((f: any) => f.id));

    const _d = new Date(signedAt);
    const stampedDate = `${String(_d.getMonth() + 1).padStart(2, '0')}/${String(_d.getDate()).padStart(2, '0')}/${_d.getFullYear()} ${String(_d.getHours()).padStart(2, '0')}:${String(_d.getMinutes()).padStart(2, '0')}`;

    const tx = db.transaction(() => {
      const updateField = db.prepare('UPDATE signature_fields SET value = ? WHERE id = ? AND signer_id = ?');

      // Auto-stamp date fields with the submission timestamp
      signerFields.filter((f: any) => f.type === 'date').forEach((f: any) => {
        updateField.run(stampedDate, f.id, signer.id);
      });

      // Update submitted signature/initials values
      for (const { id, value } of fields) {
        if (!validFieldIds.has(id)) continue;
        if (dateFieldIds.has(id)) continue; // already stamped above
        if (!value || !value.trim()) continue;
        updateField.run(value.trim().slice(0, 200), id, signer.id);
      }

      // Mark signer as signed
      db.prepare(`
        UPDATE signers SET signed_at = ?, ip_address = ?, user_agent = ? WHERE id = ?
      `).run(signedAt, ip, ua, signer.id);

      // Log audit event
      db.prepare(`
        INSERT INTO audit_events (id, lease_id, signer_id, event, ip_address, user_agent)
        VALUES (?, ?, ?, 'Document signed', ?, ?)
      `).run(uuidv4(), lease.id, signer.id, ip, ua);
    });

    tx();

    // Check if all signers have now signed
    const allSigners = db.prepare('SELECT * FROM signers WHERE lease_id = ?').all(lease.id) as any[];
    const allSigned = allSigners.every((s: any) => s.signed_at);

    let sealed = false;

    if (allSigned) {
      // Atomically claim sealing rights — only one concurrent request wins
      const claim = db.prepare(
        "UPDATE leases SET status = 'sealing' WHERE id = ? AND status NOT IN ('signed', 'sealing')"
      ).run(lease.id);

      if (claim.changes === 1) {
        try {
          await sealAndRecord(lease.id);
          sealed = true;
        } catch (sealErr: any) {
          console.error('PDF sealing error:', sealErr?.message, sealErr?.stack);
          // Reset so admin can retry via Reseal button
          db.prepare("UPDATE leases SET status = 'sent' WHERE id = ? AND status = 'sealing'").run(lease.id);
        }
      }
    }

    return res.status(200).json({ ok: true, sealed });
  } catch (err: any) {
    console.error('Sign submit error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
