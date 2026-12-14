import { useState } from 'react';
import { usePrefersReducedMotion } from '../../lib/reduced-motion';
import { cssVars } from '../parts';
import { namesStartingWith, tokenValue } from '../tokens-data';

const SPACING = namesStartingWith('--space-');
const SHADOWS = [
  { name: '--shadow-raised', use: 'janelas e tooltip sobre a cena' },
  { name: '--shadow-inset', use: 'painel e campo' },
  {
    name: '--glow-active',
    use: 'runa e estado ativo: de brasa a laranja, raio pequeno, nunca neon',
  },
] as const;
const DURATIONS = namesStartingWith('--duration-').filter((name) => name !== '--duration-scene');
const CURVES = [
  { name: '--ease-out', use: 'entradas' },
  { name: '--ease-in-out', use: 'loops' },
  { name: '--ease-forge', use: 'leve tranco ao pressionar' },
] as const;

function MotionTrack({
  label,
  token,
  value,
  duration,
  ease,
  on,
}: {
  label: string;
  token: string;
  value: string;
  duration: string;
  ease: string;
  on: boolean;
}) {
  return (
    <li className="ds-motion-row">
      <span className="ds-motion-label">
        <code>{token}</code> <span className="ds-muted">{label}</span>
        <span className="ds-muted numeric"> · {value}</span>
      </span>
      <span className="ds-motion-track" aria-hidden="true">
        <span
          className="ds-motion-ball"
          data-on={on}
          style={cssVars({ '--ds-duration': duration, '--ds-ease': ease })}
        />
      </span>
    </li>
  );
}

export function Foundations() {
  const [playing, setPlaying] = useState(false);
  const reduced = usePrefersReducedMotion();

  return (
    <>
      <h3>Espaçamento</h3>
      <p>Passo de 4 px. Cada barra tem exatamente o tamanho do token.</p>
      <ul className="ds-list">
        {SPACING.map((name) => (
          <li key={name} className="ds-space-row">
            <code className="ds-space-name">{name}</code>
            <span className="ds-space-bar" style={{ inlineSize: `var(${name})` }} />
            <span className="ds-muted numeric">{tokenValue(name)}</span>
          </li>
        ))}
      </ul>

      <h3>Sombras e brilhos</h3>
      <p>
        A arte não tem sombra externa (bíblia 9.4): a sombra é do código e discreta. O brilho só
        existe em runa e estado ativo.
      </p>
      <ul className="ds-list ds-shadow-grid">
        {SHADOWS.map((shadow) => (
          <li key={shadow.name} className="ds-shadow-item">
            <span className="ds-shadow-box" style={{ boxShadow: `var(${shadow.name})` }} />
            <code>{shadow.name}</code>
            <span className="ds-muted">{shadow.use}</span>
          </li>
        ))}
      </ul>

      <h3>Movimento</h3>
      <p>Só se animam transform e opacity. Durações e curvas, com o botão para ver cada uma.</p>
      {reduced ? (
        <p className="ds-notice" role="note">
          O seu sistema pede movimento reduzido: as durações valem 0 ms e as animações ficam
          desligadas, aqui e no resto do app.
        </p>
      ) : null}
      <p>
        <button className="ds-button" type="button" onClick={() => setPlaying((value) => !value)}>
          Animar
        </button>
      </p>
      <ul className="ds-list">
        {DURATIONS.map((name) => (
          <MotionTrack
            key={name}
            label="duração, com --ease-out"
            token={name}
            value={tokenValue(name)}
            duration={`var(${name})`}
            ease="var(--ease-out)"
            on={playing}
          />
        ))}
        {CURVES.map((curve) => (
          <MotionTrack
            key={curve.name}
            label={`curva (${curve.use}), com --duration-slow`}
            token={curve.name}
            value={tokenValue(curve.name)}
            duration="var(--duration-slow)"
            ease={`var(${curve.name})`}
            on={playing}
          />
        ))}
      </ul>
      <p className="ds-muted">
        Câmera da tela inicial: <code>--duration-scene</code> vale{' '}
        <span className="numeric">{tokenValue('--duration-scene')}</span>, em loop lento.
      </p>
    </>
  );
}
