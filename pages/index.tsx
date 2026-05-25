import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useState } from 'react';
import { useRouter } from 'next/router';
import { getDb } from '../lib/db';
import { runCleanupIfDue } from '../lib/cleanup';
import { formatDateShort } from '../lib/formatDate';
import ThemeToggle from '../components/ThemeToggle';
import AppIcon from '../components/AppIcon';

interface SignerProgress {
  total: number;
  signed: number;
}

interface LeaseRow {
  id: string;
  title: string;
  status: string;
  created_at: string;
  signerProgress: SignerProgress;
}

interface Props {
  leases: LeaseRow[];
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  sent: 'In Progress',
  signed: 'Signed',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`badge badge-${status}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function DocumentIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--gold)', flexShrink: 0 }}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function LeaseCard({ lease, onClick }: { lease: LeaseRow; onClick: () => void }) {
  const { total, signed } = lease.signerProgress;
  const pct = total > 0 ? (signed / total) * 100 : 0;
  const isComplete = signed === total && total > 0;

  return (
    <div
      className="card card-clickable"
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); }}
      role="button"
      tabIndex={0}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
        <DocumentIcon />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 600, fontFamily: 'Georgia, serif' }}>{lease.title}</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {lease.status === 'signed' && (
                <a
                  href={`/api/leases/${lease.id}/download`}
                  download
                  onClick={(e) => e.stopPropagation()}
                  className="btn btn-primary btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  ⬇ Download
                </a>
              )}
              <StatusBadge status={lease.status} />
            </div>
          </div>
          <div style={{ marginTop: 4, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Created {formatDateShort(lease.created_at)}
          </div>
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4 }}>
          <span>{signed} of {total} signed</span>
          {isComplete && <span style={{ color: 'var(--signed-text)', fontWeight: 600 }}>Complete</span>}
        </div>
        <div className="progress-bar">
          <div
            className={`progress-fill${isComplete ? ' complete' : ''}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

type Tab = 'active' | 'completed';

interface TabButtonProps {
  id: Tab;
  label: string;
  count: number;
  activeTab: Tab;
  onSelect: (id: Tab) => void;
}

function TabButton({ id, label, count, activeTab, onSelect }: TabButtonProps) {
  const isActive = activeTab === id;
  return (
    <button
      onClick={() => onSelect(id)}
      style={{
        padding: '8px 20px',
        border: 'none',
        borderBottom: `2.5px solid ${isActive ? 'var(--accent)' : 'transparent'}`,
        background: 'transparent',
        color: isActive ? 'var(--accent)' : 'var(--text-muted)',
        fontWeight: isActive ? 700 : 400,
        fontSize: '0.92rem',
        cursor: 'pointer',
        fontFamily: 'inherit',
        display: 'flex',
        alignItems: 'center',
        gap: 7,
      }}
    >
      {label}
      <span style={{
        fontSize: '0.72rem', fontWeight: 600,
        background: isActive ? 'var(--accent)' : 'var(--bg-subtle)',
        color: isActive ? '#fff' : 'var(--text-muted)',
        borderRadius: 999, padding: '1px 7px',
      }}>{count}</span>
    </button>
  );
}

export default function Dashboard({ leases }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('active');

  const active = leases.filter((l) => l.status !== 'signed');
  const completed = leases.filter((l) => l.status === 'signed');
  const visible = tab === 'active' ? active : completed;

  return (
    <>
      <Head>
        <title>NSD SignVault — Dashboard</title>
      </Head>

      <header className="page-header">
        <div className="app-name">
          <AppIcon />
          NSD SignVault
        </div>
        <ThemeToggle />
      </header>

      <div className="page-wrapper" style={{ paddingTop: 40 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          <h1 style={{ fontSize: '1.6rem' }}>Documents</h1>
          <button className="btn btn-primary" onClick={() => router.push('/new')}>
            + New Document
          </button>
        </div>

        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: 24 }}>
          <TabButton id="active" label="Active" count={active.length} activeTab={tab} onSelect={setTab} />
          <TabButton id="completed" label="Completed" count={completed.length} activeTab={tab} onSelect={setTab} />
        </div>

        {visible.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '48px 32px' }}>
            <div style={{ fontSize: '2rem', marginBottom: 12 }}>📄</div>
            {tab === 'active' ? (
              <>
                <h2 style={{ marginBottom: 8 }}>No active documents</h2>
                <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>
                  Upload a PDF and invite signers to get started.
                </p>
                <button className="btn btn-primary" onClick={() => router.push('/new')}>
                  Create your first document
                </button>
              </>
            ) : (
              <>
                <h2 style={{ marginBottom: 8 }}>No completed documents</h2>
                <p style={{ color: 'var(--text-muted)' }}>
                  Documents will appear here once all parties have signed.
                </p>
              </>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {visible.map((lease) => (
              <LeaseCard
                key={lease.id}
                lease={lease}
                onClick={() => router.push(`/document/${lease.id}`)}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  runCleanupIfDue(); // throttled to once per month

  const db = getDb();

  const rows = db.prepare(`
    SELECT l.*,
      COUNT(s.id) as total_signers,
      SUM(CASE WHEN s.signed_at IS NOT NULL THEN 1 ELSE 0 END) as signed_count
    FROM leases l
    LEFT JOIN signers s ON s.lease_id = l.id
    GROUP BY l.id
    ORDER BY l.created_at DESC
  `).all() as any[];

  const leases: LeaseRow[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    status: row.status,
    created_at: row.created_at,
    signerProgress: {
      total: row.total_signers || 0,
      signed: row.signed_count || 0,
    },
  }));

  return { props: { leases } };
};
