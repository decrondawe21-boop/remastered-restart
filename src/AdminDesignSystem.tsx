import { lazy, Suspense, useState } from 'react';
import { Button } from '@once-ui-system/core/components/Button';
import { Column } from '@once-ui-system/core/components/Column';
import { Row } from '@once-ui-system/core/components/Row';
import { SmartLink } from '@once-ui-system/core/components/SmartLink';
import { LayoutProvider } from '@once-ui-system/core/contexts';
import { ArrowUpRight, BookOpen, ChevronDown, Palette } from 'lucide-react';
import { designSystem } from './designSystem';
import './admin-design-system.css';

const AdminComponentLibrary = lazy(() => import('./AdminComponentLibrary'));

export default function AdminDesignSystem() {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPath, setPreviewPath] = useState('');
  const previewUrl = `${designSystem.url}${previewPath}`;

  return (
    <LayoutProvider>
    <Column className="admin-design-system" gap="24" fillWidth>
      <Row className="design-library-hero" gap="24" vertical="center" horizontal="between" s={{ direction: 'column', horizontal: 'start' }}>
        <Column gap="12" flex={1}>
          <span className="design-library-eyebrow">REST||ART Design Library</span>
          <h2>Jeden vizuální jazyk.</h2>
          <p>Společné barvy, písmo a prvky pro veřejný web i administraci. Knihovna nabízí náhledy i kód pro další úpravy.</p>
          <Button className="button design-library-gold" href={designSystem.url} target="_blank" rel="noopener noreferrer">
            <Row gap="8" vertical="center">Otevřít knihovnu <ArrowUpRight size={17} aria-hidden="true" /></Row>
          </Button>
        </Column>
        <Palette className="design-library-hero-icon" size={76} strokeWidth={1.1} aria-hidden="true" />
      </Row>

      <nav className="design-library-links" aria-label="Části design knihovny">
        {designSystem.sections.map((section) => (
          <SmartLink key={section.path} className="design-library-link" unstyled fillWidth href={`${designSystem.url}${section.path}`} target="_blank" rel="noopener noreferrer">
            <span><strong>{section.title}</strong><ArrowUpRight size={18} aria-hidden="true" /></span>
            <p>{section.description}</p>
          </SmartLink>
        ))}
      </nav>

      <Column as="section" className="admin-card design-library-foundations" gap="20" aria-labelledby="design-foundations-title">
        <Row horizontal="between" vertical="center" gap="16" wrap>
          <Column gap="4">
            <h3 id="design-foundations-title">Základy značky v praxi</h3>
            <p className="form-help">Paleta používaná napříč webem i touto administrací.</p>
          </Column>
          <span className="design-library-type">Poppins <span>Aa</span></span>
        </Row>
        <ul className="design-library-palette">
          {designSystem.colors.map((color) => (
            <li key={color.token}>
              <span className={`design-library-swatch design-swatch-${color.token}`} aria-hidden="true" />
              <strong>{color.label}</strong>
            </li>
          ))}
        </ul>
      </Column>

      <Suspense fallback={<p role="status">Načítám komponenty…</p>}>
        <AdminComponentLibrary />
      </Suspense>

      <Column as="section" className="admin-card design-library-preview" gap="16" aria-labelledby="design-preview-title">
        <Row horizontal="between" vertical="center" gap="16" wrap>
          <Column gap="4" flex={1}>
            <h3 id="design-preview-title">Knihovna přímo v administraci</h3>
            <p className="form-help">Prohlédněte si živé vzory při práci s obsahem.</p>
          </Column>
          <Button className="button secondary" variant="secondary" type="button" aria-expanded={previewOpen} aria-controls={previewOpen ? 'design-library-live' : undefined} onClick={() => setPreviewOpen((open) => !open)}>
            <Row gap="8" vertical="center"><BookOpen size={17} aria-hidden="true" /> {previewOpen ? 'Skrýt náhled' : 'Zobrazit živý náhled'} <ChevronDown size={16} aria-hidden="true" /></Row>
          </Button>
        </Row>
        {previewOpen && (
          <Column id="design-library-live" gap="12" fillWidth>
            <Row gap="12" vertical="center" horizontal="between" wrap>
              <label className="design-library-select">Část knihovny
                <select value={previewPath} onChange={(event) => setPreviewPath(event.target.value)}>
                  <option value="">Úvod</option>
                  {designSystem.sections.map((section) => <option key={section.path} value={section.path}>{section.title}</option>)}
                </select>
              </label>
              <Button className="button secondary" variant="secondary" href={previewUrl} target="_blank" rel="noopener noreferrer"><Row gap="8" vertical="center">Otevřít samostatně <ArrowUpRight size={16} aria-hidden="true" /></Row></Button>
            </Row>
            <iframe key={previewPath} src={previewUrl} title="Živá knihovna REST||ART" loading="lazy" allow="clipboard-write" referrerPolicy="no-referrer" />
            <p className="form-help">Náhled se načítá z externí knihovny. Pokud se nezobrazí, otevřete ji samostatně.</p>
          </Column>
        )}
      </Column>
    </Column>
    </LayoutProvider>
  );
}
