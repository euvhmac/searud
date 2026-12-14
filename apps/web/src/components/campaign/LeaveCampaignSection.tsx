import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { leaveCampaign } from '../../lib/api';
import { Button } from '../ui/Button';
import { Modal, ModalClose } from '../ui/Modal';
import { Notification } from '../ui/Notification';

export interface LeaveCampaignSectionProps {
  campaignId: string;
}

/**
 * Player-only footer action to leave a campaign while preserving the membership/character link
 * for a future return (S1 spec, 6.5; product D13(4); domain D15).
 */
export function LeaveCampaignSection({ campaignId }: LeaveCampaignSectionProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleConfirmLeave() {
    setIsLeaving(true);
    setErrorMessage(null);
    try {
      await leaveCampaign(campaignId);
      setModalOpen(false);
      router.clearCache();
      await router.navigate({ href: '/campanhas' });
    } catch {
      setErrorMessage('Não foi possível sair da campanha. Tente de novo.');
    } finally {
      setIsLeaving(false);
    }
  }

  return (
    <footer className="campaign-leave">
      <button
        type="button"
        className="campaign-leave__trigger"
        onClick={() => {
          setErrorMessage(null);
          setModalOpen(true);
        }}
      >
        Sair da campanha
      </button>

      <Modal
        open={modalOpen}
        onOpenChange={(next) => {
          if (!isLeaving) {
            setModalOpen(next);
          }
        }}
        title="Sair da campanha"
        headingLevel={3}
      >
        <p className="campaign-modal__text">
          A campanha vai sumir da sua lista, mas o seu personagem continua salvo. Se voltar um dia
          com um novo convite, você retoma de onde parou.
        </p>
        {errorMessage !== null ? <Notification tone="error">{errorMessage}</Notification> : null}
        <div className="campaign-modal__actions">
          <ModalClose disabled={isLeaving}>Cancelar</ModalClose>
          <Button disabled={isLeaving} onClick={() => void handleConfirmLeave()}>
            {isLeaving ? 'Saindo…' : 'Confirmar saída'}
          </Button>
        </div>
      </Modal>
    </footer>
  );
}
