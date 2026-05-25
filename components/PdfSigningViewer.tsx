import { useState } from 'react';
import { usePdfPagesFromUrl } from '../hooks/usePdfPages';

const ZOOM_LEVELS = [0.75, 1, 1.25, 1.5, 2];
const ZOOM_LABELS: Record<number, string> = { 0.75: '75%', 1: '100%', 1.25: '125%', 1.5: '150%', 2: '200%' };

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

interface Props {
  leaseId: string;
  fields: SignatureField[];
  signerId: string;
  fieldValues: Record<string, string>;
  confirmedName: string;
  confirmedInitials: string;
  activeFieldId: string | null;
  onFieldChange: (id: string, value: string) => void;
}

export default function PdfSigningViewer({ leaseId, fields, signerId, fieldValues, confirmedName, confirmedInitials, activeFieldId, onFieldChange }: Props) {
  const { pageImages, loading, error } = usePdfPagesFromUrl(leaseId);
  const [zoom, setZoom] = useState(1);
  const [nowLabel] = useState(() => {
    const n = new Date();
    return `${String(n.getMonth() + 1).padStart(2, '0')}/${String(n.getDate()).padStart(2, '0')}/${n.getFullYear()} ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
  });

  const myFields = fields.filter((f) => f.signer_id === signerId);

  if (loading) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
        Loading document...
      </div>
    );
  }

  if (error) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 48, color: '#c0392b' }}>
        ⚠ Could not load document: {error}
      </div>
    );
  }

  return (
    <div>
      {/* Zoom toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginRight: 4 }}>Zoom:</span>
        {ZOOM_LEVELS.map((level) => (
          <button
            key={level}
            onClick={() => setZoom(level)}
            style={{
              padding: '3px 10px',
              border: `1.5px solid ${zoom === level ? 'var(--accent)' : 'var(--border)'}`,
              borderRadius: 6,
              background: zoom === level ? 'var(--accent)' : 'transparent',
              color: zoom === level ? '#fff' : 'var(--text-muted)',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {ZOOM_LABELS[level]}
          </button>
        ))}
      </div>

      {/* All pages stacked */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {pageImages.map((src, pageIndex) => {
          const pageFields = fields.filter((f) => f.page === pageIndex);
          return (
            <div key={pageIndex} style={{ overflowX: 'auto' }}>
              {pageImages.length > 1 && (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 4, paddingLeft: 2 }}>
                  Page {pageIndex + 1}
                </div>
              )}
              <div style={{ display: 'inline-block', zoom: zoom } as React.CSSProperties}>
                <div style={{ position: 'relative', display: 'inline-block', lineHeight: 0, border: '1px solid var(--border)', borderRadius: 6, userSelect: 'none' }}>
                  <img
                    src={src}
                    alt={`Page ${pageIndex + 1}`}
                    style={{ display: 'block' }}
                    draggable={false}
                  />

                  {pageFields.map((field) => {
                    const isMine = field.signer_id === signerId;
                    const value = fieldValues[field.id] || field.value || '';

                    return (
                      <div
                        key={field.id}
                        style={{ position: 'absolute', left: field.x, top: field.y, width: field.width, height: field.height }}
                      >
                        {isMine && field.type === 'date' ? (
                          <div style={{
                            width: '100%', height: '100%',
                            border: '1.5px dashed #b5892a', borderRadius: 3,
                            background: 'rgba(255,255,255,0.92)',
                            display: 'flex', alignItems: 'center',
                            padding: '0 4px', overflow: 'hidden',
                          }}>
                            <input
                              readOnly
                              value={nowLabel}
                              style={{
                                width: '100%', border: 'none', background: 'transparent', outline: 'none',
                                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                                color: '#b5892a', fontSize: 11,
                                cursor: 'default', padding: 0, textAlign: 'center',
                              }}
                            />
                          </div>
                        ) : isMine && value ? (
                          /* Signed */
                          <div
                            id={`field-${field.id}`}
                            style={{
                              width: '100%', height: '100%',
                              border: '2px solid #1b3a6b', borderRadius: 3,
                              background: 'rgba(255,255,255,0.95)',
                              display: 'flex', alignItems: 'center',
                              padding: '0 4px', overflow: 'hidden',
                            }}
                          >
                            <input
                              readOnly
                              value={value}
                              style={{
                                flex: 1, minWidth: 0,
                                border: 'none', background: 'transparent', outline: 'none',
                                fontFamily: "'Dancing Script', cursive", fontStyle: 'italic',
                                color: '#1b3a6b',
                                fontSize: field.type === 'signature' ? 20 : 15,
                                cursor: 'default', padding: 0, textAlign: 'center',
                              }}
                            />
                            <button
                              onClick={() => onFieldChange(field.id, '')}
                              title="Clear"
                              style={{
                                background: 'none', border: 'none', cursor: 'pointer',
                                color: '#1b3a6b', fontSize: 13, padding: '0 2px',
                                flexShrink: 0, opacity: 0.5, lineHeight: 1,
                              }}
                            >×</button>
                          </div>
                        ) : isMine ? (
                          /* Cleared — click to re-apply */
                          <div
                            id={`field-${field.id}`}
                            onClick={() => {
                              const val = field.type === 'signature' ? confirmedName : confirmedInitials;
                              if (val) onFieldChange(field.id, val);
                            }}
                            style={{
                              width: '100%', height: '100%',
                              border: `2px solid ${activeFieldId === field.id ? '#b5892a' : '#e55347'}`,
                              borderRadius: 3,
                              background: activeFieldId === field.id ? 'rgba(181,137,42,0.12)' : 'rgba(229,83,71,0.08)',
                              display: 'flex', alignItems: 'center',
                              padding: '0 6px', cursor: 'pointer',
                              transition: 'all 0.15s ease',
                              boxShadow: activeFieldId === field.id ? '0 0 0 3px rgba(181,137,42,0.3)' : undefined,
                              overflow: 'hidden',
                            }}
                          >
                            <span style={{
                              flex: 1, textAlign: 'center',
                              fontSize: field.type === 'signature' ? 11 : 9,
                              fontWeight: 600,
                              color: activeFieldId === field.id ? '#b5892a' : '#c0392b',
                              pointerEvents: 'none',
                              letterSpacing: '0.01em',
                              overflow: 'hidden',
                              whiteSpace: 'nowrap',
                            }}>
                              {field.type === 'signature' ? 'Click to sign' : 'Initial'}
                            </span>
                          </div>
                        ) : (
                          /* Other signer */
                          <div
                            style={{
                              width: '100%', height: '100%',
                              border: '1.5px solid rgba(100,100,150,0.3)', borderRadius: 3,
                              background: 'rgba(255,255,255,0.85)',
                              display: 'flex', alignItems: 'center',
                              padding: '0 4px', overflow: 'hidden',
                              pointerEvents: 'none',
                            }}
                          >
                            <input
                              readOnly
                              value={value}
                              aria-label="Signature from another signer"
                              placeholder="other signer"
                              style={{
                                width: '100%', border: 'none', background: 'transparent', outline: 'none',
                                fontFamily: "'Dancing Script', cursive", fontStyle: 'italic',
                                color: 'rgba(60,80,140,0.7)',
                                fontSize: field.type === 'signature' ? 18 : 14,
                                cursor: 'default', padding: 0,
                              }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Fields checklist */}
      {myFields.length > 0 && (
        <div style={{ marginTop: 16, padding: '12px 16px', background: 'var(--bg-subtle)', borderRadius: 8, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Your fields
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {myFields.map((f) => {
              const filled = f.type === 'date' || !!(fieldValues[f.id] || '').trim();
              return (
                <div
                  key={f.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    padding: '4px 10px', borderRadius: 999,
                    background: filled ? 'var(--signed-bg)' : 'rgba(229, 83, 71, 0.1)',
                    color: filled ? 'var(--signed-text)' : 'var(--danger)',
                    fontSize: '0.78rem', fontWeight: 500,
                  }}
                >
                  <span>{filled ? '✓' : '○'}</span>
                  <span style={{ textTransform: 'capitalize' }}>{f.type === 'date' ? '📅 date stamp' : f.type} · p{f.page + 1}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
