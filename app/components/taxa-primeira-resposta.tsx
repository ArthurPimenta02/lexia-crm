import { Megaphone, Reply, Sprout } from "lucide-react";
import type { ReactNode } from "react";

import { LinhaLista } from "@/app/components/cartoes";
import { ChannelIcon } from "@/app/components/channel-brand";
import { Card, CardTitulo } from "@/app/components/painel-ui";
import type {
  ContagemPrimeiraResposta,
  TaxaPrimeiraResposta,
} from "@/lib/dashboard/taxa-primeira-resposta";
import type { FuncaoT } from "@/lib/i18n/traduzir";

export type LinhaTaxaPrimeiraResposta = {
  chave: string;
  contagem: ContagemPrimeiraResposta;
  cor?: string;
  icone: ReactNode;
  rotulo: string;
};

/**
 * O cartão da taxa de primeira resposta, igual no painel do cliente e no do
 * admin: só a taxa e "X de Y responderam" ao lado, sem números de enfeite.
 */
export function CartaoTaxaPrimeiraResposta({
  className,
  dica,
  linhas,
  locale,
  nota,
  titulo,
}: {
  className?: string;
  dica: string;
  linhas: LinhaTaxaPrimeiraResposta[];
  locale: string;
  /** Recebe a contagem e devolve "X de Y responderam" já traduzido. */
  nota: (contagem: ContagemPrimeiraResposta) => string;
  titulo: string;
}) {
  const percentagem = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  return (
    <Card className={className}>
      <CardTitulo dica={dica}>{titulo}</CardTitulo>
      <div className="ds-lista pb-1.5">
        {linhas.map((linha) => (
          <LinhaLista
            cor={linha.cor ?? "var(--ds-acao)"}
            icone={linha.icone}
            key={linha.chave}
            nota={linha.contagem.total > 0 ? nota(linha.contagem) : undefined}
            rotulo={linha.rotulo}
            valor={
              linha.contagem.taxa === null
                ? "--"
                : `${percentagem.format(linha.contagem.taxa)}%`
            }
          />
        ))}
      </div>
    </Card>
  );
}

const CANAIS = [
  ["whatsapp", "WhatsApp"],
  ["instagram", "Instagram"],
  ["messenger", "Messenger"],
] as const;

/**
 * As linhas de um cliente: todas as conversas, depois cada canal (só quando há
 * mais de um, senão repetia o total) e, havendo conversas de anúncio, a
 * separação entre anúncio e o resto.
 */
export function linhasDaTaxaDeUmCliente(
  taxa: TaxaPrimeiraResposta,
  t: FuncaoT,
): LinhaTaxaPrimeiraResposta[] {
  const linhas: LinhaTaxaPrimeiraResposta[] = [
    {
      chave: "total",
      contagem: taxa.total,
      icone: <Reply aria-hidden="true" className="h-4 w-4" />,
      rotulo: t("Todas as conversas"),
    },
  ];
  const canais = CANAIS.filter(([canal]) => taxa.porCanal[canal].total > 0);

  if (canais.length > 1) {
    for (const [canal, nome] of canais) {
      linhas.push({
        chave: canal,
        contagem: taxa.porCanal[canal],
        cor: "var(--info)",
        icone: <ChannelIcon channel={canal} size="sm" />,
        rotulo: nome,
      });
    }
  }

  if (taxa.anuncio.total > 0) {
    linhas.push(
      {
        chave: "anuncio",
        contagem: taxa.anuncio,
        cor: "var(--ds-destaque)",
        icone: <Megaphone aria-hidden="true" className="h-4 w-4" />,
        rotulo: t("Vindas de anúncio"),
      },
      {
        chave: "sem-anuncio",
        contagem: taxa.semAnuncio,
        cor: "var(--ds-ouro)",
        icone: <Sprout aria-hidden="true" className="h-4 w-4" />,
        rotulo: t("Sem anúncio identificado"),
      },
    );
  }

  return linhas;
}
