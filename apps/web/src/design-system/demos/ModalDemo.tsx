import { Button, Modal, ModalClose } from '../../components/ui';
import type { DemoProps } from '../specimen';
import './interactive.css';

/** The modal covers the whole screen, so the test background of the section does not apply. */
export function ModalDemo(_props: DemoProps) {
  return (
    <>
      <h3>Modal</h3>
      <p>
        Uma janela sobre o resto da página, feita com o <code>Dialog</code> do Base UI e vestida com
        o Frame. Ao abrir, o foco entra na janela; o <kbd>Tab</kbd> fica preso nela; o{' '}
        <kbd>Esc</kbd> e um clique no fundo fecham; e o foco volta ao botão que abriu. O título da
        moldura dá o nome ao diálogo. Abre com um leve fade e escala; com movimento reduzido, de uma
        vez.
      </p>
      <Modal
        trigger={<Button>Abrir diálogo</Button>}
        title="Sair da sessão?"
        headingLevel={2}
        description="Você pode voltar a qualquer momento."
      >
        <p>O grupo continua na mesa e o seu lugar fica guardado.</p>
        <div className="ds-modal-actions">
          <ModalClose>Ficar</ModalClose>
          <ModalClose>Sair</ModalClose>
        </div>
      </Modal>
    </>
  );
}
