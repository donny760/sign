import type { NextApiRequest, NextApiResponse } from 'next';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs';
import { PDFDocument } from 'pdf-lib';
import { getDb, UPLOADS_DIR } from '../../../lib/db';

export const config = {
  api: {
    bodyParser: false,
  },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 5 },
  fileFilter: (_req: any, file: any, cb: any) => {
    cb(null, file.mimetype === 'application/pdf');
  },
});

function runMiddleware(req: NextApiRequest, res: NextApiResponse, fn: Function) {
  return new Promise((resolve, reject) => {
    fn(req, res, (result: any) => {
      if (result instanceof Error) reject(result);
      else resolve(result);
    });
  });
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    await runMiddleware(req, res, upload.array('pdf', 20));

    const multerReq = req as any;
    const files: Express.Multer.File[] = multerReq.files || [];

    if (files.length === 0) {
      return res.status(400).json({ error: 'No PDF uploaded' });
    }

    const { title, signers: signersJson, fields: fieldsJson } = multerReq.body;

    if (!title || !signersJson) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    let signers: Array<{ id: string; name: string; email: string; role: string; signingGroup?: string }>;
    let fields: Array<{
      id: string;
      signerId: string;
      type: string;
      page: number;
      x: number;
      y: number;
      width: number;
      height: number;
    }>;

    try {
      signers = JSON.parse(signersJson);
      fields = fieldsJson ? JSON.parse(fieldsJson) : [];
    } catch {
      return res.status(400).json({ error: 'Invalid JSON in signers or fields' });
    }

    const leaseId = uuidv4();
    const originalFilename = files[0].originalname || 'document.pdf';
    const pdfRelPath = `uploads/${leaseId}.pdf`;
    const pdfAbsPath = path.join(UPLOADS_DIR, `${leaseId}.pdf`);

    // Merge all uploaded PDFs into one
    const merged = await PDFDocument.create();
    for (const file of files) {
      const src = await PDFDocument.load(file.buffer);
      const pages = await merged.copyPages(src, src.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }
    const mergedBytes = await merged.save();
    fs.writeFileSync(pdfAbsPath, mergedBytes);

    const db = getDb();

    // Begin transaction
    const insertLease = db.prepare(`
      INSERT INTO leases (id, title, original_filename, pdf_path, status)
      VALUES (?, ?, ?, ?, 'sent')
    `);

    const insertSigner = db.prepare(`
      INSERT INTO signers (id, lease_id, name, email, role, signing_group, token)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const insertField = db.prepare(`
      INSERT INTO signature_fields (id, lease_id, signer_id, type, page, x, y, width, height)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertAudit = db.prepare(`
      INSERT INTO audit_events (id, lease_id, signer_id, event, ip_address, user_agent)
      VALUES (?, ?, NULL, ?, ?, ?)
    `);

    const tx = db.transaction(() => {
      insertLease.run(leaseId, title, originalFilename, pdfRelPath);

      // Map client-side signer IDs to DB signer IDs and tokens
      const signerIdMap: Record<string, string> = {};

      for (const signer of signers) {
        const signerId = uuidv4();
        const token = uuidv4();
        signerIdMap[signer.id] = signerId;

        insertSigner.run(signerId, leaseId, signer.name, signer.email, signer.role || '', signer.signingGroup || 'primary', token);
      }

      for (const field of fields) {
        const fieldId = uuidv4();
        const dbSignerId = signerIdMap[field.signerId];
        if (!dbSignerId) continue; // skip orphaned fields

        insertField.run(
          fieldId,
          leaseId,
          dbSignerId,
          field.type,
          field.page,
          field.x,
          field.y,
          field.width,
          field.height
        );
      }

      const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.socket.remoteAddress || null;
      const ua = req.headers['user-agent'] || null;
      insertAudit.run(uuidv4(), leaseId, 'Lease created', ip, ua);
    });

    try {
      tx();
    } catch (txErr: any) {
      try { fs.unlinkSync(pdfAbsPath); } catch {}
      throw txErr;
    }

    return res.status(200).json({ id: leaseId });
  } catch (err: any) {
    console.error('Create lease error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
