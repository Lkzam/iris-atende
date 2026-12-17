import { PLANOS, type Plano } from "@/lib/acesso";

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export interface Precos {
  umModuloCentavos: number;
  completoCentavos: number;
}

/** Os 3 planos como opções (radio name="plano"). Usado no cadastro e na tela Assinatura. */
export function OpcoesPlano({ precos, atual }: { precos: Precos; atual: Plano }) {
  return (
    <div className="opcoes-plano" role="radiogroup" aria-label="Plano">
      {PLANOS.map((p) => (
        <label key={p.id} className="opcao-plano">
          <input type="radio" name="plano" value={p.id} defaultChecked={p.id === atual} required />
          <span>
            <strong>{p.nome}</strong>
            <span className="preco-plano">
              {REAIS.format((p.id === "completo" ? precos.completoCentavos : precos.umModuloCentavos) / 100)}/mês
            </span>
            <span className="sutil">{p.descricao}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
