import { Share } from "@capacitor/share";

// Monta um texto simples e legível do relatório, pra compartilhar por
// WhatsApp, e-mail, etc. — sem depender de gerar PDF.
export function montarTextoRelatorio(conferencia, formatDateBR) {
  const linhas = [];
  linhas.push(`Conferência de mercadorias — ${conferencia.fornecedorNome || "Fornecedor não identificado"}`);
  linhas.push(`Nota nº ${conferencia.numeroNota || "—"} · Conferida em ${formatDateBR(conferencia.dataFinalizacao)}`);
  linhas.push("");

  if (conferencia.observacao) {
    linhas.push(`Observação geral: ${conferencia.observacao}`);
    linhas.push("");
  }

  const rotulos = { ok: "OK", falta: "VEIO A MENOS", sobra: "VEIO A MAIS" };
  conferencia.itens.forEach((item, idx) => {
    const nomeOuCodigo = item.nome || item.codigoBarras || "Produto sem identificação";
    if (!item.conferido) {
      linhas.push(`${idx + 1}. ${nomeOuCodigo} — não conferido (esperado ${item.qtdEsperada} ${item.unidade})`);
      return;
    }
    linhas.push(
      `${idx + 1}. ${nomeOuCodigo} — ${rotulos[item.status]} — esperado ${item.qtdEsperada} ${item.unidade}, recebido ${item.qtdRecebida} ${item.unidade} — lote ${item.lote}, val. ${formatDateBR(item.validade)}`
    );
    if (item.mensagem) linhas.push(`   obs: ${item.mensagem}`);
  });

  return linhas.join("\n");
}

export async function compartilharRelatorio(conferencia, formatDateBR) {
  const texto = montarTextoRelatorio(conferencia, formatDateBR);
  await Share.share({
    title: `Conferência — ${conferencia.fornecedorNome || "nota " + conferencia.numeroNota}`,
    text: texto,
    dialogTitle: "Compartilhar relatório",
  });
}
