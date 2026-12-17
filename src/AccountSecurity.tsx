import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { disableMfa, getMfaStatus, regenerateMfaRecoveryCodes, type ApiMfaStatus } from './api';
import { MfaBackupCodes, MfaCodeInput, MfaEnrollment, mfaError } from './MfaChallenge';

export default function AccountSecurity({ onReauthenticate }: { onReauthenticate: () => void }) {
  const [status, setStatus] = useState<ApiMfaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [action, setAction] = useState<'enroll' | 'rotate' | 'disable' | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setStatus(await getMfaStatus()); }
    catch (reason) { setStatus(null); setError(mfaError(reason)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const select = (next: typeof action) => { setAction(next); setCode(''); setMessage(''); setError(''); };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (action === 'rotate') {
        const response = await regenerateMfaRecoveryCodes(code.trim());
        setCodes(response.recoveryCodes);
      } else if (action === 'disable') {
        await disableMfa(code.trim());
        setMessage('Dvoufázové ověření je vypnuté.');
        await load();
      }
      setAction(null); setCode('');
    } catch (reason) { setError(mfaError(reason)); setCode(''); }
    finally { setBusy(false); }
  };
  return <section className="mfa-account-security" aria-label="Dvoufázové ověření účtu" aria-busy={loading || busy}>
    <div className="mfa-heading"><ShieldCheck size={22} aria-hidden="true" /><h2>Dvoufázové ověření</h2></div>
    {loading ? <p role="status">Načítám zabezpečení účtu…</p> : <>
      {status && !codes && action !== 'enroll' && <>
        <p><strong>{status.enabled ? '2FA je aktivní' : '2FA není zapnuté'}</strong></p>
        <p>{status.required ? 'Pro účet správce nebo redaktora je dvoufázové ověření povinné.' : 'Účet můžete ochránit ověřovací aplikací a jednorázovými záložními kódy.'}</p>
        {status.enabled && <p>Zbývající záložní kódy: <strong>{status.recoveryCodesRemaining}</strong></p>}
        {!action && <div className="mfa-actions">
          {status.enabled ? <>
            <button className="button secondary" type="button" onClick={() => select('rotate')}>Vytvořit nové záložní kódy</button>
            {!status.required && <button className="button secondary" type="button" onClick={() => select('disable')}>Vypnout 2FA</button>}
          </> : <button className="button primary" type="button" onClick={() => select('enroll')}>Zapnout 2FA</button>}
        </div>}
      </>}
      {action === 'enroll' && <MfaEnrollment required={Boolean(status?.required)}
        onEnabled={(result) => { setCodes(result.recoveryCodes); setAction(null); }}
        onReauthenticate={onReauthenticate}
        onCancel={() => select(null)} />}
      {codes && <MfaBackupCodes codes={codes} onDone={() => { setCodes(null); void load(); setMessage('Záložní kódy jsou připravené. Každý lze použít pouze jednou.'); }} />}
      {(action === 'rotate' || action === 'disable') && <form className="mfa-form" onSubmit={(event) => void submit(event)}>
        <h3>{action === 'rotate' ? 'Nové záložní kódy' : 'Vypnutí dvoufázového ověření'}</h3>
        <p>{action === 'rotate' ? 'Vytvoření nové sady okamžitě zneplatní všechny předchozí záložní kódy.' : 'Po vypnutí bude pro přihlášení stačit první faktor.'}</p>
        <MfaCodeInput value={code} onChange={setCode} disabled={busy} recovery />
        <div className="mfa-actions">
          <button className="button primary" type="submit" disabled={busy}>{busy ? 'Ověřuji…' : action === 'rotate' ? 'Ověřit a vytvořit kódy' : 'Ověřit a vypnout 2FA'}</button>
          <button className="button secondary" type="button" disabled={busy} onClick={() => select(null)}>Zrušit</button>
        </div>
      </form>}
    </>}
    {error && <div className="mfa-error" role="alert"><p>{error}</p>
      {!status && <button className="button secondary" type="button" onClick={() => void load()}>Zkusit načíst znovu</button>}
    </div>}
    {message && <p role="status">{message}</p>}
    {!loading && !codes && <p className="mfa-help">Pokud vypršelo ověření pro změnu zabezpečení, <button className="mfa-text-button" type="button" disabled={busy} onClick={onReauthenticate}>odhlaste se a přihlaste se znovu</button>.</p>}
  </section>;
}
