import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

const root = document.getElementById("root");

// Rede de segurança: se algum erro travar o app antes ou durante o
// carregamento (em vez de só ficar tudo branco em silêncio), mostra o
// erro na tela — assim dá pra ler e reportar sem precisar de computador
// ou cabo conectado.
function mostrarErroFatal(mensagem) {
  root.innerHTML = `
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#0B1220;color:#EAF0FB;font-family:sans-serif;">
      <div style="max-width:380px;">
        <div style="font-size:15px;font-weight:700;margin-bottom:8px;">O app encontrou um erro ao abrir</div>
        <div style="font-size:12px;color:#8CA0C4;line-height:1.5;word-break:break-word;">${mensagem}</div>
      </div>
    </div>`;
}

window.addEventListener("error", (e) => mostrarErroFatal(e.message || String(e.error || e)));
window.addEventListener("unhandledrejection", (e) => mostrarErroFatal(e.reason?.message || String(e.reason)));

try {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
} catch (err) {
  mostrarErroFatal(err.message || String(err));
}
