# Conferência de Mercadorias — app nativo (Capacitor)

Projeto pronto pra virar um aplicativo Android instalável (`.apk`), a partir do
mesmo React que roda como protótipo aqui.

## O que o app faz

1. **Bipa o código de barras do DANFE** (a barra impressa na nota fiscal) — os
   44 dígitos já trazem embutidos o CNPJ do fornecedor, o número da nota e a
   data de emissão, então isso é lido **sem precisar de internet** (não
   consulta a SEFAZ, só decodifica localmente).
2. Confirma/cadastra o nome do fornecedor daquele CNPJ (lembra da próxima vez).
3. Pra cada item entregue: bipa o código de barras do produto, escolhe a
   unidade (unidade, caixa, pacote ou kg), digita a quantidade que está
   escrita na nota e a quantidade que realmente chegou, mais lote e validade.
4. O app compara sozinho esperado × recebido e mostra um relatório com o que
   bateu, o que veio a menos e o que veio a mais.

## Limitação importante

Como a nota chega em papel (sem arquivo XML), o app **não sabe de antemão
quais itens deveriam vir na nota** — cada item é digitado/bipado na hora da
conferência, comparando com o que está escrito no papel. Se no futuro o
fornecedor passar a mandar o XML da nota, dá pra evoluir o app pra importar a
lista de itens automaticamente.

## Como gerar o APK

Mesmo processo do ValidaJá: suba esta pasta pra um repositório no GitHub, vá
na aba "Actions" — o build começa sozinho e o `.apk` fica disponível em
"Artifacts" ao final.
