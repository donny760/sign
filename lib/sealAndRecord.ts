import { v4 as uuidv4 } from 'uuid';
import { getDb } from './db';
import { sealPdf } from './sealPdf';

export async function sealAndRecord(leaseId: string): Promise<void> {
  await sealPdf(leaseId);
  const db = getDb();
  const completedAt = new Date().toISOString();
  db.prepare(`UPDATE leases SET status = 'signed', signed_pdf_path = ?, completed_at = ? WHERE id = ?`)
    .run(`signed/${leaseId}.pdf`, completedAt, leaseId);
  db.prepare(`INSERT INTO audit_events (id, lease_id, signer_id, event, ip_address, user_agent) VALUES (?, ?, NULL, 'Lease completed — sealed PDF generated', NULL, NULL)`)
    .run(uuidv4(), leaseId);
}
