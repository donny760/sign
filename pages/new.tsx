import Head from 'next/head';
import { useRouter } from 'next/router';
import { useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import ThemeToggle from '../components/ThemeToggle';
import AppIcon from '../components/AppIcon';

const PdfFieldPlacer = dynamic(() => import('../components/PdfFieldPlacer'), { ssr: false });

const SIGNER_COLORS = ['#1b3a6b', '#8b3a1a', '#1a5c2a'];

interface Signer {
  id: string;
  name: string;
  email: string;
  role: string;
  signingGroup: 'primary' | 'countersigner';
}

interface Field {
  id: string;
  signerId: string;
  type: 'signature' | 'initials' | 'date';
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

function StepsNav({ step }: { step: number }) {
  const steps = ['Upload Documents', 'Add Signers', 'Place Fields'];
  return (
    <div className="steps-nav">
      {steps.map((label, i) => {
        const num = i + 1;
        const isActive = step === num;
        const isDone = step > num;
        return (
          <div key={num} style={{ display: 'flex', alignItems: 'center', flex: i < steps.length - 1 ? 1 : 'none' }}>
            <div className={`step-item${isActive ? ' active' : ''}${isDone ? ' done' : ''}`} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="step-num">{isDone ? '✓' : num}</div>
              <span className="step-label">{label}</span>
            </div>
            {i < steps.length - 1 && <div className="step-connector" style={{ flex: 1, height: 1, background: 'var(--border)', margin: '0 12px' }} />}
          </div>
        );
      })}
    </div>
  );
}

// Step 1 — multiple PDF upload
function UploadStep({ onNext }: { onNext: (files: File[], title: string) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function addFiles(incoming: FileList | null) {
    if (!incoming) return;
    const pdfs = Array.from(incoming).filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (pdfs.length === 0) {
      alert('Only PDF files are accepted.');
      return;
    }
    const next = [...files, ...pdfs];
    setFiles(next);
    if (!title && next.length > 0) {
      setTitle(next[0].name.replace(/\.pdf$/i, '').replace(/\s*[-_]+\s*/g, ' ').trim());
    }
  }

  function removeFile(idx: number) {
    const next = files.filter((_, i) => i !== idx);
    setFiles(next);
    if (next.length === 0) setTitle('');
  }

  function moveFile(idx: number, dir: -1 | 1) {
    const next = [...files];
    const swap = idx + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    setFiles(next);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  }

  const totalSize = files.reduce((s, f) => s + f.size, 0);

  return (
    <div className="card" style={{ maxWidth: 580, margin: '0 auto' }}>
      <h2 style={{ marginBottom: 6 }}>Upload Documents</h2>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 20 }}>
        Upload one or more PDFs — they'll be merged into a single document for signing.
      </p>

      <div
        className={`upload-zone${dragging ? ' dragover' : ''}`}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        role="button"
        tabIndex={0}
        aria-label="Upload PDF files"
        style={{ marginBottom: files.length > 0 ? 16 : 0 }}
      >
        <div className="upload-zone-icon">📄</div>
        <div className="upload-zone-text">
          <strong>Click to add PDF{files.length > 0 ? 's' : ''}</strong> or drag & drop here
        </div>
        {files.length > 0 && (
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 4 }}>
            {files.length} file{files.length !== 1 ? 's' : ''} · {(totalSize / 1024).toFixed(0)} KB total
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => addFiles(e.target.files)}
        />
      </div>

      {files.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 20 }}>
          {files.map((f, idx) => (
            <div key={idx} style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 10px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 6,
            }}>
              <span style={{ fontSize: '1rem' }}>📄</span>
              <span style={{ flex: 1, fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {f.name}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                {(f.size / 1024).toFixed(0)} KB
              </span>
              <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                <button
                  onClick={(e) => { e.stopPropagation(); moveFile(idx, -1); }}
                  disabled={idx === 0}
                  title="Move up"
                  style={{ background: 'none', border: 'none', cursor: idx === 0 ? 'default' : 'pointer', opacity: idx === 0 ? 0.3 : 1, fontSize: '0.8rem', padding: '2px 4px', color: 'var(--text-muted)' }}
                >↑</button>
                <button
                  onClick={(e) => { e.stopPropagation(); moveFile(idx, 1); }}
                  disabled={idx === files.length - 1}
                  title="Move down"
                  style={{ background: 'none', border: 'none', cursor: idx === files.length - 1 ? 'default' : 'pointer', opacity: idx === files.length - 1 ? 0.3 : 1, fontSize: '0.8rem', padding: '2px 4px', color: 'var(--text-muted)' }}
                >↓</button>
                <button
                  onClick={(e) => { e.stopPropagation(); removeFile(idx); }}
                  title="Remove"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.9rem', padding: '2px 4px', color: 'var(--text-muted)' }}
                >×</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="form-group">
        <label className="form-label">Document Title</label>
        <input
          className="form-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. 123 Main St — Unit 4B Lease 2024"
        />
      </div>

      <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
        <button
          className="btn btn-primary"
          disabled={files.length === 0 || !title.trim()}
          onClick={() => onNext(files, title.trim())}
        >
          Continue →
        </button>
      </div>
    </div>
  );
}

// Step 2
function SignersStep({
  signers,
  onSignersChange,
  onBack,
  onNext,
}: {
  signers: Signer[];
  onSignersChange: (s: Signer[]) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  function addSigner() {
    if (signers.length >= 3) return;
    const newSigner: Signer = {
      id: crypto.randomUUID(),
      name: '',
      email: '',
      role: '',
      signingGroup: 'primary',
    };
    onSignersChange([...signers, newSigner]);
  }

  function updateSigner(id: string, updates: Partial<Signer>) {
    onSignersChange(signers.map((s) => (s.id === id ? { ...s, ...updates } : s)));
  }

  function removeSigner(id: string) {
    onSignersChange(signers.filter((s) => s.id !== id));
  }

  const canProceed = signers.length > 0 && signers.every((s) => s.name.trim() && s.role.trim());
  const hasCountersigner = signers.some((s) => s.signingGroup === 'countersigner');

  return (
    <div className="card" style={{ maxWidth: 600, margin: '0 auto' }}>
      <h2 style={{ marginBottom: 8 }}>Add Signers</h2>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 24 }}>
        Add up to 3 signers. Tenants sign first; the landlord signs last after all tenants have signed.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {signers.map((signer, idx) => (
          <div key={signer.id} style={{ border: '1.5px solid var(--border)', borderRadius: 8, padding: 16, position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <span
                style={{ backgroundColor: SIGNER_COLORS[idx], width: 12, height: 12, borderRadius: '50%', display: 'inline-block', flexShrink: 0 }}
              />
              <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>Signer {idx + 1}</span>
              <button
                style={{ marginLeft: 'auto', background: 'none', border: '1px solid var(--border)', borderRadius: 4, padding: '2px 8px', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '0.8rem' }}
                onClick={() => removeSigner(signer.id)}
              >
                ✕ Remove
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Name <span style={{ color: 'var(--gold)' }}>*</span></label>
                <input
                  className="form-input"
                  value={signer.name}
                  onChange={(e) => updateSigner(signer.id, { name: e.target.value })}
                  placeholder="Full name"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Email <span style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: '0.8rem' }}>(optional)</span></label>
                <input
                  className="form-input"
                  type="email"
                  value={signer.email}
                  onChange={(e) => updateSigner(signer.id, { email: e.target.value })}
                  placeholder="email@example.com"
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, marginTop: 12, alignItems: 'end' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Role <span style={{ color: 'var(--gold)' }}>*</span></label>
                <input
                  className="form-input"
                  list={`role-suggestions-${signer.id}`}
                  value={signer.role}
                  onChange={(e) => updateSigner(signer.id, { role: e.target.value })}
                  placeholder="e.g. Tenant, Landlord, Guarantor…"
                />
                <datalist id={`role-suggestions-${signer.id}`}>
                  <option value="Tenant" />
                  <option value="Landlord" />
                  <option value="Co-Tenant" />
                  <option value="Guarantor" />
                  <option value="Co-Signer" />
                  <option value="Property Manager" />
                  <option value="Agent" />
                  <option value="Witness" />
                  <option value="Notary" />
                </datalist>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '10px 0', whiteSpace: 'nowrap', fontSize: '0.85rem', color: signer.signingGroup === 'countersigner' ? 'var(--gold)' : 'var(--text-muted)', fontWeight: signer.signingGroup === 'countersigner' ? 600 : 400 }}>
                <input
                  type="checkbox"
                  checked={signer.signingGroup === 'countersigner'}
                  onChange={(e) => updateSigner(signer.id, { signingGroup: e.target.checked ? 'countersigner' : 'primary' })}
                  style={{ accentColor: 'var(--gold)', width: 15, height: 15 }}
                />
                Signs last
              </label>
            </div>
          </div>
        ))}
      </div>

      {signers.length < 3 && (
        <button
          className="btn btn-secondary"
          style={{ marginTop: 16, width: '100%' }}
          onClick={addSigner}
        >
          + Add Signer
        </button>
      )}

      {!hasCountersigner && signers.length > 0 && (
        <div className="alert alert-gold" style={{ marginTop: 16 }}>
          Tip: check "Signs last" on any signer who should countersign after all others.
        </div>
      )}

      <div style={{ marginTop: 24, display: 'flex', justifyContent: 'space-between' }}>
        <button className="btn btn-secondary" onClick={onBack}>← Back</button>
        <button className="btn btn-primary" disabled={!canProceed} onClick={onNext}>
          Continue →
        </button>
      </div>
    </div>
  );
}

// Step 3
function FieldsStep({
  pdfFiles,
  signers,
  fields,
  onFieldsChange,
  onBack,
  onSubmit,
  submitting,
  submitError,
}: {
  pdfFiles: File[];
  signers: Signer[];
  fields: Field[];
  onFieldsChange: (f: Field[]) => void;
  onBack: () => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string;
}) {
  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Place Signature Fields</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 4, marginBottom: 0 }}>
          Select a signer and field type, then click on the PDF. Drag to reposition.
        </p>
      </div>

      {/* Fixed bottom action bar */}
      <div style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 100,
        background: 'var(--bg-card)',
        borderTop: '1px solid var(--border)',
        padding: '12px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        boxShadow: '0 -2px 12px rgba(0,0,0,0.08)',
      }}>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          {submitError
            ? <span style={{ color: '#c0392b' }}>{submitError}</span>
            : fields.length === 0
              ? 'Place at least one field to continue'
              : `${fields.length} field${fields.length !== 1 ? 's' : ''} placed`}
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <button className="btn btn-secondary" onClick={onBack}>← Back</button>
          <button
            className="btn btn-primary"
            disabled={fields.length === 0 || submitting}
            onClick={onSubmit}
          >
            {submitting ? 'Creating...' : 'Create Document →'}
          </button>
        </div>
      </div>

      {/* Spacer so content isn't hidden behind fixed bar */}
      <div style={{ paddingBottom: 64 }}>

      <PdfFieldPlacer
        pdfFiles={pdfFiles}
        signers={signers}
        fields={fields}
        onFieldsChange={onFieldsChange}
        signerColors={SIGNER_COLORS}
      />
      </div>
    </div>
  );
}

export default function NewDocument() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [signers, setSigners] = useState<Signer[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  async function handleSubmit() {
    if (pdfFiles.length === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError('');

    try {
      const formData = new FormData();
      for (const file of pdfFiles) {
        formData.append('pdf', file);
      }
      formData.append('title', title);
      formData.append('signers', JSON.stringify(signers));
      formData.append('fields', JSON.stringify(fields));

      const res = await fetch('/api/leases/create', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Unknown error' }));
        throw new Error(err.error || 'Failed to create document');
      }

      const { id } = await res.json();
      router.push(`/document/${id}`);
    } catch (err: any) {
      setSubmitError(err.message || 'An error occurred');
      setSubmitting(false);
    }
  }

  return (
    <>
      <Head>
        <title>New Document — NSD SignVault</title>
      </Head>

      <header className="page-header">
        <a href="/" className="app-name" style={{ textDecoration: 'none' }}>
          <AppIcon />
          NSD SignVault
        </a>
        <ThemeToggle />
      </header>

      <div className="page-wrapper" style={{ paddingTop: 40 }}>
        <StepsNav step={step} />

        {step === 1 && (
          <UploadStep
            onNext={(files, t) => {
              setPdfFiles(files);
              setTitle(t);
              setStep(2);
            }}
          />
        )}

        {step === 2 && (
          <SignersStep
            signers={signers}
            onSignersChange={setSigners}
            onBack={() => setStep(1)}
            onNext={() => setStep(3)}
          />
        )}

        {step === 3 && pdfFiles.length > 0 && (
          <FieldsStep
            pdfFiles={pdfFiles}
            signers={signers}
            fields={fields}
            onFieldsChange={setFields}
            onBack={() => setStep(2)}
            onSubmit={handleSubmit}
            submitting={submitting}
            submitError={submitError}
          />
        )}
      </div>
    </>
  );
}
