import type {
  CampaignDetail,
  CampaignEmailInvite,
  FreeSettings,
  InviteLink,
  SotdlSettings,
} from '@searud/shared';
import { type FormEvent, useEffect, useState } from 'react';
import {
  ApiRequestError,
  createInviteLink,
  revokeEmailInvite,
  revokeInviteLink,
  sendEmailInvite,
  updateCampaign,
} from '../../lib/api';
import { formatSessionDateTime, formatShortDate } from '../../lib/session-entry';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ChoiceCard, type ChoiceCardOption } from '../ui/ChoiceCard';
import { Divider } from '../ui/Divider';
import { Notification } from '../ui/Notification';
import { Panel } from '../ui/Panel';
import { TextArea } from '../ui/TextArea';
import { TextField } from '../ui/TextField';
import { Toggle } from '../ui/Toggle';
import { formatRulesetFull, formatRulesetShort } from './labels';

export interface GmPanelProps {
  campaign: CampaignDetail;
  onCampaignUpdated: (updated: CampaignDetail) => void;
  onPendingInvitesChange: (
    updater: (current: CampaignEmailInvite[]) => CampaignEmailInvite[],
  ) => void;
  onActiveInviteLinkChange: (link: InviteLink | null) => void;
}

type FeedbackState =
  | { status: 'idle' }
  | { status: 'ok'; message: string }
  | { status: 'error'; message: string };

type LinkExpiryChoice = '7' | 'never';

const LINK_EXPIRY_OPTIONS: ReadonlyArray<ChoiceCardOption<LinkExpiryChoice>> = [
  {
    value: '7',
    title: 'Expira em 7 dias',
    description: 'Padrão recomendado para convidar o grupo.',
  },
  { value: 'never', title: 'Sem expiração', description: 'Vale até você revogar ou gerar outro.' },
];

type StartingLevelOption = '0' | '1' | '2' | '3';

const STARTING_LEVEL_OPTIONS: ReadonlyArray<ChoiceCardOption<StartingLevelOption>> = [
  { value: '0', title: 'Nível 0', description: 'Início clássico de sobreviventes.' },
  { value: '1', title: 'Nível 1', description: 'Já com trilha de Aprendiz.' },
  { value: '2', title: 'Nível 2', description: 'Grupo com alguma experiência.' },
  { value: '3', title: 'Nível 3', description: 'Prontos para trilha de Especialista.' },
];

const EQUIPMENT_OPTIONS: ReadonlyArray<ChoiceCardOption<SotdlSettings['startingEquipment']>> = [
  { value: 'standard', title: 'Padrão', description: 'Equipamento inicial das regras.' },
  {
    value: 'gm_defined',
    title: 'Definido pelo mestre',
    description: 'Você distribui o equipamento inicial na mesa.',
  },
];

const DIAGONAL_OPTIONS: ReadonlyArray<ChoiceCardOption<SotdlSettings['diagonalRule']>> = [
  { value: 'one_square', title: '1 casa', description: 'Toda diagonal conta como 1 casa.' },
  {
    value: 'alternating_1_2',
    title: 'Alternar 1-2',
    description: 'Primeira diagonal 1 casa, segunda 2 casas.',
  },
];

/**
 * GM-only management block for a campaign (S1 spec, 6.5):
 *   1. E-mail invites + pending list + revoke
 *   2. Shareable invite link (generate, copy, rotate, revoke)
 *   3. Editable campaign name, description and ruleset settings (ruleset stays read-only)
 */
export function GmPanel({
  campaign,
  onCampaignUpdated,
  onPendingInvitesChange,
  onActiveInviteLinkChange,
}: GmPanelProps) {
  // --- 1. E-mail invites ---
  const pendingInvites = campaign.pendingInvites ?? [];
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteEmailError, setInviteEmailError] = useState<string | undefined>(undefined);
  const [inviteSending, setInviteSending] = useState(false);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);
  const [inviteFeedback, setInviteFeedback] = useState<FeedbackState>({ status: 'idle' });

  // --- 2. Shareable invite link ---
  const activeInviteLink = campaign.activeInviteLink ?? null;
  const [expiryChoice, setExpiryChoice] = useState<LinkExpiryChoice>('7');
  const [linkBusy, setLinkBusy] = useState<'none' | 'create' | 'revoke'>('none');
  const [linkFeedback, setLinkFeedback] = useState<FeedbackState>({ status: 'idle' });

  // --- 3. Campaign settings ---
  const [nameInput, setNameInput] = useState(campaign.name);
  const [descriptionInput, setDescriptionInput] = useState(campaign.description);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [sotdlDraft, setSotdlDraft] = useState<SotdlSettings | null>(
    campaign.ruleset === 'sotdl' ? campaign.rulesetSettings : null,
  );
  const [freeDraft, setFreeDraft] = useState<FreeSettings | null>(
    campaign.ruleset === 'free' ? campaign.rulesetSettings : null,
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<FeedbackState>({ status: 'idle' });

  const {
    id: campaignId,
    name: campaignName,
    description: campaignDescription,
    ruleset,
    rulesetSettings,
  } = campaign;

  // Sync settings draft only when the campaign's own editable fields change, so updating
  // unrelated fields (invites, invite link, next session) never wipes unsaved edits.
  // biome-ignore lint/correctness/useExhaustiveDependencies: sync settings draft on campaign identity or settings changes
  useEffect(() => {
    setNameInput(campaignName);
    setDescriptionInput(campaignDescription);
    setNameError(undefined);
    if (ruleset === 'sotdl') {
      setSotdlDraft(rulesetSettings);
      setFreeDraft(null);
    } else {
      setFreeDraft(rulesetSettings);
      setSotdlDraft(null);
    }
  }, [campaignId, campaignName, campaignDescription, ruleset, rulesetSettings]);

  // Reset transient feedback and invite input when navigating to a different campaign.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset panel state on campaign switch
  useEffect(() => {
    setInviteEmail('');
    setInviteEmailError(undefined);
    setInviteFeedback({ status: 'idle' });
    setLinkFeedback({ status: 'idle' });
    setSettingsFeedback({ status: 'idle' });
  }, [campaignId]);

  async function handleSendEmailInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = inviteEmail.trim();
    if (trimmed.length === 0 || !trimmed.includes('@')) {
      setInviteEmailError('Informe um e-mail válido.');
      return;
    }

    setInviteEmailError(undefined);
    setInviteSending(true);
    setInviteFeedback({ status: 'idle' });
    try {
      const created = await sendEmailInvite(campaign.id, trimmed);
      onPendingInvitesChange((current) => [created, ...current]);
      setInviteEmail('');
      setInviteFeedback({ status: 'ok', message: 'Convite enviado.' });
    } catch (error) {
      if (error instanceof ApiRequestError) {
        if (error.code === 'already_member') {
          setInviteFeedback({
            status: 'error',
            message: 'Esta pessoa já participa da campanha.',
          });
        } else if (error.code === 'already_invited') {
          setInviteFeedback({
            status: 'error',
            message: 'Já existe um convite pendente para este e-mail.',
          });
        } else if (error.status === 400) {
          setInviteEmailError('Informe um e-mail válido.');
        } else {
          setInviteFeedback({
            status: 'error',
            message: 'Não foi possível enviar o convite. Tente de novo.',
          });
        }
      } else {
        setInviteFeedback({
          status: 'error',
          message: 'Não foi possível enviar o convite. Tente de novo.',
        });
      }
    } finally {
      setInviteSending(false);
    }
  }

  async function handleRevokeEmailInvite(inviteId: string) {
    setRevokingInviteId(inviteId);
    setInviteFeedback({ status: 'idle' });
    try {
      await revokeEmailInvite(campaign.id, inviteId);
      onPendingInvitesChange((current) => current.filter((item) => item.id !== inviteId));
      setInviteFeedback({ status: 'ok', message: 'Convite revogado.' });
    } catch {
      setInviteFeedback({
        status: 'error',
        message: 'Não foi possível revogar o convite. Tente de novo.',
      });
    } finally {
      setRevokingInviteId(null);
    }
  }

  const inviteUrl =
    activeInviteLink === null ? null : `${window.location.origin}/convite/${activeInviteLink.code}`;

  async function handleGenerateLink() {
    const expiresInDays = expiryChoice === 'never' ? null : 7;
    const hadPrevious = activeInviteLink !== null;
    setLinkBusy('create');
    setLinkFeedback({ status: 'idle' });
    try {
      const link = await createInviteLink(campaign.id, expiresInDays);
      onActiveInviteLinkChange(link);
      setLinkFeedback({
        status: 'ok',
        message: hadPrevious
          ? 'Novo link gerado. O link anterior foi revogado.'
          : 'Link de convite gerado.',
      });
    } catch {
      setLinkFeedback({
        status: 'error',
        message: 'Não foi possível gerar o link de convite. Tente de novo.',
      });
    } finally {
      setLinkBusy('none');
    }
  }

  async function handleCopyLink() {
    if (inviteUrl === null) return;
    setLinkFeedback({ status: 'idle' });
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteUrl);
        setLinkFeedback({ status: 'ok', message: 'Link copiado!' });
      } else {
        setLinkFeedback({
          status: 'error',
          message: 'Não foi possível copiar automaticamente. Selecione e copie o link acima.',
        });
      }
    } catch {
      setLinkFeedback({
        status: 'error',
        message: 'Não foi possível copiar automaticamente. Selecione e copie o link acima.',
      });
    }
  }

  async function handleRevokeLink() {
    setLinkBusy('revoke');
    setLinkFeedback({ status: 'idle' });
    try {
      await revokeInviteLink(campaign.id);
      onActiveInviteLinkChange(null);
      setLinkFeedback({ status: 'ok', message: 'Link de convite revogado.' });
    } catch {
      setLinkFeedback({
        status: 'error',
        message: 'Não foi possível revogar o link. Tente de novo.',
      });
    } finally {
      setLinkBusy('none');
    }
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = nameInput.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setNameError('O nome da campanha precisa ter entre 2 e 80 caracteres.');
      return;
    }

    setNameError(undefined);
    setSavingSettings(true);
    setSettingsFeedback({ status: 'idle' });
    try {
      const rulesetSettings =
        campaign.ruleset === 'sotdl'
          ? (sotdlDraft ?? campaign.rulesetSettings)
          : (freeDraft ?? campaign.rulesetSettings);
      const updated = await updateCampaign(campaign.id, {
        name: trimmedName,
        description: descriptionInput.trim(),
        rulesetSettings,
      });
      onCampaignUpdated(updated);
      setSettingsFeedback({ status: 'ok', message: 'Ajustes da campanha salvos.' });
    } catch {
      setSettingsFeedback({
        status: 'error',
        message: 'Não foi possível salvar os ajustes da campanha. Tente de novo.',
      });
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <Panel as="section" aria-labelledby="campaign-gm-panel-title" className="campaign-section">
      <div className="campaign-section__header">
        <h3 id="campaign-gm-panel-title" className="campaign-section__heading">
          Painel do Mestre
        </h3>
        <Badge tone="ember">Mestre</Badge>
      </div>

      {/* 1. Convidar por e-mail */}
      <section aria-labelledby="campaign-email-invites-title" className="campaign-subsection">
        <h4 id="campaign-email-invites-title" className="campaign-subsection__heading">
          Convidar por e-mail
        </h4>
        <p className="campaign-note muted">
          O convite aparece na caixa de notificações da pessoa dentro do Searud.
        </p>

        <form
          className="campaign-invite-form"
          onSubmit={(event) => void handleSendEmailInvite(event)}
          noValidate
        >
          <TextField
            type="email"
            label="E-mail do jogador"
            placeholder="amigo@example.com"
            maxLength={254}
            value={inviteEmail}
            disabled={inviteSending}
            error={inviteEmailError}
            className="campaign-invite-form__field"
            onChange={(event) => {
              setInviteEmail(event.currentTarget.value);
              if (inviteEmailError !== undefined) setInviteEmailError(undefined);
              if (inviteFeedback.status !== 'idle') setInviteFeedback({ status: 'idle' });
            }}
          />
          <Button type="submit" disabled={inviteSending} className="campaign-invite-form__submit">
            {inviteSending ? 'Enviando…' : 'Enviar convite'}
          </Button>
        </form>

        {inviteFeedback.status === 'ok' ? (
          <Notification tone="normal" icon="letter">
            {inviteFeedback.message}
          </Notification>
        ) : null}
        {inviteFeedback.status === 'error' ? (
          <Notification tone="error">{inviteFeedback.message}</Notification>
        ) : null}

        {pendingInvites.length === 0 ? (
          <p className="campaign-note muted">Nenhum convite por e-mail pendente.</p>
        ) : (
          <ul className="campaign-invites__list">
            {pendingInvites.map((invite) => (
              <li key={invite.id} className="campaign-invites__item">
                <div className="campaign-invites__meta">
                  <span className="campaign-invites__email">{invite.email}</span>
                  <span className="campaign-invites__date numeric">
                    Enviado em {formatShortDate(invite.createdAt)}
                  </span>
                </div>
                <Button
                  disabled={revokingInviteId === invite.id}
                  onClick={() => void handleRevokeEmailInvite(invite.id)}
                >
                  {revokingInviteId === invite.id ? 'Revogando…' : 'Revogar'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Divider />

      {/* 2. Link de convite compartilhável */}
      <section aria-labelledby="campaign-invite-link-title" className="campaign-subsection">
        <h4 id="campaign-invite-link-title" className="campaign-subsection__heading">
          Link de convite compartilhável
        </h4>
        <p className="campaign-note muted">
          Envie o link pelo WhatsApp ou Discord. Só existe um link ativo por vez.
        </p>

        <ChoiceCard<LinkExpiryChoice>
          label="Validade do link"
          columns={2}
          value={expiryChoice}
          options={LINK_EXPIRY_OPTIONS}
          disabled={linkBusy !== 'none'}
          onValueChange={setExpiryChoice}
        />

        {inviteUrl !== null && activeInviteLink !== null ? (
          <div className="campaign-link-box">
            <p className="campaign-link-box__url">{inviteUrl}</p>
            <p className="campaign-note muted numeric">
              {activeInviteLink.expiresAt !== null
                ? `Expira em ${formatSessionDateTime(activeInviteLink.expiresAt)}.`
                : 'Sem data de expiração.'}
            </p>
            <div className="campaign-form__actions">
              <Button disabled={linkBusy !== 'none'} onClick={() => void handleCopyLink()}>
                Copiar link
              </Button>
              <Button disabled={linkBusy !== 'none'} onClick={() => void handleGenerateLink()}>
                {linkBusy === 'create' ? 'Gerando…' : 'Gerar novo'}
              </Button>
              <Button disabled={linkBusy !== 'none'} onClick={() => void handleRevokeLink()}>
                {linkBusy === 'revoke' ? 'Revogando…' : 'Revogar'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="campaign-form__actions">
            <Button disabled={linkBusy !== 'none'} onClick={() => void handleGenerateLink()}>
              {linkBusy === 'create' ? 'Gerando…' : 'Gerar link de convite'}
            </Button>
          </div>
        )}

        {linkFeedback.status === 'ok' ? (
          <Notification tone="normal" icon="letter">
            {linkFeedback.message}
          </Notification>
        ) : null}
        {linkFeedback.status === 'error' ? (
          <Notification tone="error">{linkFeedback.message}</Notification>
        ) : null}
      </section>

      <Divider />

      {/* 3. Ajustes da campanha */}
      <section aria-labelledby="campaign-settings-title" className="campaign-subsection">
        <h4 id="campaign-settings-title" className="campaign-subsection__heading">
          Ajustes da campanha
        </h4>

        <div className="campaign-ruleset-readonly">
          <span className="campaign-ruleset-readonly__label">Regras</span>
          <div className="campaign-ruleset-readonly__value">
            <span>{formatRulesetFull(campaign.ruleset)}</span>
            <Badge tone="neutral">{formatRulesetShort(campaign.ruleset)}</Badge>
          </div>
          <p className="campaign-note muted">
            As Regras são escolhidas ao criar a campanha e ficam como leitura aqui. Os ajustes
            continuam editáveis.
          </p>
        </div>

        <form
          className="campaign-form"
          onSubmit={(event) => void handleSaveSettings(event)}
          noValidate
        >
          <TextField
            label="Nome da campanha"
            value={nameInput}
            maxLength={80}
            required
            disabled={savingSettings}
            error={nameError}
            onChange={(event) => {
              setNameInput(event.currentTarget.value);
              if (nameError !== undefined) setNameError(undefined);
              if (settingsFeedback.status !== 'idle') setSettingsFeedback({ status: 'idle' });
            }}
          />

          <TextArea
            label="Descrição"
            value={descriptionInput}
            maxLength={500}
            disabled={savingSettings}
            onChange={(event) => {
              setDescriptionInput(event.currentTarget.value);
              if (settingsFeedback.status !== 'idle') setSettingsFeedback({ status: 'idle' });
            }}
          />

          {campaign.ruleset === 'sotdl' && sotdlDraft !== null ? (
            <div className="campaign-form__ruleset">
              <ChoiceCard<StartingLevelOption>
                label="Nível inicial"
                columns={2}
                value={String(sotdlDraft.startingLevel) as StartingLevelOption}
                options={STARTING_LEVEL_OPTIONS}
                disabled={savingSettings}
                onValueChange={(value) => {
                  setSotdlDraft({ ...sotdlDraft, startingLevel: Number(value) });
                  if (settingsFeedback.status !== 'idle') setSettingsFeedback({ status: 'idle' });
                }}
              />
              <Toggle
                label="Usar Corrupção"
                description="Acompanha a marca de Corrupção dos personagens durante a campanha."
                checked={sotdlDraft.useCorruption}
                disabled={savingSettings}
                onCheckedChange={(checked) => {
                  setSotdlDraft({ ...sotdlDraft, useCorruption: checked });
                  if (settingsFeedback.status !== 'idle') setSettingsFeedback({ status: 'idle' });
                }}
              />
              <Toggle
                label="Usar Insanidade"
                description="Acompanha a trilha de Insanidade e testes de medo."
                checked={sotdlDraft.useInsanity}
                disabled={savingSettings}
                onCheckedChange={(checked) => {
                  setSotdlDraft({ ...sotdlDraft, useInsanity: checked });
                  if (settingsFeedback.status !== 'idle') setSettingsFeedback({ status: 'idle' });
                }}
              />
              <ChoiceCard<SotdlSettings['startingEquipment']>
                label="Equipamento inicial"
                columns={2}
                value={sotdlDraft.startingEquipment}
                options={EQUIPMENT_OPTIONS}
                disabled={savingSettings}
                onValueChange={(value) => {
                  setSotdlDraft({ ...sotdlDraft, startingEquipment: value });
                  if (settingsFeedback.status !== 'idle') setSettingsFeedback({ status: 'idle' });
                }}
              />
              <ChoiceCard<SotdlSettings['diagonalRule']>
                label="Diagonais no grid"
                columns={2}
                value={sotdlDraft.diagonalRule}
                options={DIAGONAL_OPTIONS}
                disabled={savingSettings}
                onValueChange={(value) => {
                  setSotdlDraft({ ...sotdlDraft, diagonalRule: value });
                  if (settingsFeedback.status !== 'idle') setSettingsFeedback({ status: 'idle' });
                }}
              />
            </div>
          ) : null}

          {campaign.ruleset === 'free' && freeDraft !== null ? (
            <div className="campaign-form__ruleset">
              <Toggle
                label="Permitir rolagens livres dos jogadores"
                description="Jogadores podem rolar dados livremente mesmo fora de um pedido seu."
                checked={freeDraft.allowPlayerFreeRolls}
                disabled={savingSettings}
                onCheckedChange={(checked) => {
                  setFreeDraft({ allowPlayerFreeRolls: checked });
                  if (settingsFeedback.status !== 'idle') setSettingsFeedback({ status: 'idle' });
                }}
              />
            </div>
          ) : null}

          <div className="campaign-form__actions">
            <Button type="submit" disabled={savingSettings}>
              {savingSettings ? 'Salvando…' : 'Salvar ajustes'}
            </Button>
          </div>

          {settingsFeedback.status === 'ok' ? (
            <Notification tone="normal" icon="gear">
              {settingsFeedback.message}
            </Notification>
          ) : null}
          {settingsFeedback.status === 'error' ? (
            <Notification tone="error">{settingsFeedback.message}</Notification>
          ) : null}
        </form>
      </section>
    </Panel>
  );
}
