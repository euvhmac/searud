import {
  type CreateCampaignRequest,
  CreateCampaignRequestSchema,
  DEFAULT_FREE_SETTINGS,
  DEFAULT_SOTDL_SETTINGS,
  type FreeSettings,
  type Ruleset,
  type SotdlSettings,
} from '@searud/shared';
import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { Button } from '../components/ui/Button';
import { ChoiceCard, type ChoiceCardOption } from '../components/ui/ChoiceCard';
import { Notification } from '../components/ui/Notification';
import { Panel } from '../components/ui/Panel';
import { TextArea } from '../components/ui/TextArea';
import { TextField } from '../components/ui/TextField';
import { Toggle } from '../components/ui/Toggle';
import { ApiRequestError, createCampaign, fetchMe, fetchNotifications } from '../lib/api';
import './campanhas.nova.css';

interface CreateCampaignLoaderData {
  pendingInvitesCount: number;
}

type StartingLevelValue = '0' | '1' | '2' | '3';
type StartingEquipmentValue = SotdlSettings['startingEquipment'];
type DiagonalRuleValue = SotdlSettings['diagonalRule'];

const STARTING_LEVEL_TO_NUMBER: Record<StartingLevelValue, number> = {
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
};

function toStartingLevelValue(level: number): StartingLevelValue {
  if (level === 1) return '1';
  if (level === 2) return '2';
  if (level === 3) return '3';
  return '0';
}

const RULESET_OPTIONS: ReadonlyArray<ChoiceCardOption<Ruleset>> = [
  {
    value: 'sotdl',
    title: 'Shadow of the Demon Lord',
    badge: 'SotDL',
    description: 'Automação de regras e fichas em dados a partir da S3.',
  },
  {
    value: 'free',
    title: 'Livre',
    badge: 'Livre',
    description: 'Sem automação de regras; o mestre decide os resultados na mão.',
  },
];

const STARTING_LEVEL_OPTIONS: ReadonlyArray<ChoiceCardOption<StartingLevelValue>> = [
  {
    value: '0',
    title: 'Nível 0',
    description: 'Início clássico, antes da primeira trilha.',
  },
  {
    value: '1',
    title: 'Nível 1',
    description: 'Grupo já entra na trilha de Aprendiz.',
  },
  {
    value: '2',
    title: 'Nível 2',
    description: 'Aventureiros com alguma experiência.',
  },
  {
    value: '3',
    title: 'Nível 3',
    description: 'Início direto na trilha de Especialista.',
  },
];

const STARTING_EQUIPMENT_OPTIONS: ReadonlyArray<ChoiceCardOption<StartingEquipmentValue>> = [
  {
    value: 'standard',
    title: 'Padrão',
    description: 'Cada personagem começa com o equipamento inicial das regras.',
  },
  {
    value: 'gm_defined',
    title: 'Definido pelo mestre',
    description: 'Você escolhe o que cada personagem carrega na primeira sessão.',
  },
];

const DIAGONAL_RULE_OPTIONS: ReadonlyArray<ChoiceCardOption<DiagonalRuleValue>> = [
  {
    value: 'one_square',
    title: '1 casa',
    description: 'Cada passo na diagonal custa 1 casa de movimento.',
  },
  {
    value: 'alternating_1_2',
    title: 'Alternar 1-2',
    description: 'Alterna 1 e 2 casas nas diagonais para aproximar a distância real.',
  },
];

interface FieldErrors {
  name?: string;
  description?: string;
}

function validateFields(name: string, description: string): FieldErrors {
  const errors: FieldErrors = {};
  const trimmedName = name.trim();
  if (trimmedName.length === 0) {
    errors.name = 'Informe o nome da campanha.';
  } else if (trimmedName.length < 2) {
    errors.name = 'O nome precisa ter pelo menos 2 caracteres.';
  } else if (trimmedName.length > 80) {
    errors.name = 'O nome pode ter no máximo 80 caracteres.';
  }

  if (description.trim().length > 500) {
    errors.description = 'A descrição pode ter no máximo 500 caracteres.';
  }

  return errors;
}

function errorMessageForFailure(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 400) {
      return 'Revise os dados da campanha e tente de novo.';
    }
    if (error.status === 401) {
      return 'Sua sessão expirou. Entre de novo para continuar.';
    }
  }
  return 'Não foi possível criar a campanha. Tente de novo.';
}

export const Route = createFileRoute('/campanhas/nova')({
  loader: async (): Promise<CreateCampaignLoaderData> => {
    const user = await fetchMe();
    if (user === null) {
      throw redirect({ to: '/' });
    }
    const notifications = await fetchNotifications().catch(() => ({ invites: [] }));
    return {
      pendingInvitesCount: notifications.invites.length,
    };
  },
  component: CreateCampaignPage,
});

function CreateCampaignPage() {
  const { pendingInvitesCount } = Route.useLoaderData();
  const router = useRouter();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [ruleset, setRuleset] = useState<Ruleset>('sotdl');
  const [sotdlSettings, setSotdlSettings] = useState<SotdlSettings>(() => ({
    ...DEFAULT_SOTDL_SETTINGS,
  }));
  const [freeSettings, setFreeSettings] = useState<FreeSettings>(() => ({
    ...DEFAULT_FREE_SETTINGS,
  }));
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitState, setSubmitState] = useState<'idle' | 'submitting'>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isSubmitting = submitState === 'submitting';

  function handleNameChange(value: string) {
    setName(value);
    if (fieldErrors.name !== undefined) {
      setFieldErrors((current) => ({ ...current, name: undefined }));
    }
    if (submitError !== null) {
      setSubmitError(null);
    }
  }

  function handleDescriptionChange(value: string) {
    setDescription(value);
    if (fieldErrors.description !== undefined) {
      setFieldErrors((current) => ({ ...current, description: undefined }));
    }
    if (submitError !== null) {
      setSubmitError(null);
    }
  }

  function handleRulesetChange(nextRuleset: Ruleset) {
    setRuleset(nextRuleset);
    if (submitError !== null) {
      setSubmitError(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const errors = validateFields(name, description);
    if (errors.name !== undefined || errors.description !== undefined) {
      setFieldErrors(errors);
      return;
    }

    const rawPayload: CreateCampaignRequest =
      ruleset === 'sotdl'
        ? {
            name: name.trim(),
            description: description.trim(),
            ruleset: 'sotdl',
            rulesetSettings: sotdlSettings,
          }
        : {
            name: name.trim(),
            description: description.trim(),
            ruleset: 'free',
            rulesetSettings: freeSettings,
          };

    const parsed = CreateCampaignRequestSchema.safeParse(rawPayload);
    if (!parsed.success) {
      setSubmitError('Revise os dados da campanha e tente de novo.');
      return;
    }

    setSubmitState('submitting');
    setSubmitError(null);

    try {
      const created = await createCampaign(parsed.data);
      // `/campanhas/$campaignId` is added in S1-09; `href` navigates through TanStack Router
      // without `any` or unsafe casts and keeps working identically once the route is registered.
      await router.navigate({ href: `/campanhas/${created.id}` });
    } catch (error) {
      setSubmitError(errorMessageForFailure(error));
      setSubmitState('idle');
    }
  }

  return (
    <AppShell title="Criar campanha" pendingInvitesCount={pendingInvitesCount}>
      <div className="create-campaign">
        <form
          className="create-campaign__form"
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
        >
          <Panel
            as="section"
            aria-labelledby="create-campaign-basics-title"
            className="create-campaign__section"
          >
            <h3 id="create-campaign-basics-title" className="create-campaign__heading">
              Sobre a campanha
            </h3>
            <div className="create-campaign__stack">
              <TextField
                label="Nome da campanha"
                value={name}
                maxLength={80}
                required
                disabled={isSubmitting}
                placeholder="Ex.: Sombras no Vale de Ferro"
                hint="De 2 a 80 caracteres."
                error={fieldErrors.name}
                onChange={(event) => handleNameChange(event.currentTarget.value)}
              />

              <TextArea
                label="Descrição (opcional)"
                value={description}
                maxLength={500}
                showCount
                rows={4}
                disabled={isSubmitting}
                placeholder="Um resumo curto do cenário ou da premissa da mesa."
                hint="Você pode editar a descrição quando quiser."
                error={fieldErrors.description}
                onChange={(event) => handleDescriptionChange(event.currentTarget.value)}
              />
            </div>
          </Panel>

          <Panel
            as="section"
            aria-labelledby="create-campaign-ruleset-title"
            className="create-campaign__section"
          >
            <h3 id="create-campaign-ruleset-title" className="create-campaign__heading">
              Regras
            </h3>
            <ChoiceCard<Ruleset>
              label="Escolha as Regras da campanha"
              columns={2}
              value={ruleset}
              options={RULESET_OPTIONS}
              disabled={isSubmitting}
              onValueChange={handleRulesetChange}
            />
            <p className="create-campaign__lock-notice" role="note">
              As Regras não podem ser trocadas depois da primeira sessão. Os ajustes continuam
              editáveis.
            </p>
          </Panel>

          <Panel
            as="section"
            aria-labelledby="create-campaign-settings-title"
            className="create-campaign__section"
          >
            <h3 id="create-campaign-settings-title" className="create-campaign__heading">
              Ajustes das Regras
            </h3>

            {ruleset === 'sotdl' ? (
              <div className="create-campaign__stack">
                <ChoiceCard<StartingLevelValue>
                  label="Nível inicial"
                  columns={2}
                  value={toStartingLevelValue(sotdlSettings.startingLevel)}
                  options={STARTING_LEVEL_OPTIONS}
                  disabled={isSubmitting}
                  onValueChange={(nextValue) =>
                    setSotdlSettings((current) => ({
                      ...current,
                      startingLevel: STARTING_LEVEL_TO_NUMBER[nextValue],
                    }))
                  }
                />

                <Toggle
                  label="Usar Corrupção"
                  description="Acompanha pontos e marcas de Corrupção dos personagens."
                  checked={sotdlSettings.useCorruption}
                  disabled={isSubmitting}
                  onCheckedChange={(checked) =>
                    setSotdlSettings((current) => ({ ...current, useCorruption: checked }))
                  }
                />

                <Toggle
                  label="Usar Insanidade"
                  description="Controla Insanidade e testes de pavor durante a campanha."
                  checked={sotdlSettings.useInsanity}
                  disabled={isSubmitting}
                  onCheckedChange={(checked) =>
                    setSotdlSettings((current) => ({ ...current, useInsanity: checked }))
                  }
                />

                <ChoiceCard<StartingEquipmentValue>
                  label="Equipamento inicial"
                  columns={2}
                  value={sotdlSettings.startingEquipment}
                  options={STARTING_EQUIPMENT_OPTIONS}
                  disabled={isSubmitting}
                  onValueChange={(nextValue) =>
                    setSotdlSettings((current) => ({
                      ...current,
                      startingEquipment: nextValue,
                    }))
                  }
                />

                <ChoiceCard<DiagonalRuleValue>
                  label="Diagonais no grid"
                  columns={2}
                  value={sotdlSettings.diagonalRule}
                  options={DIAGONAL_RULE_OPTIONS}
                  disabled={isSubmitting}
                  onValueChange={(nextValue) =>
                    setSotdlSettings((current) => ({
                      ...current,
                      diagonalRule: nextValue,
                    }))
                  }
                />
              </div>
            ) : (
              <div className="create-campaign__stack">
                <Toggle
                  label="Permitir rolagens livres dos jogadores"
                  description="Libera que jogadores rolem dados fora de pedido do mestre."
                  checked={freeSettings.allowPlayerFreeRolls}
                  disabled={isSubmitting}
                  onCheckedChange={(checked) =>
                    setFreeSettings((current) => ({ ...current, allowPlayerFreeRolls: checked }))
                  }
                />
              </div>
            )}
          </Panel>

          {submitError !== null ? <Notification tone="error">{submitError}</Notification> : null}

          <div className="create-campaign__actions">
            <Link to="/campanhas" className="create-campaign__cancel">
              Voltar para Minhas campanhas
            </Link>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Criando…' : 'Criar campanha'}
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
