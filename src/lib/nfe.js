// A chave de acesso da NF-e tem sempre 44 dígitos, nessa ordem:
//   UF (2) + AAMM emissão (4) + CNPJ emitente (14) + modelo (2) +
//   série (3) + número da nota (9) + tipo de emissão (1) +
//   código numérico (8) + dígito verificador (1)
// O código de barras do DANFE é justamente esses 44 dígitos — dá pra
// extrair fornecedor, número e data sem precisar consultar nenhum servidor.

const UF_POR_CODIGO = {
  11: "RO", 12: "AC", 13: "AM", 14: "RR", 15: "PA", 16: "AP", 17: "TO",
  21: "MA", 22: "PI", 23: "CE", 24: "RN", 25: "PB", 26: "PE", 27: "AL",
  28: "SE", 29: "BA", 31: "MG", 32: "ES", 33: "RJ", 35: "SP", 41: "PR",
  42: "SC", 43: "RS", 50: "MS", 51: "MT", 52: "GO", 53: "DF",
};

const MODELO_POR_CODIGO = {
  55: "NF-e (Nota Fiscal Eletrônica)",
  65: "NFC-e (Cupom Fiscal Eletrônico)",
};

const TIPO_EMISSAO_POR_CODIGO = {
  1: "Normal",
  2: "Contingência FS-IA",
  3: "Contingência SCAN",
  4: "Contingência DPEC",
  5: "Contingência FS-DA",
  6: "Contingência SVC-AN",
  7: "Contingência SVC-RS",
  8: "Contingência offline (NFC-e)",
  9: "Contingência offline (NFC-e)",
};

export function isChaveNFeValida(raw) {
  const digits = (raw || "").replace(/\D/g, "");
  return digits.length === 44;
}

// Deixa a chave mais fácil de ler/conferir, em grupos de 4: 0000 0000 0000 ...
export function formatChave(chave) {
  return (chave || "").replace(/(\d{4})(?=\d)/g, "$1 ");
}

// Retorna null se não parecer uma chave de NF-e válida (44 dígitos).
export function parseChaveNFe(raw) {
  const chave = (raw || "").replace(/\D/g, "");
  if (chave.length !== 44) return null;

  const cUF = chave.slice(0, 2);
  const aamm = chave.slice(2, 6);
  const cnpjEmitente = chave.slice(6, 20);
  const modelo = chave.slice(20, 22);
  const serie = chave.slice(22, 25);
  const numeroNota = chave.slice(25, 34).replace(/^0+/, "") || "0";
  const tpEmis = chave.slice(34, 35);
  const cNF = chave.slice(35, 43);
  const cDV = chave.slice(43, 44);

  const ano = 2000 + parseInt(aamm.slice(0, 2), 10);
  const mes = parseInt(aamm.slice(2, 4), 10);

  return {
    chave,
    chaveFormatada: formatChave(chave),
    uf: UF_POR_CODIGO[parseInt(cUF, 10)] || null,
    cnpjEmitente,
    modelo, // 55 = NF-e, 65 = NFC-e
    modeloLabel: MODELO_POR_CODIGO[parseInt(modelo, 10)] || `Modelo ${modelo}`,
    serie: serie.replace(/^0+/, "") || "0",
    numeroNota,
    anoEmissao: ano,
    mesEmissao: mes,
    tipoEmissao: parseInt(tpEmis, 10),
    tipoEmissaoLabel: TIPO_EMISSAO_POR_CODIGO[parseInt(tpEmis, 10)] || `Tipo ${tpEmis}`,
    codigoNumerico: cNF,
    digitoVerificador: cDV,
  };
}

export function formatCNPJ(cnpj) {
  const d = (cnpj || "").replace(/\D/g, "");
  if (d.length !== 14) return cnpj || "";
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12, 14)}`;
}
