import { type ReactNode, useState } from 'react';
import { Button, Notification, type NotificationProps } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';
import { sliceOf } from './slice-of';

/**
 * A notice that can be dismissed: it goes away and a button brings it back, which also shows the
 * entrance again. `role="group"` keeps the demo from announcing itself to a screen reader every
 * time the page opens; the real role (status or alert) is in the caption.
 */
function Dismissible({
  children,
  ...props
}: Omit<NotificationProps, 'onDismiss' | 'children'> & { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return open ? (
    <Notification {...props} onDismiss={() => setOpen(false)}>
      {children}
    </Notification>
  ) : (
    <Button onClick={() => setOpen(true)}>Mostrar o aviso de novo</Button>
  );
}

export function NotificationDemo({ backdrop }: DemoProps) {
  return (
    <>
      <h3>Notification</h3>
      <p>
        O aviso: um soquete à esquerda, que guarda um ícone, e um painel à direita, que guarda a
        mensagem. A mensagem é curta: o painel tem duas linhas, e o que passar disso termina em
        reticências. A altura é fixa (78 px), porque o soquete é um círculo e viraria um oval em
        qualquer outra. O tom <code>normal</code> é um <code>role=&quot;status&quot;</code>, lido
        com calma; o <code>error</code> é um <code>role=&quot;alert&quot;</code>, lido na hora, e
        ganha um anel vermelho dentro do painel. Com <code>onDismiss</code> aparece o botão
        &quot;Fechar aviso&quot;. Aqui os avisos usam <code>role=&quot;group&quot;</code> para a
        página não anunciar nada ao abrir. Arte: <code>ui/notification.webp</code>, slice{' '}
        <span className="numeric">{sliceOf('ui/notification.webp')}</span> (assimétrico: o soquete
        ocupa a esquerda), tamanho mínimo <span className="numeric">148 × 78</span> px.
      </p>

      <h4>Estados</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Normal (status), sem fechar">
          <Notification
            role="group"
            aria-label="Aviso normal de exemplo"
            className="ds-size-medium"
          >
            Conectado ao servidor.
          </Notification>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Normal (status), com fechar">
          <Dismissible role="group" aria-label="Aviso normal com fechar" className="ds-size-medium">
            Personagem salvo.
          </Dismissible>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Erro (alert), sem fechar">
          <Notification
            role="group"
            tone="error"
            aria-label="Aviso de erro de exemplo"
            className="ds-size-medium"
          >
            Não foi possível falar com o servidor.
          </Notification>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Erro (alert), com fechar, outro ícone (candle)">
          <Dismissible
            role="group"
            tone="error"
            icon="candle"
            aria-label="Aviso de erro com fechar"
            className="ds-size-medium"
          >
            O login foi cancelado. Quando quiser, é só tentar de novo.
          </Dismissible>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Mensagem longa: duas linhas e reticências">
          <Notification
            role="group"
            aria-label="Aviso com mensagem longa"
            className="ds-size-medium"
          >
            O Google informou que este e-mail ainda não foi verificado. Confirme o e-mail na sua
            conta Google e tente de novo.
          </Notification>
        </Specimen>
      </div>

      <h4>Tamanhos</h4>
      <div className="ds-specimens ds-specimens--stack">
        <Specimen backdrop={backdrop} caption="Mínimo: 148 × 78 px">
          <Notification role="group" aria-label="Aviso no tamanho mínimo" className="ds-size-min">
            Ok
          </Notification>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Médio (20 rem)">
          <Notification role="group" aria-label="Aviso médio" className="ds-size-medium">
            Conectado ao servidor.
          </Notification>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Largo (a largura toda)">
          <Notification role="group" aria-label="Aviso largo" className="ds-size-wide">
            Numa largura grande a mensagem cabe em uma linha só, e o painel de ferro se repete até
            lá sem esticar os rebites.
          </Notification>
        </Specimen>
      </div>
    </>
  );
}
