import { useEffect, useState } from 'react';
import { usePdfPagesFromFiles } from '../hooks/usePdfPages';

const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5];
const ZOOM_LABELS: Record<number, string> = { 0.5: '50%', 0.75: '75%', 1: '100%', 1.25: '125%', 1.5: '150%' };

interface Signer {
  id: string;
  name: string;
  email: string;
  role: string;
  signingGroup: string;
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

interface Props {
  pdfFiles: File[];
  signers: Signer[];
  fields: Field[];
  onFieldsChange: (fields: Field[]) => void;
  signerColors: string[];
}

const FIELD_SIZES = {
  signature: { width: 160, height: 40 },
  initials: { width: 56, height: 40 },
  date: { width: 130, height: 28 },
};

interface DragState {
  fieldId: string;
  mouseStartX: number;
  mouseStartY: number;
  fieldOrigX: number;
  fieldOrigY: number;
  page: number;
  moved: boolean;
}

export default function PdfFieldPlacer({ pdfFiles, signers, fields, onFieldsChange, signerColors }: Props) {
  const { pageImages, pageDims, loading } = usePdfPagesFromFiles(pdfFiles);
  const [activeSignerId, setActiveSignerId] = useState<string>(signers[0]?.id || '');
  const [fieldType, setFieldType] = useState<'signature' | 'initials' | 'date'>('signature');
  const [placing, setPlacing] = useState(false);
  const [dragging, setDragging] = useState<DragState | null>(null);
  const [zoom, setZoom] = useState(0.75);

  // Global mouseup ends drag
  useEffect(() => {
    function handleMouseUp() {
      setDragging(null);
    }
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  // Global mousemove updates dragged field position
  useEffect(() => {
    if (!dragging) return;

    function handleMouseMove(e: MouseEvent) {
      setDragging((prev) => {
        if (!prev) return null;
        const dx = e.clientX - prev.mouseStartX;
        const dy = e.clientY - prev.mouseStartY;
        const moved = Math.abs(dx) > 2 || Math.abs(dy) > 2;
        return { ...prev, moved };
      });

      onFieldsChange(
        fields.map((f) => {
          if (f.id !== dragging.fieldId) return f;
          const dim = pageDims[f.page] || { width: 9999, height: 9999 };
          // Screen px → canvas px: divide by zoom
          const dx = (e.clientX - dragging.mouseStartX) / zoom;
          const dy = (e.clientY - dragging.mouseStartY) / zoom;
          return {
            ...f,
            x: Math.max(0, Math.min(dragging.fieldOrigX + dx, dim.width - f.width)),
            y: Math.max(0, Math.min(dragging.fieldOrigY + dy, dim.height - f.height)),
          };
        })
      );
    }

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [dragging, fields, pageDims, onFieldsChange, zoom]);

  function handlePageClick(e: React.MouseEvent<HTMLDivElement>, pageIndex: number) {
    if (dragging?.moved) return;
    if (!placing) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const dim = pageDims[pageIndex] || { width: rect.width, height: rect.height };
    // Normalize display pixels → canvas pixels so positions are layout-independent
    const scaleX = dim.width / rect.width;
    const scaleY = dim.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const size = FIELD_SIZES[fieldType];

    const newField: Field = {
      id: crypto.randomUUID(),
      signerId: activeSignerId,
      type: fieldType,
      page: pageIndex,
      x: Math.max(0, x - size.width / 2),
      y: Math.max(0, y - size.height / 2),
      width: size.width,
      height: size.height,
    };

    onFieldsChange([...fields, newField]);
    setPlacing(false);
  }

  function startDrag(e: React.MouseEvent, field: Field) {
    e.stopPropagation();
    e.preventDefault();
    setDragging({
      fieldId: field.id,
      mouseStartX: e.clientX,
      mouseStartY: e.clientY,
      fieldOrigX: field.x,
      fieldOrigY: field.y,
      page: field.page,
      moved: false,
    });
  }

  function removeField(id: string) {
    onFieldsChange(fields.filter((f) => f.id !== id));
  }

  const activeColor = signerColors[signers.findIndex((s) => s.id === activeSignerId)] || '#1b3a6b';

  return (
    <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
      {/* Sidebar */}
      <div className="card" style={{ width: 240, flexShrink: 0, position: 'sticky', top: 80, maxHeight: 'calc(100vh - 100px)', overflowY: 'auto' }}>
        <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 12 }}>
          Active Signer
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
          {signers.map((signer, idx) => (
            <button
              key={signer.id}
              onClick={() => setActiveSignerId(signer.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 10px',
                border: `2px solid ${activeSignerId === signer.id ? signerColors[idx] : 'var(--border)'}`,
                borderRadius: 6,
                background: activeSignerId === signer.id ? `${signerColors[idx]}15` : 'transparent',
                cursor: 'pointer',
                textAlign: 'left',
                color: 'var(--text-primary)',
                fontFamily: 'inherit',
                fontSize: '0.85rem',
                transition: 'all 0.15s ease',
              }}
            >
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: signerColors[idx], flexShrink: 0, display: 'inline-block' }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{signer.name || `Signer ${idx + 1}`}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>{signer.role}</div>
              </div>
            </button>
          ))}
        </div>

        <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
          Field Type
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
          {([
            { type: 'signature', label: '✍ Signature' },
            { type: 'initials',  label: '✏ Initials'  },
            { type: 'date',      label: '📅 Date stamp' },
          ] as const).map(({ type, label }) => (
            <button
              key={type}
              onClick={() => { setFieldType(type); setPlacing(true); }}
              style={{
                padding: '8px 12px',
                border: `2px solid ${fieldType === type && placing ? activeColor : 'var(--border)'}`,
                borderRadius: 6,
                background: fieldType === type && placing ? `${activeColor}15` : 'transparent',
                cursor: 'pointer',
                color: fieldType === type && placing ? activeColor : 'var(--text-muted)',
                fontFamily: 'inherit',
                fontSize: '0.85rem',
                fontWeight: 600,
                textAlign: 'left',
                transition: 'all 0.15s ease',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {placing && (
          <button
            className="btn btn-secondary"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => setPlacing(false)}
          >
            ✕ Cancel placement
          </button>
        )}

        {placing ? (
          <div className="alert alert-info" style={{ marginTop: 10, fontSize: '0.8rem' }}>
            Click anywhere on the document to place · Esc or Cancel to stop
          </div>
        ) : (
          <div style={{ marginTop: 4, fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
            Click a field type above to start placing · Drag to reposition
          </div>
        )}

        <div style={{ marginTop: 20, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
          <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
            Fields ({fields.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {fields.length === 0 && (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No fields placed yet.</div>
            )}
            {fields.map((f) => {
              const signerIdx = signers.findIndex((s) => s.id === f.signerId);
              const signer = signers[signerIdx];
              const color = signerColors[signerIdx] || '#1b3a6b';
              return (
                <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', background: 'var(--bg-subtle)', borderRadius: 5, fontSize: '0.78rem' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0, display: 'inline-block' }} />
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                    {signer?.name || '?'} · {f.type} · p{f.page + 1}
                  </span>
                  <button
                    onClick={() => removeField(f.id)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '0.9rem', padding: '0 2px', flexShrink: 0 }}
                  >×</button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scrollable PDF — all pages stacked */}
      <div style={{ flex: 1, minWidth: 0 }}>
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

        {loading ? (
          <div className="card" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
            Rendering document pages...
          </div>
        ) : (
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
                  {/*
                    CSS zoom scales image + overlays as a unit so field coords (canvas px)
                    always align with the rendered image regardless of zoom level.
                  */}
                  <div style={{ display: 'inline-block', zoom: zoom } as React.CSSProperties}>
                  <div
                    style={{
                      position: 'relative',
                      display: 'inline-block',
                      lineHeight: 0,
                      border: '1px solid var(--border)',
                      borderRadius: 6,
                      overflow: 'hidden',
                      cursor: placing ? 'crosshair' : 'default',
                      userSelect: 'none',
                    }}
                    onClick={(e) => handlePageClick(e, pageIndex)}
                  >
                    <img
                      src={src}
                      alt={`Page ${pageIndex + 1}`}
                      style={{ display: 'block' }}
                      draggable={false}
                    />

                    {pageFields.map((field) => {
                      const signerIdx = signers.findIndex((s) => s.id === field.signerId);
                      const signer = signers[signerIdx];
                      const color = signerColors[signerIdx] || '#1b3a6b';
                      const isBeingDragged = dragging?.fieldId === field.id;

                      return (
                        <div
                          key={field.id}
                          onMouseDown={(e) => !placing && startDrag(e, field)}
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            position: 'absolute',
                            left: field.x,
                            top: field.y,
                            width: field.width,
                            height: field.height,
                            border: `2px solid ${color}`,
                            background: isBeingDragged ? `${color}40` : `${color}20`,
                            borderRadius: 3,
                            display: 'flex',
                            alignItems: 'center',
                            padding: '2px 4px',
                            fontSize: 11,
                            fontWeight: 600,
                            color: color,
                            overflow: 'hidden',
                            whiteSpace: 'nowrap',
                            cursor: placing ? 'none' : isBeingDragged ? 'grabbing' : 'grab',
                            pointerEvents: placing ? 'none' : 'auto',
                            boxShadow: isBeingDragged ? `0 4px 12px ${color}40` : undefined,
                            zIndex: isBeingDragged ? 10 : 1,
                          }}
                        >
                          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 10 }}>
                            {signer?.name || '?'} · {field.type === 'date' ? '📅 date' : field.type}
                          </span>
                          <button
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => { e.stopPropagation(); removeField(field.id); }}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color, fontSize: 13, lineHeight: 1, padding: '0 1px', flexShrink: 0, fontWeight: 700 }}
                          >×</button>
                        </div>
                      );
                    })}
                  </div>
                  </div> {/* zoom wrapper */}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
