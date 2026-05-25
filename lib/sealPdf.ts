import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as fontkit from 'fontkit';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getDb, UPLOADS_DIR, SIGNED_DIR } from './db';

interface SignatureField {
  id: string;
  lease_id: string;
  signer_id: string;
  type: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  value: string | null;
}

interface Signer {
  id: string;
  name: string;
  email: string;
  role: string;
  signed_at: string | null;
  ip_address: string | null;
}

interface AuditEvent {
  id: string;
  event: string;
  ip_address: string | null;
  created_at: string;
  signer_id: string | null;
}

interface Lease {
  id: string;
  title: string;
  pdf_path: string;
}


export async function sealPdf(leaseId: string): Promise<void> {
  const db = getDb();

  const lease = db.prepare('SELECT * FROM leases WHERE id = ?').get(leaseId) as Lease;
  if (!lease) throw new Error(`Lease ${leaseId} not found`);

  const signers = db.prepare('SELECT * FROM signers WHERE lease_id = ?').all(leaseId) as Signer[];
  const fields = db.prepare('SELECT * FROM signature_fields WHERE lease_id = ?').all(leaseId) as SignatureField[];
  const auditEvents = db.prepare('SELECT * FROM audit_events WHERE lease_id = ? ORDER BY created_at ASC').all(leaseId) as AuditEvent[];

  const pdfPath = path.isAbsolute(lease.pdf_path)
    ? lease.pdf_path
    : path.join(UPLOADS_DIR, path.basename(lease.pdf_path));
  const pdfBytes = fs.readFileSync(pdfPath);

  const pdfDoc = await PDFDocument.load(pdfBytes);
  pdfDoc.registerFontkit(fontkit);
  const pages = pdfDoc.getPages();

  const scriptFontBytes = fs.readFileSync(path.join(process.cwd(), 'public/fonts/Pinyon-Script.ttf'));
  const scriptFont = await pdfDoc.embedFont(scriptFontBytes);
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  function safeText(s: string): string {
    return s.replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  }

  // Draw signature fields onto pages
  for (const field of fields) {
    if (!field.value) continue;

    const page = pages[field.page];
    if (!page) continue;

    const { height: pageHeight } = page.getSize();

    // Convert canvas coordinates (scale 1.4, top-left origin) to PDF coordinates (bottom-left origin)
    const pdfX = field.x / 1.4;
    const pdfY = pageHeight - (field.y / 1.4) - (field.height / 1.4);
    const pdfWidth = field.width / 1.4;
    const pdfHeight = field.height / 1.4;

    // Center text vertically within the field
    const textY = pdfY + pdfHeight / 2;

    if (field.type === 'date') {
      const fontSize = 9;
      page.drawText(safeText(field.value), {
        x: pdfX + 2,
        y: textY - fontSize / 3,
        size: fontSize,
        font: helvetica,
        color: rgb(0.2, 0.2, 0.2),
      });
    } else {
      const fontSize = field.type === 'signature' ? 18 : 14;
      page.drawText(safeText(field.value), {
        x: pdfX + 2,
        y: textY - fontSize / 3,
        size: fontSize,
        font: scriptFont,
        color: rgb(0.1, 0.2, 0.5),
      });
    }
  }

  // Compute SHA-256 hash of document before certificate page
  const docBeforeCert = await pdfDoc.save();
  const docHash = crypto.createHash('sha256').update(docBeforeCert).digest('hex');

  // Certificate page writer — auto-adds continuation pages when content overflows
  const CW = 612, CH = 792, MARGIN = 50;

  let certPage = pdfDoc.addPage([CW, CH]);
  let y = CH - MARGIN;

  function ensureSpace(needed: number) {
    if (y - needed < MARGIN + 30) {
      certPage = pdfDoc.addPage([CW, CH]);
      y = CH - MARGIN;
    }
  }

  function drawText(text: string, opts: { size: number; font: any; color: any; x?: number; maxWidth?: number; lineStep?: number }) {
    const x = opts.x ?? MARGIN;
    const step = opts.lineStep ?? opts.size * 1.5;
    ensureSpace(step);
    certPage.drawText(text, { x, y, size: opts.size, font: opts.font, color: opts.color, maxWidth: opts.maxWidth ?? (CW - MARGIN * 2) });
    y -= step;
  }

  function drawDivider() {
    ensureSpace(20);
    certPage.drawLine({ start: { x: MARGIN, y }, end: { x: CW - MARGIN, y }, thickness: 0.5, color: rgb(0.88, 0.85, 0.83) });
    y -= 16;
  }

  function gap(px: number) { y -= px; }

  // Header bar (first page only)
  certPage.drawRectangle({ x: 0, y: CH - 70, width: CW, height: 70, color: rgb(0.106, 0.227, 0.42) });
  certPage.drawText('Certificate of Completion', { x: MARGIN, y: CH - 45, size: 22, font: helveticaBold, color: rgb(1, 1, 1) });
  certPage.drawText('NSD SignVault · Electronic Signature Record', { x: MARGIN, y: CH - 62, size: 9, font: helvetica, color: rgb(0.8, 0.85, 0.95) });
  y = CH - 95;

  // Document title
  drawText('Document', { size: 8, font: helveticaBold, color: rgb(0.42, 0.39, 0.37), lineStep: 14 });
  drawText(lease.title, { size: 13, font: helveticaBold, color: rgb(0.1, 0.1, 0.1), lineStep: 20 });
  drawDivider();

  // Signers
  drawText('SIGNERS', { size: 8, font: helveticaBold, color: rgb(0.42, 0.39, 0.37), lineStep: 14 });

  for (const signer of signers) {
    const statusIcon = signer.signed_at ? '[SIGNED]' : '[PENDING]';
    const roleLabel = signer.role === 'landlord' ? 'Landlord' : 'Tenant';
    drawText(`${statusIcon}  ${signer.name}  (${roleLabel})`, {
      size: 10, font: helveticaBold,
      color: signer.signed_at ? rgb(0.1, 0.36, 0.17) : rgb(0.5, 0.5, 0.5),
      lineStep: 13,
    });
    if (signer.email) {
      drawText(`Email: ${signer.email}`, { size: 8, font: helvetica, color: rgb(0.3, 0.3, 0.3), x: MARGIN + 16, lineStep: 11 });
    }
    if (signer.signed_at) {
      drawText(`Signed: ${signer.signed_at}  |  IP: ${signer.ip_address || 'unknown'}`, {
        size: 8, font: helvetica, color: rgb(0.3, 0.3, 0.3), x: MARGIN + 16, lineStep: 11,
      });
    }
    gap(6);
  }

  gap(4);
  drawDivider();

  // Audit trail
  drawText('AUDIT TRAIL', { size: 8, font: helveticaBold, color: rgb(0.42, 0.39, 0.37), lineStep: 14 });

  for (const event of auditEvents) {
    const signerName = event.signer_id ? signers.find(s => s.id === event.signer_id)?.name || 'Unknown' : 'System';
    const line = `${event.created_at}  |  ${event.event}  |  ${signerName}${event.ip_address ? '  |  ' + event.ip_address : ''}`;
    drawText(line, { size: 7.5, font: helvetica, color: rgb(0.2, 0.2, 0.2), lineStep: 11 });
  }

  gap(8);
  drawDivider();

  // Document integrity
  drawText('DOCUMENT INTEGRITY', { size: 8, font: helveticaBold, color: rgb(0.42, 0.39, 0.37), lineStep: 13 });
  drawText('SHA-256 hash of signed document (before this certificate page):', { size: 8, font: helvetica, color: rgb(0.3, 0.3, 0.3), lineStep: 12 });
  drawText(docHash.substring(0, 44), { size: 7.5, font: helvetica, color: rgb(0.1, 0.1, 0.1), lineStep: 11 });
  drawText(docHash.substring(44), { size: 7.5, font: helvetica, color: rgb(0.1, 0.1, 0.1), lineStep: 16 });
  drawText('This hash can be used to verify the document has not been altered after all parties signed.', {
    size: 7.5, font: helvetica, color: rgb(0.4, 0.4, 0.4),
  });

  // Footer on last cert page
  const generatedAt = new Date().toISOString();
  certPage.drawLine({ start: { x: MARGIN, y: MARGIN + 24 }, end: { x: CW - MARGIN, y: MARGIN + 24 }, thickness: 0.5, color: rgb(0.88, 0.85, 0.83) });
  certPage.drawText(`Generated ${generatedAt} - Enforceable under the U.S. ESIGN Act (15 U.S.C. S. 7001)`, {
    x: MARGIN, y: MARGIN + 10, size: 7, font: helvetica, color: rgb(0.5, 0.5, 0.5),
  });

  // Save sealed PDF
  const sealedBytes = await pdfDoc.save();
  const signedPath = path.join(SIGNED_DIR, `${leaseId}.pdf`);
  fs.writeFileSync(signedPath, sealedBytes);
}
