import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

// Abre a câmera pra fotografar a área da nota com a lista de produtos.
// Retorna a imagem em base64 (data URL), ou null se a pessoa cancelou.
export async function fotografarListaDeProdutos() {
  const photo = await Camera.getPhoto({
    quality: 85,
    resultType: CameraResultType.Base64,
    source: CameraSource.Camera,
    saveToGallery: false,
  });
  if (!photo.base64String) return null;
  return `data:image/jpeg;base64,${photo.base64String}`;
}

// Roda o reconhecimento de texto local (Tesseract.js, com os arquivos de
// idioma e o motor WASM empacotados dentro do próprio app — funciona
// offline, sem mandar a foto pra nenhum servidor).
//
// O import do Tesseract.js é feito aqui dentro, na hora de usar — não lá
// em cima do arquivo — de propósito: essa biblioteca é pesada e tem peças
// pensadas pra Node, então se algo nela falhar ao carregar, isso NÃO deve
// derrubar o app inteiro na abertura (só a função de fotografar deixa de
// funcionar, o resto do app continua normal).
export async function reconhecerTexto(imagemDataUrl) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("por", 1, {
    langPath: "/ocr/tessdata",
    corePath: "/ocr",
    workerPath: "/ocr/worker.min.js",
    // O arquivo do idioma está sem compactação (.traineddata, não .gz) —
    // arquivos .gz dentro do próprio app deram erro 404 no Android (é um
    // problema conhecido de como o Android empacota certos tipos de
    // arquivo). Sem compactação funciona sem esse problema, só fica um
    // pouco maior.
    gzip: false,
  });
  try {
    const { data } = await worker.recognize(imagemDataUrl);
    const texto = data?.text || "";
    return texto
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  } finally {
    await worker.terminate();
  }
}

// A nota impressa normalmente NÃO mostra o código de barras na tabela de
// produtos — só nome, quantidade e unidade (UN/CX/KG). Então a leitura
// procura uma unidade conhecida na linha, pega o número logo antes dela
// como quantidade, e o que sobra do texto (sem números nem a unidade)
// como nome do produto. Layout de nota varia muito — isso é só um ponto
// de partida; a pessoa sempre revisa e corrige antes de confirmar.
const UNIDADE_REGEX = /\b(UN|UND|UNID|UNIDADE|CX|CAIXA|PC|PCT|PCTE|PACOTE|KG|KGS|QUILO)\b/i;
const UNIDADE_MAP = {
  UN: "un", UND: "un", UNID: "un", UNIDADE: "un",
  CX: "cx", CAIXA: "cx",
  PC: "pct", PCT: "pct", PCTE: "pct", PACOTE: "pct",
  KG: "kg", KGS: "kg", QUILO: "kg",
};

export function extrairCandidatos(linhas) {
  const candidatos = [];
  linhas.forEach((linha) => {
    const unidadeMatch = linha.match(UNIDADE_REGEX);
    if (!unidadeMatch) return;

    // quantidade: o último número que aparece antes da unidade na linha
    const antes = linha.slice(0, unidadeMatch.index);
    const numerosAntes = antes.match(/\d{1,4}(?:[.,]\d{1,3})?/g);
    const qtd = numerosAntes ? numerosAntes[numerosAntes.length - 1] : "";

    // nome do produto: o que sobra da linha tirando números e a unidade
    const nome = linha
      .replace(UNIDADE_REGEX, " ")
      .replace(/\d{1,4}(?:[.,]\d{1,3})?/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!nome) return;

    candidatos.push({
      id: Math.random().toString(36).slice(2) + Date.now().toString(36),
      nome,
      qtdEsperada: qtd ? qtd.replace(",", ".") : "",
      unidade: UNIDADE_MAP[unidadeMatch[0].toUpperCase()] || "un",
      linhaOriginal: linha,
    });
  });
  return candidatos;
}
