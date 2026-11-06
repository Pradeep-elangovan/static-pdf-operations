import { createContext, useCallback, useContext, useState, type FormEvent, type ReactNode } from 'react';
import type { PasswordAsker } from './lib/pdfFiles';

const Ctx = createContext<PasswordAsker>(async () => null);
export const useAskPassword = () => useContext(Ctx);

type Request = { name: string; retry: boolean; resolve: (value: string | null) => void };

/** Provides a function that opens a password dialog and resolves with what the person typed. */
export function PasswordProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<Request | null>(null);
  const [value, setValue] = useState('');

  const ask = useCallback<PasswordAsker>(
    (name, retry) =>
      new Promise((resolve) => {
        setValue('');
        setReq({ name, retry, resolve });
      }),
    [],
  );

  const finish = (result: string | null) => {
    req?.resolve(result);
    setReq(null);
    setValue('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    finish(value);
  };

  return (
    <Ctx.Provider value={ask}>
      {children}
      {req && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="pw-title">
          <form className="dialog" onSubmit={submit}>
            <h2 id="pw-title">Password needed</h2>
            <p>
              <strong className="filename">{req.name}</strong> is password protected.
              {req.retry && <span className="error-text"> That password did not work. Try again.</span>}
            </p>
            <label htmlFor="pw-input">Password</label>
            <input
              id="pw-input"
              type="password"
              autoFocus
              autoComplete="off"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            <p className="hint">The password is used in this tab only and is not stored.</p>
            <div className="row end">
              <button type="button" className="ghost" onClick={() => finish(null)}>
                Skip this file
              </button>
              <button type="submit">Unlock</button>
            </div>
          </form>
        </div>
      )}
    </Ctx.Provider>
  );
}
