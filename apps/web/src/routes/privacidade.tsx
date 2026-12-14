import { createFileRoute } from '@tanstack/react-router';
import { PageShell } from '../components/PageShell';
import { RouterLinkButton } from '../components/RouterLinkButton';

// Public on purpose: no loader, so this page never calls /api/me and never opens the /ws. Google
// reads it (it is the privacy policy link of the OAuth app) and so does anyone before logging in.
// What it says must match what the server really stores: see `apps/server/src/db/schema.ts` and
// `apps/server/src/auth/` when changing either side.
export const Route = createFileRoute('/privacidade')({
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <PageShell title="Política de privacidade" wide>
      <article className="legal">
        <p className="muted">
          Atualizada em <time dateTime="2026-12-13">13 de dezembro de 2026</time>.
        </p>

        <h3>O que é o Searud</h3>
        <p>
          O Searud é um projeto pessoal, sem fins comerciais, feito para um grupo de amigos jogar
          RPG de mesa pela internet. Quem administra a instância decide quem pode entrar: o acesso
          pode ser limitado a uma lista de convidados ou, por um período, liberado a qualquer conta
          Google com e-mail verificado.
        </p>

        <h3>Login com Google</h3>
        <p>
          O acesso é feito com a conta Google. O Searud pede só os escopos <code>openid</code>,{' '}
          <code>email</code> e <code>profile</code>, e guarda:
        </p>
        <ul>
          <li>o identificador da sua conta Google;</li>
          <li>o seu e-mail;</li>
          <li>o seu nome de exibição, como aparece no Google;</li>
          <li>a data do seu cadastro e as datas dos seus acessos.</li>
        </ul>
        <p>
          O navegador também guarda um cookie de sessão, que mantém você conectado por até 30 dias,
          e, só durante o login, um cookie temporário de até 10 minutos que protege a ida e volta ao
          Google. Ao sair, a sessão é encerrada. O Searud não vê nem guarda a sua senha do Google.
        </p>
        <p>
          Quem entra tem um cadastro criado com esses dados. Quando o acesso está limitado a uma
          lista de convidados, quem tem o e-mail fora da lista não chega a ser cadastrado: o acesso
          é recusado antes de o cadastro ser criado. Quando o acesso está liberado, qualquer pessoa
          que faça login com uma conta Google de e-mail verificado passa a ter cadastro. Em qualquer
          dos casos, um e-mail que o Google não verificou é recusado e não gera cadastro. O cadastro
          não expira sozinho: fica guardado até ser excluído, mesmo que o acesso volte a ser
          limitado a uma lista de convidados.
        </p>

        <h3>Para que os dados servem</h3>
        <p>
          Só para identificar você e manter a sua sessão no Searud. Os dados não são usados para
          outra finalidade, não são vendidos nem compartilhados com terceiros, e não há anúncios nem
          rastreadores de terceiros.
        </p>

        <h3>Onde ficam os dados</h3>
        <p>
          O Searud roda no Google Cloud, em servidores nos Estados Unidos (região{' '}
          <code>us-central1</code>). O servidor também mantém registros técnicos de funcionamento no
          Google Cloud Logging, como o endereço IP de quem acessa, com os e-mails mascarados. As
          cópias de segurança do banco de dados são apagadas automaticamente: as cópias diárias do
          disco depois de 7 dias e as do banco depois de 30 dias, mais até 7 dias na lixeira do
          Google Cloud. Por isso, um cadastro excluído ainda pode constar nelas durante esse
          período.
        </p>

        <h3>Excluir os seus dados</h3>
        <p>
          Para pedir a exclusão do seu cadastro, fale com quem administra o Searud. Pelo Google,
          você também pode retirar o acesso do app a qualquer momento, nas configurações da sua
          conta.
        </p>

        <p>
          <RouterLinkButton to="/">Voltar ao início</RouterLinkButton>
        </p>
      </article>
    </PageShell>
  );
}
