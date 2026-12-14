import { Badge } from '../../components/ui';
import { type DemoProps, Specimen } from '../specimen';

export function BadgeDemo({ backdrop }: DemoProps) {
  return (
    <>
      <h3>Badge</h3>
      <p>
        Selo curto de ferro ou brasa para contadores de notificações, Regras da campanha (
        <code>SotDL</code> ou <code>Livre</code>), papel (<code>Mestre</code> ou{' '}
        <code>Jogador</code>) e estado de sessão. Usa só tokens semânticos, garantindo contraste de
        pelo menos <span className="numeric">4,5:1</span> em todos os tons.
      </p>

      <h4>Tons</h4>
      <div className="ds-specimens">
        <Specimen backdrop={backdrop} caption="Neutro (padrão)">
          <Badge>Livre</Badge>
          <Badge>Jogador</Badge>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Brasa (ember)">
          <Badge tone="ember">SotDL</Badge>
          <Badge tone="ember">Mestre</Badge>
          <Badge tone="ember" aria-label="3 notificações pendentes">
            3
          </Badge>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Sucesso (success)">
          <Badge tone="success">Entrada liberada</Badge>
        </Specimen>
        <Specimen backdrop={backdrop} caption="Perigo (danger)">
          <Badge tone="danger">Expirado</Badge>
        </Specimen>
      </div>
    </>
  );
}
