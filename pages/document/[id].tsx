import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { getDb } from '../../lib/db';
import { formatDateTime } from '../../lib/formatDate';
import ThemeToggle from '../../components/ThemeToggle';
import AppIcon from '../../components/AppIcon';

interface Signer {
  id: string;
  name: string;
  email: string;
  role: string;
  signing_group: string;
  token: string;
  signed_at: string | null;
  ip_address: string | null;
}

interface AuditEvent {
  id: string;
  event: string;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  signer_id: string | null;
  signer_name: string | null;
}

interface Lease {
  id: string;
  title: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  original_filename: string;
  deletesOn: string | null;
}

interface Props {
  lease: Lease;
  signers: Signer[];
  auditEvents: AuditEvent[];
  allPrimarySigned: boolean;
  signingBaseUrl: string;
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'error'>('idle');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
      setTimeout(() => setState('idle'), 2000);
    } catch {
      setState('error');
      setTimeout(() => setState('idle'), 3000);
    }
  }

  return (
    <button className="btn btn-secondary btn-sm" onClick={copy} style={{ flexShrink: 0 }}>
      {state === 'copied' ? '✓ Copied' : state === 'error' ? '✗ Failed' : 'Copy Link'}
    </button>
  );
}

export default function DocumentDetail({ lease, signers, auditEvents, allPrimarySigned, signingBaseUrl }: Props) {
  const router = useRouter();

  const primarySigners = signers.filter((s) => s.signing_group === 'primary');
  const countersigners = signers.filter((s) => s.signing_group === 'countersigner');
  const allSigners = [...primarySigners, ...countersigners];

  const signedCount = signers.filter((s) => s.signed_at).length;
  const totalCount = signers.length;

  function getSigningLink(token: string) {
    return `${signingBaseUrl}/sign/${token}`;
  }

  return (
    <>
      <Head>
        <title>{lease.title} — NSD SignVault</title>
      </Head>

      <header className="page-header">
        <a href="/" className="app-name" style={{ textDecoration: 'none' }}>
          <AppIcon />
          NSD SignVault
        </a>
        <ThemeToggle />
      </header>

      <div className="page-wrapper" style={{ paddingTop: 36 }}>
        {/* Breadcrumb */}
        <div style={{ marginBottom: 20, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          <Link href="/" style={{ color: 'var(--text-muted)' }}>Dashboard</Link>
          <span style={{ margin: '0 6px' }}>›</span>
          <span>{lease.title}</span>
        </div>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 28, flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '1.7rem' }}>{lease.title}</h1>
              <span className={`badge badge-${lease.status}`}>{lease.status}</span>
            </div>
            <div style={{ marginTop: 6, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Created {formatDateTime(lease.created_at)} · {signedCount} of {totalCount} signed
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {lease.status === 'signed' && (
              <>
                <a href={`/api/leases/${lease.id}/download`} className="btn btn-primary" download>
                  ⬇ Download Signed PDF
                </a>
                <button
                  className="btn btn-secondary"
                  onClick={async () => {
                    try {
                      const r = await fetch(`/api/leases/${lease.id}/seal`, { method: 'POST' });
                      const body = await r.json().catch(() => ({}));
                      if (r.ok) router.replace(router.asPath);
                      else alert('Reseal failed: ' + (body.error || r.status));
                    } catch (e: any) { alert('Reseal failed: ' + e.message); }
                  }}
                >
                  ↺ Reseal
                </button>
              </>
            )}
            {lease.status !== 'signed' && signedCount === totalCount && totalCount > 0 && (
              <button
                className="btn btn-secondary"
                onClick={async () => {
                  try {
                    const r = await fetch(`/api/leases/${lease.id}/seal`, { method: 'POST' });
                    const body = await r.json().catch(() => ({}));
                    if (r.ok) router.replace(router.asPath);
                    else alert('Seal failed: ' + (body.error || r.status));
                  } catch (e: any) { alert('Seal failed: ' + e.message); }
                }}
              >
                ⚙ Retry Seal
              </button>
            )}
            <button
              className="btn btn-sm"
              style={{ background: 'transparent', color: '#c0392b', border: '1px solid #c0392b' }}
              onClick={async () => {
                if (!confirm(`Delete "${lease.title}" and all associated files? This cannot be undone.`)) return;
                try {
                  const r = await fetch(`/api/leases/${lease.id}/delete`, { method: 'DELETE' });
                  if (r.ok) router.push('/');
                  else { const b = await r.json().catch(() => ({})); alert('Delete failed: ' + (b.error || r.status)); }
                } catch (e: any) { alert('Delete failed: ' + e.message); }
              }}
            >
              🗑 Delete Document
            </button>
          </div>
        </div>

        {/* Auto-deletion notice for completed documents */}
        {lease.status === 'signed' && lease.deletesOn && (
          <div className="alert" style={{ marginBottom: 20, background: 'rgba(181,137,42,0.08)', border: '1px solid var(--gold)', color: 'var(--gold)', borderRadius: 8, padding: '10px 16px', fontSize: '0.875rem' }}>
            🗓 This document will be automatically deleted on <strong>{lease.deletesOn}</strong>. Download a copy to retain it.
          </div>
        )}

        {/* Prompt when all primary have signed but countersigners remain */}
        {allPrimarySigned && lease.status !== 'signed' && countersigners.some((c) => !c.signed_at) && (
          <div className="alert alert-success" style={{ marginBottom: 20 }}>
            ✅ All primary signers have signed — ready for countersignature
          </div>
        )}

        {/* Signers */}
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: '1.1rem', marginBottom: 16 }}>Signers</h2>

          {allSigners.map((signer) => {
            const isCountersigner = signer.signing_group === 'countersigner';
            const isLocked = isCountersigner && !allPrimarySigned && !signer.signed_at;
            const link = getSigningLink(signer.token);

            return (
              <div key={signer.id} className="signer-row">
                <div className="signer-status-icon">
                  {signer.signed_at ? '✅' : isLocked ? '🔒' : '⏳'}
                </div>

                <div className="signer-info">
                  <div className="signer-name">
                    {signer.name}
                    <span style={{ marginLeft: 8, fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                      {signer.role}
                    </span>
                    {isCountersigner && (
                      <span style={{ marginLeft: 6, fontSize: '0.7rem', background: 'var(--gold)', color: '#fff', padding: '1px 6px', borderRadius: 999, fontWeight: 600 }}>
                        countersigner
                      </span>
                    )}
                  </div>
                  {signer.email && <div className="signer-meta">{signer.email}</div>}

                  {signer.signed_at && (
                    <div className="signer-meta" style={{ color: 'var(--signed-text)', marginTop: 4 }}>
                      Signed {formatDateTime(signer.signed_at)}
                      {signer.ip_address && ` · IP: ${signer.ip_address}`}
                    </div>
                  )}

                  {!signer.signed_at && (
                    <div style={{ marginTop: 8 }}>
                      {isLocked ? (
                        <div className="locked-link">
                          🔒 Waiting for all primary signers to sign before this link is active
                        </div>
                      ) : (
                        <div className="signing-link-row">
                          <a
                            href={link}
                            target="_blank"
                            rel="noreferrer"
                            className="signing-link-input"
                            style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'var(--accent)', overflow: 'hidden', flex: 1 }}
                          >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.85rem' }}>{link}</span>
                          </a>
                          <CopyButton text={link} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Audit trail */}
        {auditEvents.length > 0 && (
          <div className="card">
            <h2 style={{ fontSize: '1.1rem', marginBottom: 16 }}>Audit Trail</h2>
            <table className="audit-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Event</th>
                  <th>Signer</th>
                  <th>IP Address</th>
                </tr>
              </thead>
              <tbody>
                {auditEvents.map((e) => (
                  <tr key={e.id}>
                    <td>{formatDateTime(e.created_at)}</td>
                    <td>{e.event}</td>
                    <td>{e.signer_name || '—'}</td>
                    <td>{e.ip_address || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const { id } = ctx.params as { id: string };
  const db = getDb();

  const lease = db.prepare('SELECT * FROM leases WHERE id = ?').get(id) as any;
  if (!lease) {
    return { notFound: true };
  }

  // primary before countersigner alphabetically
  const signers = db.prepare('SELECT * FROM signers WHERE lease_id = ? ORDER BY signing_group ASC').all(id) as any[];

  const auditRows = db.prepare(`
    SELECT ae.*, s.name as signer_name
    FROM audit_events ae
    LEFT JOIN signers s ON s.id = ae.signer_id
    WHERE ae.lease_id = ?
    ORDER BY ae.created_at ASC
  `).all(id) as any[];

  const primarySigners = signers.filter((s: any) => s.signing_group === 'primary');
  const allPrimarySigned = primarySigners.length > 0 && primarySigners.every((s: any) => s.signed_at);

  const signingBaseUrl = process.env.SIGNING_BASE_URL || 'http://localhost:3001';

  let deletesOn: string | null = null;
  if (lease.status === 'signed' && lease.created_at) {
    const iso = lease.created_at.includes('Z') || lease.created_at.includes('+')
      ? lease.created_at
      : lease.created_at.replace(' ', 'T') + 'Z';
    const d = new Date(iso);
    d.setMonth(d.getMonth() + 3);
    deletesOn = d.toLocaleDateString('en-US', {
      timeZone: 'America/Los_Angeles',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  return {
    props: {
      lease: {
        id: lease.id,
        title: lease.title,
        status: lease.status,
        created_at: lease.created_at,
        completed_at: lease.completed_at || null,
        original_filename: lease.original_filename,
        deletesOn,
      },
      signers: signers.map((s: any) => ({
        id: s.id,
        name: s.name,
        email: s.email || '',
        role: s.role,
        signing_group: s.signing_group,
        token: s.token,
        signed_at: s.signed_at || null,
        ip_address: s.ip_address || null,
      })),
      auditEvents: auditRows.map((e: any) => ({
        id: e.id,
        event: e.event,
        ip_address: e.ip_address || null,
        user_agent: e.user_agent || null,
        created_at: e.created_at,
        signer_id: e.signer_id || null,
        signer_name: e.signer_name || null,
      })),
      allPrimarySigned,
      signingBaseUrl,
    },
  };
};
