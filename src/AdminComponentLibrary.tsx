import { useId, useRef, useState } from 'react';
import { Button } from '@once-ui-system/core/components/Button';
import { Column } from '@once-ui-system/core/components/Column';
import { Row } from '@once-ui-system/core/components/Row';
import { Copy } from 'lucide-react';
import { Features1, ParticleMorph } from '@/components/ri';
import featuresSource from './components/ri/Features1.tsx?raw';
import featuresStyles from './components/ri/features1.css?raw';
import particleSource from './components/ri/ParticleMorph.tsx?raw';
import particleStyles from './components/ri/particle-morph.css?raw';

const examples = {
  features: {
    name: 'Features1',
    source: featuresSource,
    styles: featuresStyles,
    usage: `import { Users } from "lucide-react";
import { Features1 } from "@/components/ri";

export function Prehled() {
  return (
    <Features1
      title="Co nás spojuje"
      highlight="Prostor pro nový začátek."
      items={[{
        title: "Spolupráce",
        description: "Společná cesta k cíli.",
        icon: Users,
      }]}
    />
  );
}

// Pro šest výchozích karet stačí: <Features1 />`
  },
  particles: {
    name: 'ParticleMorph',
    source: particleSource,
    styles: particleStyles,
    usage: `import { ParticleMorph } from "@/components/ri";

export function CasticovyText() {
  return (
    <ParticleMorph
      initialSettings={{
        word: "REST||ART Integrace",
        mode: "word",
        shape: "circle",
        playing: false,
        appearance: "light",
      }}
    />
  );
}`
  }
} as const;

type Example = keyof typeof examples;
type CodeKind = 'usage' | 'source' | 'styles';

export default function AdminComponentLibrary() {
  const id = useId();
  const [example, setExample] = useState<Example>('features');
  const [view, setView] = useState<'preview' | 'code'>('preview');
  const [codeKind, setCodeKind] = useState<CodeKind>('usage');
  const [copyStatus, setCopyStatus] = useState('');
  const copyRequest = useRef(0);
  const current = examples[example];
  const code = current[codeKind];

  const clearCopyStatus = () => {
    copyRequest.current += 1;
    setCopyStatus('');
  };

  const copyCode = async () => {
    const request = ++copyRequest.current;
    try {
      await navigator.clipboard.writeText(code);
      if (copyRequest.current === request) setCopyStatus('Kód zkopírován.');
    } catch {
      if (copyRequest.current === request) setCopyStatus('Kopírování není dostupné. Kód můžete označit a zkopírovat ručně.');
    }
  };

  return (
    <Column as="section" className="design-component-library" gap="16" aria-labelledby="local-components-title" fillWidth>
      <Row horizontal="between" vertical="center" gap="16" wrap>
        <Column gap="4" flex={1}>
          <h3 id="local-components-title">Hotové komponenty</h3>
          <p className="form-help">Vyzkoušejte si vzory a prohlédněte jejich použití, úplný kód i styly.</p>
        </Column>
        <div className="design-library-select"><label htmlFor={`${id}-example`}>Komponenta</label>
          <select id={`${id}-example`} value={example} onChange={(event) => { setExample(event.target.value as Example); clearCopyStatus(); }}>
            <option value="features">Features1 — přehled vlastností</option>
            <option value="particles">ParticleMorph — částicový text</option>
          </select>
        </div>
      </Row>
      <Row gap="8" wrap role="group" aria-label="Zobrazení komponenty">
        <Button className={`button ${view === 'preview' ? 'primary' : 'secondary'}`} variant={view === 'preview' ? 'primary' : 'secondary'} aria-pressed={view === 'preview'} onClick={() => { setView('preview'); clearCopyStatus(); }}>Náhled komponenty</Button>
        <Button className={`button ${view === 'code' ? 'primary' : 'secondary'}`} variant={view === 'code' ? 'primary' : 'secondary'} aria-pressed={view === 'code'} onClick={() => { setView('code'); clearCopyStatus(); }}>Kód komponenty</Button>
      </Row>
      {view === 'preview' ? (
        <Column gap="8" fillWidth>
          <div className="design-component-preview">
            {example === 'features' ? <Features1 /> : <ParticleMorph />}
          </div>
          {example === 'features' && <p className="form-help">Texty v náhledu jsou ukázkovým obsahem knihovny.</p>}
        </Column>
      ) : (
        <Column className="design-component-code" gap="12" fillWidth>
          <Row gap="12" horizontal="between" vertical="center" wrap>
            <div className="design-library-select"><label htmlFor={`${id}-code-kind`}>Typ kódu</label>
              <select id={`${id}-code-kind`} value={codeKind} onChange={(event) => { setCodeKind(event.target.value as CodeKind); clearCopyStatus(); }}>
                <option value="usage">Použití</option>
                <option value="source">Úplná komponenta</option>
                <option value="styles">Styly</option>
              </select>
            </div>
            <Button className="button secondary" variant="secondary" onClick={copyCode}><Row gap="8" vertical="center"><Copy size={16} aria-hidden="true" />Kopírovat kód</Row></Button>
          </Row>
          <pre tabIndex={0} aria-label={`${current.name} — ${codeKind === 'usage' ? 'použití' : codeKind === 'source' ? 'úplná komponenta' : 'styly'}`}><code>{code}</code></pre>
          <span className="form-help" role="status">{copyStatus}</span>
        </Column>
      )}
    </Column>
  );
}
