import type { GraphicsQuality, UserPreferences } from '@searud/shared';
import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router';
import { type FormEvent, useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { Button } from '../components/ui/Button';
import { ChoiceCard, type ChoiceCardOption } from '../components/ui/ChoiceCard';
import { Divider } from '../components/ui/Divider';
import { Notification } from '../components/ui/Notification';
import { Panel } from '../components/ui/Panel';
import { RangeSlider } from '../components/ui/RangeSlider';
import { Toggle } from '../components/ui/Toggle';
import {
  fetchMe,
  fetchNotifications,
  fetchPreferences,
  logout,
  savePreferences,
  type User,
} from '../lib/api';
import { applyGraphicsQuality, writeCachedPreferences } from '../lib/preferences';
import './opcoes.css';

interface OptionsLoaderData {
  user: User;
  preferences: UserPreferences;
  pendingInvitesCount: number;
}

const GRAPHICS_OPTIONS: ReadonlyArray<ChoiceCardOption<GraphicsQuality>> = [
  {
    value: 'low',
    title: 'Baixa',
    description: 'Sem névoa, sem brasas e sem parallax. Ideal para máquinas mais fracas.',
  },
  {
    value: 'medium',
    title: 'Média',
    description: 'Câmera lenta, uma faixa de névoa e menos brasas.',
  },
  {
    value: 'high',
    title: 'Alta',
    description: 'Efeito completo: névoa dupla, brasas e movimento suave.',
  },
];

export const Route = createFileRoute('/opcoes')({
  loader: async (): Promise<OptionsLoaderData> => {
    const user = await fetchMe();
    if (user === null) {
      throw redirect({ to: '/' });
    }
    const [preferences, notifications] = await Promise.all([
      fetchPreferences(),
      fetchNotifications().catch(() => ({ invites: [] })),
    ]);
    writeCachedPreferences(preferences);
    applyGraphicsQuality(preferences.graphicsQuality);
    return {
      user,
      preferences,
      pendingInvitesCount: notifications.invites.length,
    };
  },
  component: OptionsPage,
});

type SaveFeedback =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; message: string }
  | { status: 'error'; message: string };

function OptionsPage() {
  const { user, preferences, pendingInvitesCount } = Route.useLoaderData();
  const router = useRouter();
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [saveFeedback, setSaveFeedback] = useState<SaveFeedback>({ status: 'idle' });
  const [logoutState, setLogoutState] = useState<'idle' | 'pending' | 'failed'>('idle');

  useEffect(() => {
    setDraft(preferences);
  }, [preferences]);

  const isSaving = saveFeedback.status === 'saving';

  function updateAudio<K extends 'muted' | 'masterVolume' | 'musicVolume' | 'sfxVolume'>(
    key: K,
    value: UserPreferences[K],
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
    if (saveFeedback.status !== 'idle') {
      setSaveFeedback({ status: 'idle' });
    }
  }

  function handleGraphicsQualityChange(quality: GraphicsQuality) {
    const next: UserPreferences = { ...draft, graphicsQuality: quality };
    setDraft(next);
    // Live preview + local cache update immediately (S1 spec, 6.3 / DP-10).
    applyGraphicsQuality(quality);
    writeCachedPreferences(next);
    if (saveFeedback.status !== 'idle') {
      setSaveFeedback({ status: 'idle' });
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveFeedback({ status: 'saving' });
    try {
      const saved = await savePreferences(draft);
      setDraft(saved);
      writeCachedPreferences(saved);
      applyGraphicsQuality(saved.graphicsQuality);
      setSaveFeedback({ status: 'saved', message: 'Opções salvas.' });
    } catch {
      setSaveFeedback({
        status: 'error',
        message: 'Não foi possível salvar as opções. Tente de novo.',
      });
    }
  }

  async function handleAccountLogout() {
    setLogoutState('pending');
    try {
      await logout();
      router.clearCache();
      await router.navigate({ to: '/' });
    } catch {
      setLogoutState('failed');
    }
  }

  return (
    <AppShell title="Opções" wide pendingInvitesCount={pendingInvitesCount}>
      <div className="options-page">
        <form className="options-page__form" onSubmit={(event) => void handleSubmit(event)}>
          <Panel
            as="section"
            aria-labelledby="options-audio-title"
            className="options-page__section"
          >
            <h3 id="options-audio-title" className="options-page__heading">
              Áudio
            </h3>
            <div className="options-page__stack">
              <Toggle
                label="Silenciar tudo"
                description="Corta todos os sons do jogo sem perder os volumes escolhidos."
                checked={draft.muted}
                disabled={isSaving}
                onCheckedChange={(checked) => updateAudio('muted', checked)}
              />
              <RangeSlider
                label="Volume geral"
                value={draft.masterVolume}
                disabled={isSaving}
                onValueChange={(value) => updateAudio('masterVolume', value)}
              />
              <RangeSlider
                label="Música"
                value={draft.musicVolume}
                disabled={isSaving}
                onValueChange={(value) => updateAudio('musicVolume', value)}
              />
              <RangeSlider
                label="Efeitos sonoros"
                value={draft.sfxVolume}
                disabled={isSaving}
                onValueChange={(value) => updateAudio('sfxVolume', value)}
              />
              <p className="options-page__note muted">
                Salvo na sua conta; será aplicado quando a trilha e os efeitos sonoros entrarem nas
                sessões.
              </p>
            </div>
          </Panel>

          <Panel
            as="section"
            aria-labelledby="options-graphics-title"
            className="options-page__section"
          >
            <h3 id="options-graphics-title" className="options-page__heading">
              Qualidade gráfica
            </h3>
            <ChoiceCard<GraphicsQuality>
              label="Efeitos visuais da cena"
              columns={3}
              value={draft.graphicsQuality}
              options={GRAPHICS_OPTIONS}
              disabled={isSaving}
              hint="A mudança já vale na hora; a preferência de movimento reduzido do sistema sempre prevalece."
              onValueChange={handleGraphicsQualityChange}
            />
          </Panel>

          <div className="options-page__actions">
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando…' : 'Salvar opções'}
            </Button>
            {saveFeedback.status === 'saved' ? (
              <Notification tone="normal" icon="gear">
                {saveFeedback.message}
              </Notification>
            ) : null}
            {saveFeedback.status === 'error' ? (
              <Notification tone="error">{saveFeedback.message}</Notification>
            ) : null}
          </div>
        </form>

        <Divider />

        <Panel
          as="section"
          aria-labelledby="options-account-title"
          className="options-page__section"
        >
          <h3 id="options-account-title" className="options-page__heading">
            Conta
          </h3>
          <dl className="options-page__account-list">
            <div className="options-page__account-row">
              <dt>Nome</dt>
              <dd>{user.name ?? 'Não informado'}</dd>
            </div>
            <div className="options-page__account-row">
              <dt>E-mail</dt>
              <dd>{user.email}</dd>
            </div>
          </dl>
          {logoutState === 'failed' ? (
            <Notification tone="error">Não foi possível sair. Tente de novo.</Notification>
          ) : null}
          <div className="options-page__account-actions">
            <Link to="/privacidade" className="options-page__privacy-link">
              Política de privacidade
            </Link>
            <Button disabled={logoutState === 'pending'} onClick={() => void handleAccountLogout()}>
              Sair
            </Button>
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}
