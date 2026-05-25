import fs from 'fs';
import path from 'path';
import { getDb, UPLOADS_DIR, SIGNED_DIR } from './db';

let lastCleanupAt = 0;
const INTERVAL_MS = 30 * 24 * 60 * 60 * 1000; // once per month

export function runCleanupIfDue(): void {
  const now = Date.now();
  if (now - lastCleanupAt < INTERVAL_MS) return;
  lastCleanupAt = now;

  try {
    const db = getDb();
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - 3);
    const cutoffStr = cutoff.toISOString().slice(0, 19);

    const old = db.prepare("SELECT id FROM leases WHERE created_at < ? AND status = 'signed'").all(cutoffStr) as any[];

    for (const row of old) {
      try {
        const lease = db.prepare('SELECT * FROM leases WHERE id = ?').get(row.id) as any;
        db.transaction(() => {
          db.prepare('DELETE FROM audit_events WHERE lease_id = ?').run(row.id);
          db.prepare('DELETE FROM signature_fields WHERE lease_id = ?').run(row.id);
          db.prepare('DELETE FROM signers WHERE lease_id = ?').run(row.id);
          db.prepare('DELETE FROM leases WHERE id = ?').run(row.id);
        })();
        if (lease) {
          try { fs.unlinkSync(path.isAbsolute(lease.pdf_path) ? lease.pdf_path : path.join(UPLOADS_DIR, path.basename(lease.pdf_path))); } catch {}
          try { fs.unlinkSync(path.join(SIGNED_DIR, `${row.id}.pdf`)); } catch {}
        }
      } catch (err) {
        console.error('[cleanup] Error deleting lease', row.id, err);
      }
    }

    if (old.length > 0) {
      console.log(`[cleanup] Deleted ${old.length} expired lease(s)`);
    }
  } catch (err) {
    console.error('[cleanup] Unexpected error:', err);
  }
}
