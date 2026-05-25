import { useEffect, useState } from 'react';

export const PDF_SCALE = 1.4;

async function renderBuffers(
  buffers: ArrayBuffer[],
  cancelled: () => boolean
): Promise<{ images: string[]; dims: { width: number; height: number }[] } | null> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

  const images: string[] = [];
  const dims: { width: number; height: number }[] = [];

  for (const buffer of buffers) {
    if (cancelled()) return null;
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

    for (let i = 1; i <= pdf.numPages; i++) {
      if (cancelled()) return null;
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: PDF_SCALE });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d')!;
      await page.render({ canvasContext: ctx, viewport }).promise;
      images.push(canvas.toDataURL('image/png'));
      dims.push({ width: viewport.width, height: viewport.height });
    }
  }

  return { images, dims };
}

export function usePdfPagesFromFiles(files: File[]) {
  const [pageImages, setPageImages] = useState<string[]>([]);
  const [pageDims, setPageDims] = useState<{ width: number; height: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (files.length === 0) {
      setPageImages([]);
      setPageDims([]);
      setLoading(false);
      setError(null);
      return;
    }

    let isCancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const buffers = await Promise.all(files.map((f) => f.arrayBuffer()));
        const result = await renderBuffers(buffers, () => isCancelled);
        if (result && !isCancelled) {
          setPageImages(result.images);
          setPageDims(result.dims);
          setLoading(false);
        }
      } catch (err: any) {
        console.error('PDF load error:', err);
        if (!isCancelled) {
          setError(err.message || 'Failed to load PDF');
          setLoading(false);
        }
      }
    })();

    return () => { isCancelled = true; };
  }, [files]);

  return { pageImages, pageDims, loading, error };
}

export function usePdfPagesFromUrl(leaseId: string) {
  const [pageImages, setPageImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/leases/${leaseId}/pdf`);
        if (!res.ok) throw new Error(`Failed to load document (${res.status})`);
        const buffer = await res.arrayBuffer();
        const result = await renderBuffers([buffer], () => isCancelled);
        if (result && !isCancelled) {
          setPageImages(result.images);
          setLoading(false);
        }
      } catch (err: any) {
        console.error('PDF signing viewer error:', err);
        if (!isCancelled) {
          setError(err.message || 'Failed to load document');
          setLoading(false);
        }
      }
    })();

    return () => { isCancelled = true; };
  }, [leaseId]);

  return { pageImages, loading, error };
}
