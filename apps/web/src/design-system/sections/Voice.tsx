interface Rule {
  readonly rule: string;
  readonly detail: string;
  readonly good: readonly string[];
  readonly bad: readonly string[];
}

const RULES: readonly Rule[] = [
  {
    rule: 'Português do Brasil, de você para você',
    detail: 'Frases curtas. Botão é verbo no infinitivo ou no imperativo.',
    good: ['Entrar com Google', 'Sair', 'Tentar de novo'],
    bad: ['Efetuar autenticação', 'Realizar o encerramento da sessão', 'Proceder novamente'],
  },
  {
    rule: 'Sombrio na ambientação, claro na informação',
    detail:
      'O clima vai em títulos, letreiro e textos de sabor. Erro, privacidade e configuração são diretos, sem trocadilho nem arcaísmo.',
    good: ['Título de cena: A forja não perdoa', 'Aviso: Atualizada em 13 de dezembro de 2026.'],
    bad: ['Aviso: Os corvos da rede sussurram que a tua sessão expirou, ó viajante.'],
  },
  {
    rule: 'O erro diz o que houve e o que fazer',
    detail: 'Nunca culpa o jogador e nunca mostra código técnico.',
    good: ['Não foi possível falar com o servidor. [Tentar de novo]'],
    bad: ['Erro 500: Internal Server Error', 'Você digitou o e-mail errado.'],
  },
  {
    rule: 'Títulos em caixa de frase',
    detail: 'Só a primeira palavra e os nomes próprios começam com maiúscula.',
    good: ['Política de privacidade', 'Minhas campanhas'],
    bad: ['Política De Privacidade', 'MINHAS CAMPANHAS'],
  },
  {
    rule: 'Nenhum nome de outro jogo, estúdio ou artista',
    detail:
      'Nem em texto, nem em tagline, nem em prompt de arte. Referência a outro jogo é interna (produto D12).',
    good: ['Mesa virtual de RPG para o seu grupo.'],
    bad: ['O melhor de [nome de outro jogo], agora na sua mesa.'],
  },
  {
    rule: 'O mestre decide; o sistema sugere',
    detail: 'Texto de automação diz a origem e nunca soa como se o sistema mandasse no jogo.',
    good: ['Baldo tomou 3 de dano. Origem: sangramento.', 'Sugestão: rolar o encontro desta sala.'],
    bad: ['O sistema decidiu que o grupo deve descansar.', 'Hora de rolar o encontro!'],
  },
];

export function Voice() {
  return (
    <>
      <p>Seis regras para qualquer texto da interface. Sem exclamação em série e sem emoji.</p>
      <ol className="ds-rules">
        {RULES.map((item) => (
          <li key={item.rule} className="ds-rule">
            <h3>{item.rule}</h3>
            <p>{item.detail}</p>
            <div className="ds-examples">
              <div className="ds-example" data-kind="good">
                <h4>Assim</h4>
                <ul>
                  {item.good.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              </div>
              <div className="ds-example" data-kind="bad">
                <h4>Não assim</h4>
                <ul>
                  {item.bad.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
