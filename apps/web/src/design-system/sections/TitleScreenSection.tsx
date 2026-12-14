import { useId, useState } from 'react';
import { ConnectionBadge } from '../../components/ConnectionIndicator';
import { SignedInMenu } from '../../components/title/TitleMenu';
import { TitleScreen } from '../../components/title/TitleScreen';
import { Button } from '../../components/ui/Button';

/**
 * The title screen on this page (I2 spec, 6): a link to the real one and, for whoever has no
 * session, a button that shows the signed-in composition with made-up data. The preview is the
 * same components as the real screen, with a still connection indicator: nothing here calls the
 * server or opens a socket.
 */
export function TitleScreenSection() {
  const [signedIn, setSignedIn] = useState(false);
  const previewId = useId();

  return (
    <>
      <p>
        A tela inicial é a própria <a href="/">página inicial</a>: a cena em tela cheia, o letreiro
        e o menu no terço esquerdo. Sem sessão, o menu tem “Entrar com Google” e o link da política
        de privacidade, com o aviso de erro quando a URL traz <code>?auth_error=</code>. Com sessão,
        tem a saudação, o indicador de conexão, os atalhos de campanhas, notificações e opções, e
        “Sair”. Num celular o letreiro sobe, o menu desce e a cena desliza para o castelo.
      </p>
      <p>
        O movimento é sutil e de CSS: câmera lenta, duas faixas de névoa, a lanterna que treme e até
        14 brasas. A qualidade gráfica escolhida em Opções reduz ou desliga os efeitos; com
        movimento reduzido nada se move e as brasas nem são montadas.
      </p>
      <Button
        aria-expanded={signedIn}
        aria-controls={previewId}
        onClick={() => setSignedIn(!signedIn)}
      >
        {signedIn ? 'Esconder o estado logado' : 'Mostrar o estado logado'}
      </Button>
      <div id={previewId} className="ds-title-preview">
        {signedIn ? (
          // `inert`: it is a picture of the screen, so nothing in it takes focus or answers a click.
          <div inert>
            <TitleScreen preview>
              <SignedInMenu
                name="Baldo"
                connection={<ConnectionBadge status="connected" />}
                pendingInvitesCount={2}
                preview
                onLogout={() => {}}
              />
            </TitleScreen>
          </div>
        ) : null}
      </div>
    </>
  );
}
