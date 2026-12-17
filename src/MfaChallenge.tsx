import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ShieldCheck } from 'lucide-react';
import { enableMfa, setupMfa, verifyMfa, type ApiUser } from './api';
import './mfa.css';

export function mfaError(error: unknown) {
  return error instanceof Error ? error.message : 'Ověření se nepodařilo. Zkuste to prosím znovu.';
}

export function MfaCodeInput({ value, onChange, disabled, recovery = false }: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  recovery?: boolean;
}) {
  const id = useId();
  return <div className="mfa-code-field">
    <label htmlFor={id}>{recovery ? 'Kód z aplikace nebo záložní kód' : 'Šestimístný kód z aplikace'}</label>
    <input id={id} type="text" value={value} onChange={(event) => onChange(event.target.value)}
      autoComplete="one-time-code" inputMode={recovery ? 'text' : 'numeric'}
      pattern={recovery ? undefined : '[0-9 ]{6,12}'} maxLength={recovery ? 64 : 12}
      spellCheck={false} autoCapitalize="none" required disabled={disabled}
      aria-describedby={`${id}-help`} />
    <p id={`${id}-help`} className="mfa-help">{recovery
      ? 'Zadejte aktuální kód z ověřovací aplikace. Při ztrátě telefonu lze použít jeden z uložených záložních kódů.'
      : 'Kód se pravidelně mění. Zapnutí potvrdíte prvním platným kódem.'}</p>
  </div>;
}

export function MfaBackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const download = () => {
    const blob = new Blob([
      'REST||ART Integrace — záložní kódy pro dvoufázové ověření\n\n',
      'Každý kód lze použít pouze jednou. Uložte tento soubor na bezpečné místo nebo jej vytiskněte.\n',
      'Kódy nikomu neposílejte. Nová sada nahradí všechny předchozí záložní kódy.\n\n',
      codes.join('\n'), '\n'
    ], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'restart-zalozni-kody-2fa.txt';
    link.click();
    URL.revokeObjectURL(url);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopyStatus('Kódy jsou zkopírované. Uložte je na bezpečné místo.');
    } catch { setCopyStatus('Kopírování není dostupné. Kódy můžete stáhnout nebo ručně opsat.'); }
  };
  return <div className="mfa-backups">
    <h2 ref={heading} tabIndex={-1}>Uložte si záložní kódy</h2>
    <p>2FA je aktivní. Tyto kódy se zobrazí pouze nyní. Každý z nich vám jednou umožní přihlášení při ztrátě telefonu.</p>
    <ul className="mfa-recovery-list" aria-label="Jednorázové záložní kódy">
      {codes.map((code) => <li key={code}><code>{code}</code></li>)}
    </ul>
    <div className="mfa-actions">
      <button type="button" className="button secondary" onClick={download}><Download size={17} aria-hidden="true" /> Stáhnout kódy</button>
      <button type="button" className="button secondary" onClick={() => void copy()}><Copy size={17} aria-hidden="true" /> Kopírovat</button>
    </div>
    {copyStatus && <p className="mfa-help" role="status">{copyStatus}</p>}
    <label className="mfa-checkbox" htmlFor={id}>
      <input id={id} type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} />
      <span>Záložní kódy mám uložené na bezpečném místě.</span>
    </label>
    <button type="button" className="button primary" disabled={!saved} onClick={onDone}><Check size={17} aria-hidden="true" /> Dokončit</button>
  </div>;
}

export function MfaEnrollment({ required, onEnabled, onCancel, onReauthenticate }: {
  required: boolean;
  onEnabled: (result: { user: ApiUser; recoveryCodes: string[] }) => void;
  onCancel: () => void;
  onReauthenticate?: () => void;
}) {
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [qr, setQr] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reauth, setReauth] = useState(false);
  const id = useId();
  useEffect(() => {
    if (!setup) return;
    let active = true;
    QRCode.toDataURL(setup.otpauthUri, { width: 240, margin: 2, errorCorrectionLevel: 'M' })
      .then((url) => { if (active) setQr(url); })
      .catch(() => { if (active) setQr(''); });
    return () => { active = false; };
  }, [setup]);
  const prepare = async () => {
    setBusy(true); setError(''); setReauth(false);
    try { setSetup(await setupMfa()); }
    catch (reason) {
      setError(mfaError(reason));
      if (reason && typeof reason === 'object' && 'status' in reason && [401, 403].includes(Number(reason.status))) setReauth(true);
    } finally { setBusy(false); }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { onEnabled(await enableMfa(code.replace(/\s/g, ''))); }
    catch (reason) { setError(mfaError(reason)); setCode(''); }
    finally { setBusy(false); }
  };
  return <div className="mfa-enrollment">
    <h2 id={id}>Nastavení dvoufázového ověření</h2>
    <p>{required ? 'Účty správců a redaktorů vyžadují druhý faktor. Nejdřív propojte ověřovací aplikaci.' : 'Přidejte k heslu ověřovací aplikaci a ochraňte svůj účet druhým faktorem.'}</p>
    {!setup ? <>
      <p>Použít můžete například Google Authenticator nebo Microsoft Authenticator. Aplikace vytváří kódy i bez připojení k internetu.</p>
      <button type="button" className="button primary" disabled={busy} onClick={() => void prepare()}>{busy ? 'Připravuji…' : 'Připravit ověřovací aplikaci'}</button>
    </> : <>
      <ol className="mfa-steps"><li>Otevřete ověřovací aplikaci a přidejte nový účet.</li><li>Naskenujte tento QR kód nebo ručně zadejte klíč pod ním.</li></ol>
      <div className="mfa-qr">{qr ? <img src={qr} alt="QR kód pro přidání účtu do ověřovací aplikace" width={240} height={240} /> : <p>QR kód není dostupný. Použijte ruční klíč.</p>}</div>
      <details className="mfa-manual" open={!qr}>
        <summary>Ruční zadání klíče</summary>
        <p>Typ účtu: časový kód (TOTP), 6 číslic, interval 30 sekund.</p>
        <code>{setup.secret}</code>
        <p className="mfa-help">Tento klíč nikomu neposílejte. Patří pouze do vaší ověřovací aplikace.</p>
      </details>
      <form className="mfa-form" onSubmit={(event) => void submit(event)} aria-labelledby={id}>
        <MfaCodeInput value={code} onChange={setCode} disabled={busy} />
        <button className="button primary" type="submit" disabled={busy}>{busy ? 'Ověřuji…' : 'Ověřit kód a zapnout 2FA'}</button>
      </form>
    </>}
    {error && <p className="mfa-error" role="alert">{error}</p>}
    {reauth && <p className="mfa-help">Pro nastavení je potřeba čerstvé přihlášení. Odhlaste se a přihlaste se znovu.</p>}
    <button className="button secondary" type="button" disabled={busy} onClick={reauth && onReauthenticate ? onReauthenticate : onCancel}>{reauth || required ? 'Zpět na přihlášení' : 'Zrušit nastavení'}</button>
  </div>;
}

export default function MfaChallenge({ enrollmentRequired, onComplete, onCancel }: {
  enrollmentRequired: boolean;
  onComplete: (user: ApiUser) => void;
  onCancel: () => Promise<void>;
}) {
  const [result, setResult] = useState<{ user: ApiUser; recoveryCodes: string[] } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const cancel = async () => {
    setBusy(true); setError('');
    try { await onCancel(); }
    catch (reason) { setError(mfaError(reason)); }
    finally { setBusy(false); }
  };
  const verify = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { const verified = await verifyMfa(code.trim()); onComplete(verified.user); }
    catch (reason) { setError(mfaError(reason)); setCode(''); }
    finally { setBusy(false); }
  };
  return <section className="mfa-section" aria-labelledby="mfa-login-title">
    <div className="mfa-panel">
      <div className="mfa-heading"><ShieldCheck size={26} aria-hidden="true" /><p className="section-label">Zabezpečení účtu</p></div>
      <h1 id="mfa-login-title" ref={heading} tabIndex={-1}>{result ? 'Dokončení zabezpečení' : enrollmentRequired ? 'Ochraňte svůj účet' : 'Potvrďte přihlášení'}</h1>
      {result ? <>
        <MfaBackupCodes codes={result.recoveryCodes} onDone={() => { const user = result.user; setResult(null); onComplete(user); }} />
        <p className="mfa-help">Při odchodu bez uložení se tato sada znovu nezobrazí. Po přihlášení ověřovací aplikací můžete vytvořit novou.</p>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void cancel()}>Odhlásit se</button>
      </> : enrollmentRequired ? <MfaEnrollment required onEnabled={setResult} onCancel={() => void cancel()} /> : <>
        <p>Pro dokončení přihlášení zadejte druhý faktor.</p>
        <form className="mfa-form" onSubmit={(event) => void verify(event)}>
          <MfaCodeInput value={code} onChange={setCode} disabled={busy} recovery />
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Ověřuji…' : 'Dokončit přihlášení'}</button>
        </form>
        <p className="mfa-help">Nemáte telefon ani záložní kódy? Kontaktujte správce projektu kvůli ověření totožnosti. Reset hesla druhý faktor nevypíná.</p>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void cancel()}>Zpět na přihlášení</button>
      </>}
      {error && <p className="mfa-error" role="alert">{error}</p>}
    </div>
  </section>;
}
