import { Button } from '@once-ui-system/core/components/Button';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Column } from '@once-ui-system/core/components/Column';
import { Row } from '@once-ui-system/core/components/Row';
import { ToggleButton } from '@once-ui-system/core/components/ToggleButton';
import { Monitor, RefreshCw, Smartphone } from 'lucide-react';
import type { ApiHomepageContentItem } from './api';
import './admin-page-preview.css';

export type AdminPagePreviewProps = {
  path?: string;
  records: ApiHomepageContentItem[];
  news?: unknown[];
  slides?: unknown[];
  title?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
};

function publicPreviewPath(path: string) {
  if (!path.startsWith('/') || path.startsWith('//') || path.split('?')[0].startsWith('/admin')) return '/';
  return path;
}

export default function AdminPagePreview({
  path = '/', records, news, slides, title = 'Náhled celé stránky', collapsible = true, defaultOpen = false
}: AdminPagePreviewProps) {
  const previewId = useId();
  const [expanded, setExpanded] = useState(defaultOpen);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [ready, setReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [availableWidth, setAvailableWidth] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const payload = useMemo(() => ({ path: publicPreviewPath(path), homepageContent: records, news, slides }), [path, records, news, slides]);
  const latestPayload = useRef(payload);
  latestPayload.current = payload;
  const width = device === 'desktop' ? 1280 : 390;
  const height = device === 'desktop' ? 900 : 844;
  const scale = availableWidth > 0 ? Math.min(1, availableWidth / width) : 1;
  const open = !collapsible || expanded;

  useEffect(() => {
    if (!open) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const updateWidth = () => setAvailableWidth(viewport.clientWidth);
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(viewport);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [open]);

  useEffect(() => {
    setReady(false);
    setTimedOut(false);
  }, [open, generation]);

  useEffect(() => {
    if (!open || ready) return;
    const timeout = window.setTimeout(() => setTimedOut(true), 15000);
    return () => window.clearTimeout(timeout);
  }, [open, ready, generation]);

  useEffect(() => {
    const receiveReady = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      if (!event.data || event.data.type !== 'restart:admin-preview-ready') return;
      setReady(true);
      setTimedOut(false);
      iframeRef.current?.contentWindow?.postMessage({ type: 'restart:admin-preview', payload: latestPayload.current }, window.location.origin);
    };
    window.addEventListener('message', receiveReady);
    return () => window.removeEventListener('message', receiveReady);
  }, []);

  useEffect(() => {
    if (!open || !ready) return;
    iframeRef.current?.contentWindow?.postMessage({ type: 'restart:admin-preview', payload }, window.location.origin);
  }, [payload, ready, open]);

  const reloadPreview = () => {
    setReady(false);
    setTimedOut(false);
    setGeneration((current) => current + 1);
  };

  const handleFrameLoad = () => {
    const frame = iframeRef.current;
    if (!frame?.contentWindow) return;
    try {
      const current = new URL(frame.contentWindow.location.href);
      if (current.origin !== window.location.origin || current.pathname !== '/' || current.searchParams.get('adminPreview') !== '1') {
        setReady(false);
        frame.src = '/?adminPreview=1';
        return;
      }
    } catch {
      setReady(false);
      frame.src = '/?adminPreview=1';
      return;
    }
    frame.contentWindow.postMessage({ type: 'restart:admin-preview', payload: latestPayload.current }, window.location.origin);
  };

  return (
    <Column as="section" className="admin-card admin-page-preview" gap="16" aria-label={title} data-open={open} fillWidth>
      <Row horizontal="between" vertical="center" gap="16" wrap>
        <Column gap="4" flex={1}>
          <h3>{title}</h3>
          <p className="form-help">Skutečná šablona webu s rozpracovanými úpravami.</p>
        </Column>
        <Row gap="8" wrap>
          {collapsible && <Button className="button secondary admin-preview-toggle" type="button" aria-expanded={open} aria-controls={previewId} onClick={() => setExpanded((current) => !current)}>{open ? 'Zavřít náhled' : 'Otevřít náhled'}</Button>}
          {open && (
            <Row gap="8" wrap role="group" aria-label="Velikost náhledu">
              <ToggleButton type="button" className="admin-preview-device" selected={device === 'desktop'} onClick={() => setDevice('desktop')}><Row gap="8" vertical="center"><Monitor size={16} /> Desktop</Row></ToggleButton>
              <ToggleButton type="button" className="admin-preview-device" selected={device === 'mobile'} onClick={() => setDevice('mobile')}><Row gap="8" vertical="center"><Smartphone size={16} /> Mobil</Row></ToggleButton>
              <Button className="icon-tool" type="button" aria-label="Znovu načíst náhled" onClick={reloadPreview}><RefreshCw size={16} /></Button>
            </Row>
          )}
        </Row>
      </Row>
      <div className="admin-preview-body" id={previewId} hidden={!open}>
      {open && <>
        {timedOut ? (
          <div className="admin-page-preview-error" role="alert">
            <p>Náhled není dostupný. Zkontrolujte přihlášení k administraci a připojení, potom panel načtěte znovu.</p>
            <Button className="button secondary" type="button" onClick={reloadPreview}>Načíst znovu</Button>
          </div>
        ) : (
          <Row gap="12" horizontal="between" vertical="center" wrap>
            <p className="form-help" role="status">{ready ? `Náhled připravený · ${width} × ${height} px` : 'Načítám zabezpečený náhled…'}</p>
            <span className="admin-preview-path">{payload.path}</span>
          </Row>
        )}
      <div className="admin-page-preview-viewport" ref={viewportRef}>
        <div className="admin-page-preview-frame" style={{ width: width * scale, height: height * scale }}>
          <iframe
            key={generation}
            ref={iframeRef}
            title={`${title} — ${device === 'desktop' ? 'desktop' : 'mobil'}`}
            src="/?adminPreview=1"
            sandbox="allow-scripts allow-same-origin"
            referrerPolicy="same-origin"
            style={{ width, height, transform: `scale(${scale})` }}
            onLoad={handleFrameLoad}
          />
        </div>
      </div>
      </>}
      </div>
    </Column>
  );
}
