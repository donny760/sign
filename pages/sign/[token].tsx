import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { getDb } from '../../lib/db';
import AppIcon from '../../components/AppIcon';

const PdfSigningViewer = dynamic(() => import('../../components/PdfSigningViewer'), { ssr: false });

interface SignatureField {
  id: string;
  signer_id: string;
  type: 'signature' | 'initials' | 'date';
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  value: string | null;
}

interface SignerInfo {
  id: string;
  name: string;
  email: string;
  role: string;
  token: string;
  signed_at: string | null;
}

interface LeaseInfo {
  id: string;
  title: string;
  status: string;
}

interface Props {
  lease: LeaseInfo;
  signer: SignerInfo;
  fields: SignatureField[];
  locked: boolean;
  alreadySigned: boolean;
  leaseCompleted: boolean;
}

export default function SignPage({ lease, signer, fields, locked, alreadySigned, leaseCompleted }: Props) {
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [isFullySigned, setIsFullySigned] = useState(leaseCompleted);

  // Identity confirmation gate
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [confirmedName, setConfirmedName] = useState('');
  const [confirmedInitials, setConfirmedInitials] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [initialsInput, setInitialsInput] = useState('');
  const [nameError, setNameError] = useState('');
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);

  const myFields = fields.filter((f) => f.signer_id === signer.id);
  // Date fields are auto-stamped server-side — exclude from action count
  const inputFields = myFields.filter((f) => f.type !== 'date');
  const allFilled = inputFields.every((f) => (fieldValues[f.id] || '').trim().length > 0);
  const filledCount = inputFields.filter((f) => (fieldValues[f.id] || '').trim().length > 0).length;
  const nextUnfilled = inputFields.find((f) => !(fieldValues[f.id] || '').trim());

  function handleConfirmIdentity() {
    const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    if (normalize(nameInput) !== normalize(signer.name)) {
      setNameError('Name does not match our records. Please enter your full name exactly as provided.');
      return;
    }
    if (!initialsInput.trim()) return;

    const name = nameInput.trim();
    const initials = initialsInput.trim();
    setConfirmedName(name);
    setConfirmedInitials(initials);

    setIdentityConfirmed(true);
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 100);
  }

  function handleNext() {
    if (!nextUnfilled) return;
    setActiveFieldId(nextUnfilled.id);
    setTimeout(() => {
      document.getElementById(`field-${nextUnfilled.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  }

  async function handleSubmit() {
    if (!allFilled || submitting) return;
    setSubmitting(true);
    setSubmitError('');

    try {
      const payload = {
        token: signer.token,
        confirmedName,
        fields: myFields.map((f) => ({
          id: f.id,
          value: fieldValues[f.id] || '',
        })),
      };

      const res = await fetch('/api/sign/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Submission failed');
      }

      setIsFullySigned(data.sealed || false);
      setSubmitted(true);
    } catch (err: any) {
      setSubmitError(err.message || 'An error occurred');
      setSubmitting(false);
    }
  }

  if (locked) {
    return (
      <>
        <Head><title>Signing Locked — NSD SignVault</title></Head>
        <SigningHeader title={lease.title} />
        <div className="page-wrapper" style={{ paddingTop: 60 }}>
          <div className="card" style={{ maxWidth: 480, margin: '0 auto', textAlign: 'center', padding: '48px 32px' }}>
            <div style={{ fontSize: '2rem', marginBottom: 16 }}>🔒</div>
            <h2 style={{ marginBottom: 12 }}>Signature Pending</h2>
            <p style={{ color: 'var(--text-muted)', lineHeight: 1.6 }}>
              Your signature link is ready, but all tenants must sign before you can countersign as landlord.
              You will be notified when it's your turn.
            </p>
          </div>
        </div>
      </>
    );
  }

  if (alreadySigned && !submitted) {
    return (
      <>
        <Head><title>Already Signed — NSD SignVault</title></Head>
        <SigningHeader title={lease.title} />
        <div className="page-wrapper" style={{ paddingTop: 60 }}>
          <div className="confirm-screen">
            <div className="confirm-icon">✅</div>
            <h2 className="confirm-title">Already Signed</h2>
            <p className="confirm-subtitle">
              You have already signed this document. Your signature has been recorded.
            </p>
            <p className="confirm-subtitle" style={{ marginTop: 8 }}>
              The administrator will send you a fully executed copy once all parties have signed.
            </p>
          </div>
        </div>
      </>
    );
  }

  if (submitted) {
    return (
      <>
        <Head><title>Signed — NSD SignVault</title></Head>
        <SigningHeader title={lease.title} />
        <div className="page-wrapper" style={{ paddingTop: 60 }}>
          <div className="confirm-screen">
            <div className="confirm-icon">🎉</div>
            <h2 className="confirm-title" style={{ color: 'var(--signed-text)' }}>You're done!</h2>
            <p className="confirm-subtitle">
              Your signature has been recorded.
            </p>
            <p className="confirm-subtitle" style={{ marginTop: 8 }}>
              The administrator will send you a fully executed copy once all parties have signed.
            </p>
          </div>
        </div>
      </>
    );
  }

  // Identity confirmation gate — shown before the document
  if (!identityConfirmed) {
    return (
      <>
        <Head><title>Confirm Identity — NSD SignVault</title></Head>
        <SigningHeader title={lease.title} />
        <div className="page-wrapper" style={{ paddingTop: 60 }}>
          <div className="card" style={{ maxWidth: 480, margin: '0 auto', padding: '36px 32px' }}>
            <div style={{ fontSize: '1.5rem', marginBottom: 8 }}>✍️</div>
            <h2 style={{ marginBottom: 6 }}>Confirm Your Identity</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 28, lineHeight: 1.6 }}>
              Before signing <strong>{lease.title}</strong>, please enter your full name and initials.
              Your name will be applied to all signature fields and your initials to all initial fields.
            </p>

            <div className="form-group">
              <label className="form-label">
                Full Name <span style={{ color: 'var(--gold)' }}>*</span>
              </label>
              <input
                className="form-input"
                value={nameInput}
                onChange={(e) => { setNameInput(e.target.value); setNameError(''); }}
                placeholder={`Enter your full name`}
                onKeyDown={(e) => e.key === 'Enter' && handleConfirmIdentity()}
                autoFocus
              />
              {nameError && (
                <div style={{ color: 'var(--danger, #c0392b)', fontSize: '0.8rem', marginTop: 6 }}>{nameError}</div>
              )}
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
                Must match the name on file
              </div>
            </div>

            <div className="form-group" style={{ marginTop: 16 }}>
              <label className="form-label">
                Initials <span style={{ color: 'var(--gold)' }}>*</span>
              </label>
              <input
                className="form-input"
                value={initialsInput}
                onChange={(e) => setInitialsInput(e.target.value.toUpperCase())}
                placeholder="e.g. LT"
                style={{ maxWidth: 120, fontFamily: "'Dancing Script', cursive", fontSize: '1.1rem', textTransform: 'uppercase' }}
                onKeyDown={(e) => e.key === 'Enter' && handleConfirmIdentity()}
              />
            </div>

            <button
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center', marginTop: 24 }}
              disabled={!nameInput.trim() || !initialsInput.trim()}
              onClick={handleConfirmIdentity}
            >
              Confirm &amp; Review Document →
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <Head>
        <title>Sign: {lease.title} — NSD SignVault</title>
      </Head>

      <SigningHeader title={lease.title} />

      <div className="page-wrapper" style={{ paddingTop: 24, maxWidth: 860, paddingBottom: 80 }}>
        {/* Consent banner */}
        <div className="consent-banner">
          <strong>Electronic Signature Consent:</strong> By clicking "Finish &amp; Sign", I agree that
          this typed signature constitutes my legal electronic signature under the U.S. ESIGN Act
          (15 U.S.C. § 7001) and carries the same legal weight as a handwritten signature.
        </div>

        <div style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 600 }}>Signing as: <span style={{ color: 'var(--accent)' }}>{signer.name}</span></div>
          {signer.email && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{signer.email}</div>}
        </div>

        {submitError && (
          <div className="alert" style={{ background: 'rgba(192,57,43,0.1)', color: 'var(--danger)', border: '1px solid var(--danger)', marginBottom: 16, borderRadius: 8, padding: '10px 16px' }}>
            {submitError}
          </div>
        )}

        <PdfSigningViewer
          leaseId={lease.id}
          fields={fields}
          signerId={signer.id}
          fieldValues={fieldValues}
          confirmedName={confirmedName}
          confirmedInitials={confirmedInitials}
          activeFieldId={activeFieldId}
          onFieldChange={(id, value) => {
            setFieldValues((prev) => ({ ...prev, [id]: value }));
            setActiveFieldId(null);
          }}
        />
      </div>

      {/* Fixed bottom action bar */}
      <div style={{
        position: 'fixed',
        bottom: 0, left: 0, right: 0,
        zIndex: 100,
        background: 'var(--bg-card)',
        borderTop: '1px solid var(--border)',
        padding: '12px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        boxShadow: '0 -2px 12px rgba(0,0,0,0.1)',
      }}>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          {allFilled
            ? `All ${inputFields.length} field${inputFields.length !== 1 ? 's' : ''} signed ✓`
            : `${filledCount} of ${inputFields.length} field${inputFields.length !== 1 ? 's' : ''} signed`}
        </div>
        {allFilled ? (
          <button
            className="btn btn-gold"
            disabled={submitting}
            onClick={handleSubmit}
            style={{ fontSize: '1rem', padding: '10px 32px' }}
          >
            {submitting ? 'Submitting...' : '✓ Finish & Sign'}
          </button>
        ) : (
          <button
            className="btn btn-primary"
            onClick={handleNext}
            style={{ padding: '10px 28px' }}
          >
            Next field →
          </button>
        )}
      </div>
    </>
  );
}

function SigningHeader({ title }: { title: string }) {
  return (
    <header style={{
      background: 'var(--accent)',
      padding: '14px 24px',
      display: 'flex',
      alignItems: 'center',
      gap: 12,
    }}>
      <AppIcon size={24} />
      <span style={{ fontFamily: 'Georgia, serif', fontWeight: 700, color: '#fff', fontSize: '1.1rem' }}>NSD SignVault</span>
      <span style={{ color: 'rgba(255,255,255,0.5)', margin: '0 4px' }}>·</span>
      <span style={{ color: 'rgba(255,255,255,0.85)', fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
    </header>
  );
}

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const { token } = ctx.params as { token: string };
  const db = getDb();

  const signer = db.prepare('SELECT * FROM signers WHERE token = ?').get(token) as any;
  if (!signer) {
    return { notFound: true };
  }

  const lease = db.prepare('SELECT * FROM leases WHERE id = ?').get(signer.lease_id) as any;
  if (!lease) {
    return { notFound: true };
  }

  const fields = db.prepare('SELECT * FROM signature_fields WHERE lease_id = ?').all(signer.lease_id) as any[];

  // Check if countersigner link is locked (must wait for all primary signers)
  const isCountersigner = signer.signing_group === 'countersigner';
  let locked = false;

  if (isCountersigner && !signer.signed_at) {
    const primary = db.prepare("SELECT * FROM signers WHERE lease_id = ? AND signing_group = 'primary'").all(signer.lease_id) as any[];
    const allPrimarySigned = primary.length > 0 && primary.every((s: any) => s.signed_at);
    locked = !allPrimarySigned;
  }

  const leaseCompleted = lease.status === 'signed';

  return {
    props: {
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
        token: signer.token,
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
        value: f.value || null,
      })),
      locked,
      alreadySigned: !!signer.signed_at,
      leaseCompleted,
    },
  };
};
