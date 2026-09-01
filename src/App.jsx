import React, { useState, useEffect, useMemo } from "react";
import {
  Package,
  ScanLine,
  Plus,
  X,
  Trash2,
  Check,
  AlertTriangle,
  ChevronRight,
  ChevronLeft,
  FileText,
  Calendar,
  Boxes,
  ClipboardCheck,
  Loader2,
  CameraOff,
  Search,
  MessageSquare,
  Camera,
  Share2,
  Bell,
} from "lucide-react";
import { storage } from "./lib/storage";
import { checkScannerPermission, requestScannerPermission, scanBarcode } from "./lib/scanner";
import { parseChaveNFe, formatCNPJ } from "./lib/nfe";
import { fotografarListaDeProdutos, reconhecerTexto, extrairCandidatos } from "./lib/ocr";
import { compartilharRelatorio } from "./lib/share";
import { getNotificationStatus, requestNotificationPermission, fireLocalAlert } from "./lib/notifications";

// ---------- Constantes ----------
const COLORS = {
  bg: "#0B1220",
  card: "#121B2E",
  ink: "#1A2740",
  border: "rgba(255,255,255,0.08)",
  text: "#EAF0FB",
  sub: "#8CA0C4",
  brand: "#4C9DFF",
  ok: "#3ECF8E",
  okBg: "rgba(62,207,142,0.12)",
  warn: "#F5B942",
  warnBg: "rgba(245,185,66,0.12)",
  bad: "#F0556B",
  badBg: "rgba(240,85,107,0.12)",
};

const UNIDADES = [
  { key: "un", label: "Unidade" },
  { key: "cx", label: "Caixa" },
  { key: "pct", label: "Pacote" },
  { key: "kg", label: "Quilo (kg)" },
];

const AUTH_KEY = "conf_auth";
const CONFERENCIAS_KEY = "conf_lista";
const FORNECEDORES_KEY = "conf_fornecedores";
const NOTIF_KEY = "conf_notificados";

function isValidCNPJ(digits) {
  return digits.length === 14;
}
function formatCNPJInput(v) {
  const d = v.replace(/\D/g, "").slice(0, 14);
  let out = d;
  if (d.length > 2) out = d.slice(0, 2) + "." + d.slice(2);
  if (d.length > 5) out = out.slice(0, 6) + "." + out.slice(6);
  if (d.length > 8) out = out.slice(0, 10) + "/" + out.slice(10);
  if (d.length > 12) out = out.slice(0, 15) + "-" + out.slice(15);
  return out;
}
function todayISO() {
  // Usa a data local do aparelho, não UTC — toISOString() sozinho adianta
  // o dia à noite pra quem está em fuso atrás de UTC (ex: Brasil), porque
  // converte pra UTC antes de cortar a data.
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function formatDateBR(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
// Nome do produto quando veio da foto (OCR), ou o código de barras quando
// veio do scanner/digitação manual — o que tiver disponível pra identificar
// o item nas telas.
function identificador(item) {
  return item.nome || item.codigoBarras || "Produto sem identificação";
}
function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
function diasDesde(iso) {
  if (!iso) return Infinity;
  const ms = new Date(todayISO()) - new Date(iso);
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}
// Quantos dias faltam pra vencer (negativo se já venceu).
function diasRestantes(iso) {
  if (!iso) return Infinity;
  const ms = new Date(iso) - new Date(todayISO());
  return Math.round(ms / (1000 * 60 * 60 * 24));
}
// Segunda-feira da semana daquela data, em ISO — usado pra agrupar o
// histórico por semana.
function inicioDaSemana(iso) {
  const d = new Date(iso + "T00:00:00");
  const diaSemana = d.getDay(); // 0 = domingo
  const offset = diaSemana === 0 ? -6 : 1 - diaSemana;
  d.setDate(d.getDate() + offset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function formatRangeSemanaBR(inicioIso) {
  const inicio = new Date(inicioIso + "T00:00:00");
  const fim = new Date(inicio);
  fim.setDate(fim.getDate() + 6);
  const fmt = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  return `Semana de ${fmt(inicio)} a ${fmt(fim)}`;
}

// ---------- Componentes pequenos ----------
function Modal({ title, icon: Icon, onClose, children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ background: "rgba(0,0,0,0.6)" }}
    >
      <div
        className="w-full max-w-[430px] max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5"
        style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2" style={{ color: COLORS.text }}>
            {Icon && <Icon size={20} style={{ color: COLORS.brand }} />}
            <h2 className="text-base font-semibold">{title}</h2>
          </div>
          <button onClick={onClose} style={{ color: COLORS.sub }}>
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div className="mb-3">
      <label className="block text-xs mb-1" style={{ color: COLORS.sub }}>
        {label}
      </label>
      {children}
    </div>
  );
}

const inputStyle = {
  background: COLORS.ink,
  border: `1px solid ${COLORS.border}`,
  color: COLORS.text,
};

function TextInput(props) {
  return (
    <input
      {...props}
      className={"w-full px-3 py-2.5 rounded-xl text-sm outline-none " + (props.className || "")}
      style={{ ...inputStyle, ...(props.style || {}) }}
    />
  );
}

function SelectPills({ options, value, onChange }) {
  return (
    <div className="flex gap-2 flex-wrap">
      {options.map((opt) => (
        <button
          key={opt.key}
          type="button"
          onClick={() => onChange(opt.key)}
          className="px-3 py-2 rounded-full text-xs font-medium"
          style={
            value === opt.key
              ? { background: COLORS.brand, color: "#06121F" }
              : { background: COLORS.ink, color: COLORS.sub, border: `1px solid ${COLORS.border}` }
          }
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function PrimaryButton({ children, onClick, disabled, style }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-full py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
      style={{
        background: disabled ? "rgba(76,157,255,0.35)" : COLORS.brand,
        color: "#06121F",
        ...style,
      }}
    >
      {children}
    </button>
  );
}

// ---------- Scanner de código de barras (reaproveitado do ValidaJá) ----------
function useBarcodeScanner() {
  const [state, setState] = useState("idle"); // idle | scanning | denied | error
  async function scan() {
    setState("scanning");
    try {
      let perm = await checkScannerPermission();
      if (perm !== "granted") perm = await requestScannerPermission();
      if (perm !== "granted") {
        setState("denied");
        return null;
      }
      const value = await scanBarcode();
      setState("idle");
      return value || null;
    } catch {
      setState("error");
      return null;
    }
  }
  return { state, scan, reset: () => setState("idle") };
}

function ScanButton({ label, onResult }) {
  const { state, scan } = useBarcodeScanner();
  return (
    <div>
      <button
        onClick={async () => {
          const value = await scan();
          if (value) onResult(value);
        }}
        className="w-full py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
        style={{ background: COLORS.ink, border: `1px solid ${COLORS.border}`, color: COLORS.brand }}
      >
        {state === "scanning" ? <Loader2 size={18} className="animate-spin" /> : <ScanLine size={18} />}
        {state === "scanning" ? "Abrindo câmera…" : label}
      </button>
      {state === "denied" && (
        <p className="text-xs mt-2 flex items-center gap-1" style={{ color: COLORS.bad }}>
          <CameraOff size={14} /> Permissão de câmera negada. Libere em Config. do celular.
        </p>
      )}
      {state === "error" && (
        <p className="text-xs mt-2" style={{ color: COLORS.bad }}>
          Não deu pra abrir a câmera. Tenta de novo.
        </p>
      )}
    </div>
  );
}

// ---------- Login ----------
function LoginScreen({ onLogin }) {
  const [cnpj, setCnpj] = useState(formatCNPJInput("31512020000175"));
  const [senha, setSenha] = useState("123456");
  const [erro, setErro] = useState("");

  useEffect(() => {
    storage
      .get(AUTH_KEY)
      .then((res) => {
        if (!res) return;
        const saved = JSON.parse(res.value);
        if (saved?.cnpj) setCnpj(formatCNPJInput(saved.cnpj));
      })
      .catch(() => {});
  }, []);

  function submit(e) {
    e.preventDefault();
    setErro("");
    const digits = cnpj.replace(/\D/g, "");
    if (!isValidCNPJ(digits)) {
      setErro("CNPJ inválido. Confira os números digitados.");
      return;
    }
    if (senha.length < 6) {
      setErro("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    storage.set(AUTH_KEY, JSON.stringify({ cnpj: digits })).catch(() => {});
    onLogin(digits);
  }

  return (
    <div className="flex-1 flex flex-col justify-center px-6">
      <div className="mb-8 text-center">
        <div
          className="w-16 h-16 rounded-2xl mx-auto mb-4 flex items-center justify-center"
          style={{ background: COLORS.brand }}
        >
          <ClipboardCheck size={30} color="#06121F" />
        </div>
        <h1 className="text-xl font-bold" style={{ color: COLORS.text }}>
          Conferência de Mercadorias
        </h1>
        <p className="text-sm mt-1" style={{ color: COLORS.sub }}>
          Bipa a nota, confere o que chegou.
        </p>
      </div>
      <form onSubmit={submit}>
        <Field label="CNPJ do seu mercado">
          <TextInput
            value={cnpj}
            onChange={(e) => setCnpj(formatCNPJInput(e.target.value))}
            placeholder="00.000.000/0000-00"
            inputMode="numeric"
          />
        </Field>
        <Field label="Senha">
          <TextInput
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            placeholder="••••••••"
          />
        </Field>
        {erro && (
          <p className="text-xs mb-3" style={{ color: COLORS.bad }}>
            {erro}
          </p>
        )}
        <PrimaryButton onClick={submit}>Entrar</PrimaryButton>
      </form>
    </div>
  );
}

// ---------- Header simples ----------
function TopBar({ title, onBack }) {
  return (
    <div className="flex items-center gap-2 px-5 pt-5 pb-3">
      {onBack && (
        <button onClick={onBack} style={{ color: COLORS.sub }}>
          <ChevronLeft size={22} />
        </button>
      )}
      <h1 className="text-lg font-bold" style={{ color: COLORS.text }}>
        {title}
      </h1>
    </div>
  );
}

// ---------- Barra de abas (Conferências / Histórico) ----------
function TabBar({ aba, onChange }) {
  return (
    <div
      className="flex px-5 pt-2 pb-1 gap-1"
      style={{ borderBottom: `1px solid ${COLORS.border}` }}
    >
      {[
        { key: "conferencias", label: "Conferências", Icon: ClipboardCheck },
        { key: "historico", label: "Histórico", Icon: Calendar },
      ].map(({ key, label, Icon }) => (
        <button
          key={key}
          onClick={() => onChange(key)}
          className="flex-1 flex items-center justify-center gap-1.5 pb-2.5 text-xs font-semibold"
          style={{
            color: aba === key ? COLORS.brand : COLORS.sub,
            borderBottom: aba === key ? `2px solid ${COLORS.brand}` : "2px solid transparent",
          }}
        >
          <Icon size={14} />
          {label}
        </button>
      ))}
    </div>
  );
}

// ---------- Tela: Início (lista de conferências) ----------
function HomeScreen({ conferencias, onNew, onOpen, aba, onChangeAba, notifStatus, onAtivarNotificacoes }) {
  const [busca, setBusca] = useState("");

  // Só fica aqui o que está em andamento, ou o que foi finalizado há
  // menos de 7 dias — passado isso, a conferência só aparece no Histórico.
  const visiveis = useMemo(
    () => conferencias.filter((c) => !c.finalizada || diasDesde(c.dataFinalizacao) <= 7),
    [conferencias]
  );

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return visiveis;
    const qDigits = q.replace(/\D/g, "");
    return visiveis.filter((c) => {
      const nome = (c.fornecedorNome || "").toLowerCase();
      const cnpj = (c.cnpjFornecedor || "").replace(/\D/g, "");
      return nome.includes(q) || (qDigits && cnpj.includes(qDigits));
    });
  }, [visiveis, busca]);

  return (
    <div className="flex-1 flex flex-col">
      <TopBar title="Conferências" />
      <TabBar aba={aba} onChange={onChangeAba} />
      {notifStatus !== "granted" && notifStatus !== "unsupported" && (
        <div className="px-5 mt-3">
          <button
            onClick={onAtivarNotificacoes}
            className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left"
            style={{ background: COLORS.warnBg, border: `1px solid ${COLORS.warn}` }}
          >
            <Bell size={18} style={{ color: COLORS.warn, flexShrink: 0 }} />
            <span className="text-xs" style={{ color: COLORS.text }}>
              {notifStatus === "denied"
                ? "Notificações bloqueadas — ative nos Ajustes do celular pra ser avisado sobre validades vencendo."
                : "Receba um aviso no celular quando um produto conferido estiver a 30, 10 ou 1 dia do vencimento."}
            </span>
          </button>
        </div>
      )}
      <div className="px-5 mb-3 mt-3">
        <div
          className="flex items-center gap-2 px-3 py-2.5 rounded-xl"
          style={{ background: COLORS.ink, border: `1px solid ${COLORS.border}` }}
        >
          <Search size={16} style={{ color: COLORS.sub }} />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por empresa ou CNPJ"
            className="flex-1 bg-transparent outline-none text-sm"
            style={{ color: COLORS.text }}
          />
          {busca && (
            <button onClick={() => setBusca("")} style={{ color: COLORS.sub }}>
              <X size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="px-5 flex-1 overflow-y-auto pb-24">
        {visiveis.length === 0 && (
          <div className="text-center mt-16" style={{ color: COLORS.sub }}>
            <Boxes size={40} className="mx-auto mb-3 opacity-50" />
            <p className="text-sm">Nenhuma conferência ainda.</p>
            <p className="text-xs mt-1">Toque em "Nova conferência" pra começar.</p>
          </div>
        )}
        {visiveis.length > 0 && filtradas.length === 0 && (
          <div className="text-center mt-16" style={{ color: COLORS.sub }}>
            <Search size={40} className="mx-auto mb-3 opacity-50" />
            <p className="text-sm">Nada encontrado pra "{busca}".</p>
          </div>
        )}
        <div className="flex flex-col gap-3">
          {filtradas
            .slice()
            .reverse()
            .map((c) => {
              const divergentes = c.itens.filter((i) => i.conferido && i.status !== "ok").length;
              return (
                <button
                  key={c.id}
                  onClick={() => onOpen(c.id, "home")}
                  className="text-left p-4 rounded-2xl"
                  style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold" style={{ color: COLORS.text }}>
                      {c.fornecedorNome || "Fornecedor não identificado"}
                    </span>
                    <ChevronRight size={16} style={{ color: COLORS.sub }} />
                  </div>
                  <p className="text-xs" style={{ color: COLORS.sub }}>
                    Nota nº {c.numeroNota || "—"} · {formatDateBR(c.dataConferencia)} · {c.itens.length}{" "}
                    {c.itens.length === 1 ? "item" : "itens"}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <span
                      className="text-xs px-2 py-0.5 rounded-full font-medium"
                      style={
                        divergentes === 0
                          ? { background: COLORS.okBg, color: COLORS.ok }
                          : { background: COLORS.badBg, color: COLORS.bad }
                      }
                    >
                      {divergentes === 0 ? "Tudo conferido" : `${divergentes} divergência(s)`}
                    </span>
                    {!c.finalizada && (
                      <span
                        className="text-xs px-2 py-0.5 rounded-full font-medium"
                        style={{ background: COLORS.warnBg, color: COLORS.warn }}
                      >
                        Em andamento
                      </span>
                    )}
                  </div>
                  {c.observacao && (
                    <p
                      className="text-[11px] mt-2 pt-2 flex items-start gap-1"
                      style={{ color: COLORS.brand, borderTop: `1px solid ${COLORS.border}` }}
                    >
                      <MessageSquare size={12} style={{ marginTop: 1, flexShrink: 0 }} />
                      {c.observacao}
                    </p>
                  )}
                </button>
              );
            })}
        </div>
      </div>
      <div className="px-5 pb-6 pt-3" style={{ background: `linear-gradient(transparent, ${COLORS.bg} 30%)` }}>
        <PrimaryButton onClick={onNew}>
          <Plus size={18} /> Nova conferência
        </PrimaryButton>
      </div>
    </div>
  );
}

// ---------- Tela: Histórico (conferências finalizadas, agrupadas por semana) ----------
function HistoricoScreen({ conferencias, onOpen, aba, onChangeAba }) {
  const grupos = useMemo(() => {
    const finalizadas = conferencias.filter((c) => c.finalizada && c.dataFinalizacao);
    const porSemana = {};
    finalizadas.forEach((c) => {
      const chave = inicioDaSemana(c.dataFinalizacao);
      if (!porSemana[chave]) porSemana[chave] = [];
      porSemana[chave].push(c);
    });
    return Object.entries(porSemana)
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([inicioSemana, itens]) => ({
        inicioSemana,
        itens: itens.sort((a, b) => (a.dataFinalizacao < b.dataFinalizacao ? 1 : -1)),
      }));
  }, [conferencias]);

  return (
    <div className="flex-1 flex flex-col">
      <TopBar title="Histórico" />
      <TabBar aba={aba} onChange={onChangeAba} />
      <div className="px-5 flex-1 overflow-y-auto pb-6 mt-3">
        {grupos.length === 0 && (
          <div className="text-center mt-16" style={{ color: COLORS.sub }}>
            <Calendar size={40} className="mx-auto mb-3 opacity-50" />
            <p className="text-sm">Nada no histórico ainda.</p>
            <p className="text-xs mt-1">Conferências finalizadas há mais de 7 dias aparecem aqui.</p>
          </div>
        )}
        {grupos.map((grupo) => (
          <div key={grupo.inicioSemana} className="mb-5">
            <p className="text-xs font-semibold mb-2" style={{ color: COLORS.sub }}>
              {formatRangeSemanaBR(grupo.inicioSemana)}
            </p>
            <div className="flex flex-col gap-2">
              {grupo.itens.map((c) => {
                const divergentes = c.itens.filter((i) => i.conferido && i.status !== "ok").length;
                return (
                  <button
                    key={c.id}
                    onClick={() => onOpen(c.id, "historico")}
                    className="text-left p-4 rounded-2xl"
                    style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm font-semibold" style={{ color: COLORS.text }}>
                        {c.fornecedorNome || "Fornecedor não identificado"}
                      </span>
                      <ChevronRight size={16} style={{ color: COLORS.sub }} />
                    </div>
                    <p className="text-xs" style={{ color: COLORS.sub }}>
                      Nota nº {c.numeroNota || "—"} · Conferida em {formatDateBR(c.dataFinalizacao)}
                    </p>
                    <div className="mt-2">
                      <span
                        className="text-xs px-2 py-0.5 rounded-full font-medium"
                        style={
                          divergentes === 0
                            ? { background: COLORS.okBg, color: COLORS.ok }
                            : { background: COLORS.badBg, color: COLORS.bad }
                        }
                      >
                        {divergentes === 0 ? "Tudo conferido" : `${divergentes} divergência(s)`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Tela: Bipar nota fiscal (passo 1 da nova conferência) ----------
function BiparNotaScreen({ onBack, onParsed }) {
  const [manual, setManual] = useState(false);
  const [chave, setChave] = useState("");
  const [erro, setErro] = useState("");

  function handleResult(codigo) {
    processar(codigo);
  }

  function processar(codigo) {
    const parsed = parseChaveNFe(codigo);
    if (!parsed) {
      setErro("Não reconheci esse código como uma chave de NF-e (precisa ter 44 números). Confira e tente de novo, ou digite manualmente.");
      return;
    }
    setErro("");
    onParsed(parsed);
  }

  return (
    <div className="flex-1 flex flex-col">
      <TopBar title="Nova conferência" onBack={onBack} />
      <div className="px-5 flex-1 flex flex-col">
        <div
          className="rounded-2xl p-4 mb-4"
          style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
        >
          <div className="flex items-center gap-2 mb-1">
            <FileText size={18} style={{ color: COLORS.brand }} />
            <span className="text-sm font-semibold" style={{ color: COLORS.text }}>
              Bipe o código de barras do DANFE
            </span>
          </div>
          <p className="text-xs" style={{ color: COLORS.sub }}>
            É a barra que fica embaixo da nota impressa. Ela já traz o CNPJ do fornecedor, o número
            e a data da nota — sem precisar digitar nada disso.
          </p>
        </div>

        {!manual && (
          <>
            <ScanButton label="Escanear código de barras da nota" onResult={handleResult} />
            <button
              onClick={() => setManual(true)}
              className="text-xs mt-4 text-center underline"
              style={{ color: COLORS.sub }}
            >
              Não deu pra escanear? Digitar os 44 números manualmente
            </button>
          </>
        )}

        {manual && (
          <div className="mt-2">
            <Field label="Chave de acesso da nota (44 números, sem espaço)">
              <TextInput
                value={chave}
                onChange={(e) => setChave(e.target.value.replace(/\D/g, "").slice(0, 44))}
                placeholder="00000000000000000000000000000000000000000000"
                inputMode="numeric"
              />
              <p className="text-[11px] mt-1" style={{ color: COLORS.sub }}>
                {chave.length}/44 dígitos
              </p>
            </Field>
            <PrimaryButton disabled={chave.length !== 44} onClick={() => processar(chave)}>
              Continuar
            </PrimaryButton>
            <button
              onClick={() => setManual(false)}
              className="text-xs mt-4 text-center underline w-full"
              style={{ color: COLORS.sub }}
            >
              Voltar pra escanear
            </button>
          </div>
        )}

        {erro && (
          <p className="text-xs mt-4" style={{ color: COLORS.bad }}>
            {erro}
          </p>
        )}
      </div>
    </div>
  );
}

// ---------- Tela: Confirmar fornecedor (passo 2) ----------
function DetalheLinha({ label, value, mono }) {
  return (
    <div className="flex items-center justify-between py-1.5" style={{ borderBottom: `1px solid ${COLORS.border}` }}>
      <span className="text-xs" style={{ color: COLORS.sub }}>
        {label}
      </span>
      <span
        className={"text-xs font-semibold text-right " + (mono ? "font-mono" : "")}
        style={{ color: COLORS.text, maxWidth: "60%" }}
      >
        {value}
      </span>
    </div>
  );
}

function ConfirmarFornecedorScreen({ parsed, fornecedores, onBack, onConfirm }) {
  const cnpjFornecedor = parsed.cnpjEmitente;
  const conhecido = fornecedores[cnpjFornecedor];
  const [nome, setNome] = useState(conhecido || "");

  return (
    <div className="flex-1 flex flex-col overflow-y-auto">
      <TopBar title="Dados da nota" onBack={onBack} />
      <div className="px-5 flex-1 flex flex-col pb-6">
        <div
          className="rounded-2xl p-4 mb-3"
          style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
        >
          <div className="flex items-center gap-2 mb-2">
            <FileText size={16} style={{ color: COLORS.brand }} />
            <span className="text-xs font-semibold" style={{ color: COLORS.text }}>
              Tudo que foi lido do código de barras
            </span>
          </div>
          <DetalheLinha label="CNPJ do fornecedor" value={formatCNPJ(cnpjFornecedor)} />
          <DetalheLinha label="Nota nº" value={parsed.numeroNota} />
          <DetalheLinha label="Série" value={parsed.serie} />
          <DetalheLinha label="Modelo" value={parsed.modeloLabel} />
          <DetalheLinha label="Emissão" value={`${String(parsed.mesEmissao).padStart(2, "0")}/${parsed.anoEmissao}`} />
          {parsed.uf && <DetalheLinha label="UF do emitente" value={parsed.uf} />}
          <DetalheLinha label="Tipo de emissão" value={parsed.tipoEmissaoLabel} />
          <DetalheLinha label="Código numérico" value={parsed.codigoNumerico} mono />
          <div className="flex items-center justify-between py-1.5">
            <span className="text-xs" style={{ color: COLORS.sub }}>
              Dígito verificador
            </span>
            <span className="text-xs font-semibold" style={{ color: COLORS.text }}>
              {parsed.digitoVerificador}
            </span>
          </div>
          <div className="mt-2 pt-2" style={{ borderTop: `1px solid ${COLORS.border}` }}>
            <span className="text-[10px] block mb-1" style={{ color: COLORS.sub }}>
              Chave de acesso completa
            </span>
            <span className="text-[11px] font-mono break-all" style={{ color: COLORS.text }}>
              {parsed.chaveFormatada}
            </span>
          </div>
        </div>

        <Field label={conhecido ? "Nome do fornecedor (já cadastrado)" : "Nome do fornecedor (primeira vez, digite)"}>
          <TextInput value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Distribuidora ABC Ltda" />
        </Field>

        <div className="flex-1" />
        <PrimaryButton disabled={!nome.trim()} onClick={() => onConfirm(nome.trim())}>
          Começar a conferir os itens
        </PrimaryButton>
      </div>
    </div>
  );
}

// ---------- Tela: Adicionar item (passo 3, em loop) ----------
const STATUS_INFO = {
  ok: { label: "Bateu certinho", color: COLORS.ok, bg: COLORS.okBg, Icon: Check },
  falta: { label: "Veio a menos", color: COLORS.bad, bg: COLORS.badBg, Icon: AlertTriangle },
  sobra: { label: "Veio a mais", color: COLORS.warn, bg: COLORS.warnBg, Icon: AlertTriangle },
  pendente: { label: "Sem comparação", color: COLORS.sub, bg: "rgba(140,160,196,0.12)", Icon: AlertTriangle },
};

// Interpreta um número digitado no formato brasileiro (vírgula como casa
// decimal) OU no formato com ponto — os campos de quantidade aceitam os
// dois. parseFloat sozinho lê só até a vírgula e corta a parte decimal
// (parseFloat("2,5") vira 2), então é importante trocar por ponto antes.
function parseQtd(valor) {
  if (valor === "" || valor == null) return NaN;
  return parseFloat(String(valor).replace(",", "."));
}

function computeStatus(item) {
  const esperado = parseQtd(item.qtdEsperada);
  const recebido = parseQtd(item.qtdRecebida);
  if (isNaN(esperado) || isNaN(recebido)) return "pendente";
  if (esperado === recebido) return "ok";
  return recebido < esperado ? "falta" : "sobra";
}

// ---------- Tela: Cadastrar itens da nota (passo 3 — a lista, na ordem da nota) ----------
function CadastrarItensScreen({ onBack, onSave, onSomarQuantidade, onExcluirItem, onContinuar, itens, onFotoReconhecida }) {
  const [codigo, setCodigo] = useState("");
  const [unidade, setUnidade] = useState("un");
  const [qtdEsperada, setQtdEsperada] = useState("");
  const [erro, setErro] = useState("");
  const [processandoOcr, setProcessandoOcr] = useState(false);

  function handleScan(value) {
    setCodigo(value);
  }

  async function fotografar() {
    setErro("");
    setProcessandoOcr(true);
    try {
      const caminho = await fotografarListaDeProdutos();
      if (!caminho) {
        setProcessandoOcr(false);
        return; // pessoa cancelou a câmera
      }
      const linhas = await reconhecerTexto(caminho);
      const candidatos = extrairCandidatos(linhas);
      setProcessandoOcr(false);
      if (candidatos.length === 0) {
        setErro("Não consegui identificar produtos nessa foto. Tenta tirar de novo, mais de perto e com boa luz, ou cadastre manualmente.");
        return;
      }
      onFotoReconhecida(candidatos);
    } catch {
      setProcessandoOcr(false);
      setErro("Não consegui usar a câmera ou ler a foto. Tenta de novo.");
    }
  }

  const [confirmandoDuplicado, setConfirmandoDuplicado] = useState(null); // item existente, se o código já estiver na lista

  function adicionar() {
    setErro("");
    if (!codigo.trim()) {
      setErro("Escaneie ou digite o código de barras do produto.");
      return;
    }
    if (qtdEsperada === "") {
      setErro("Informe a quantidade que está escrita na nota.");
      return;
    }
    const existente = itens.find((i) => i.codigoBarras === codigo.trim());
    if (existente) {
      setConfirmandoDuplicado(existente);
      return;
    }
    confirmarAdicao();
  }

  function confirmarAdicao() {
    onSave({
      id: uid(),
      codigoBarras: codigo.trim(),
      unidade,
      qtdEsperada,
      conferido: false,
    });
    setCodigo("");
    setQtdEsperada("");
    setConfirmandoDuplicado(null);
  }

  function somarNoExistente() {
    const soma = (parseQtd(confirmandoDuplicado.qtdEsperada) || 0) + (parseQtd(qtdEsperada) || 0);
    const novaQtd = Math.round(soma * 1000) / 1000; // evita erro de arredondamento tipo 4.300000000000001
    onSomarQuantidade(confirmandoDuplicado.id, String(novaQtd));
    setCodigo("");
    setQtdEsperada("");
    setConfirmandoDuplicado(null);
  }

  return (
    <div className="flex-1 flex flex-col">
      <TopBar title={`Lista da nota (${itens.length})`} onBack={onBack} />
      <p className="px-5 text-[11px] -mt-2 mb-3" style={{ color: COLORS.sub }}>
        Cadastre os produtos na mesma ordem em que aparecem na nota impressa — depois você confere um por
        um, físicamente, na etapa seguinte.
      </p>
      <div className="px-5 flex-1 overflow-y-auto pb-6">
        <button
          onClick={fotografar}
          disabled={processandoOcr}
          className="w-full py-3 mb-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
          style={{ background: COLORS.okBg, border: `1px solid ${COLORS.ok}`, color: COLORS.ok }}
        >
          {processandoOcr ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <Camera size={18} />
          )}
          {processandoOcr ? "Lendo a foto…" : "Fotografar lista de produtos (beta)"}
        </button>
        <p className="text-[10px] -mt-3 mb-4" style={{ color: COLORS.sub }}>
          Tenta preencher a lista sozinho a partir da foto — sempre revise antes de confirmar, a leitura
          automática pode errar.
        </p>

        <Field label="Ou cadastre um por um — código de barras do produto">
          <TextInput value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Bipe ou digite" />
          <div className="mt-2">
            <ScanButton label="Escanear produto" onResult={handleScan} />
          </div>
        </Field>

        <Field label="Unidade de contagem">
          <SelectPills options={UNIDADES} value={unidade} onChange={setUnidade} />
        </Field>

        <Field label="Qtd. na nota (esperada)">
          <TextInput
            value={qtdEsperada}
            onChange={(e) => setQtdEsperada(e.target.value.replace(/[^0-9.,]/g, ""))}
            placeholder="0"
            inputMode="decimal"
          />
        </Field>

        {erro && (
          <p className="text-xs mb-3" style={{ color: COLORS.bad }}>
            {erro}
          </p>
        )}

        <PrimaryButton onClick={adicionar}>
          <Plus size={18} /> Adicionar à lista
        </PrimaryButton>

        {itens.length > 0 && (
          <button
            onClick={onContinuar}
            className="w-full py-3 mt-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
            style={{ background: COLORS.ink, border: `1px solid ${COLORS.border}`, color: COLORS.text }}
          >
            <ClipboardCheck size={16} /> Concluir lista e iniciar conferência física
          </button>
        )}

        {itens.length > 0 && (
          <div className="mt-6">
            <p className="text-xs font-semibold mb-2" style={{ color: COLORS.sub }}>
              Produtos na lista, na ordem da nota ({itens.length})
            </p>
            <div className="flex flex-col gap-2">
              {itens.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-3 rounded-2xl flex items-center gap-3"
                  style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
                >
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                    style={{ background: COLORS.ink, color: COLORS.sub }}
                  >
                    {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className={"text-xs " + (item.nome ? "" : "font-mono")} style={{ color: COLORS.text }}>
                      {identificador(item)}
                    </p>
                    <p className="text-[11px] mt-0.5" style={{ color: COLORS.sub }}>
                      Esperado: {item.qtdEsperada} {item.unidade}
                    </p>
                  </div>
                  <button onClick={() => onExcluirItem(item.id)} style={{ color: COLORS.sub }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {confirmandoDuplicado && (
        <Modal title="Código já está na lista" icon={AlertTriangle} onClose={() => setConfirmandoDuplicado(null)}>
          <p className="text-xs mb-1" style={{ color: COLORS.text }}>
            O código <span className="font-mono">{confirmandoDuplicado.codigoBarras}</span> já foi cadastrado
            com {confirmandoDuplicado.qtdEsperada} {confirmandoDuplicado.unidade} esperado.
          </p>
          <p className="text-xs mb-4" style={{ color: COLORS.sub }}>
            É o mesmo produto de novo (bipou duas vezes por engano) ou é intencional, tipo um lote diferente
            na mesma nota?
          </p>
          <div className="flex flex-col gap-2">
            <PrimaryButton onClick={somarNoExistente}>
              Somar as quantidades (
              {Math.round(((parseQtd(confirmandoDuplicado.qtdEsperada) || 0) + (parseQtd(qtdEsperada) || 0)) * 1000) / 1000}{" "}
              {confirmandoDuplicado.unidade} no total)
            </PrimaryButton>
            <button
              onClick={confirmarAdicao}
              className="w-full py-3 rounded-xl font-semibold text-sm"
              style={{ background: COLORS.ink, border: `1px solid ${COLORS.border}`, color: COLORS.text }}
            >
              Não, é outro lote — adicionar como linha separada
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---------- Tela: Revisar o que o OCR leu da foto ----------
function RevisarOcrScreen({ candidatos, onCancelar, onConfirmar }) {
  const [itens, setItens] = useState(candidatos);

  function atualizar(id, campo, valor) {
    setItens((prev) => prev.map((it) => (it.id === id ? { ...it, [campo]: valor } : it)));
  }
  function remover(id) {
    setItens((prev) => prev.filter((it) => it.id !== id));
  }

  return (
    <div className="flex-1 flex flex-col">
      <TopBar title={`Revisar leitura (${itens.length})`} onBack={onCancelar} />
      <p className="px-5 text-[11px] -mt-2 mb-3" style={{ color: COLORS.sub }}>
        Confira cada linha antes de confirmar — a leitura automática pode ter errado algum número. Toque nos
        campos pra corrigir, ou exclua o que não for um produto de verdade.
      </p>
      <div className="px-5 flex-1 overflow-y-auto pb-6">
        {itens.length === 0 && (
          <p className="text-sm text-center mt-10" style={{ color: COLORS.sub }}>
            Nenhum item restante. Volte e tire a foto de novo, ou cadastre manualmente.
          </p>
        )}
        <div className="flex flex-col gap-3">
          {itens.map((item) => (
            <div
              key={item.id}
              className="p-3 rounded-2xl"
              style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
            >
              {item.linhaOriginal && (
                <p className="text-[10px] mb-2 italic" style={{ color: COLORS.sub }}>
                  Linha lida: "{item.linhaOriginal}"
                </p>
              )}
              <div className="flex gap-2 mb-2">
                <div className="flex-1">
                  <label className="block text-[10px] mb-1" style={{ color: COLORS.sub }}>
                    Nome do produto
                  </label>
                  <TextInput
                    value={item.nome}
                    onChange={(e) => atualizar(item.id, "nome", e.target.value)}
                  />
                </div>
                <div style={{ width: 90 }}>
                  <label className="block text-[10px] mb-1" style={{ color: COLORS.sub }}>
                    Qtd.
                  </label>
                  <TextInput
                    value={item.qtdEsperada}
                    onChange={(e) => atualizar(item.id, "qtdEsperada", e.target.value.replace(/[^0-9.,]/g, ""))}
                    inputMode="decimal"
                  />
                </div>
              </div>
              <SelectPills
                options={UNIDADES}
                value={item.unidade}
                onChange={(v) => atualizar(item.id, "unidade", v)}
              />
              <button
                onClick={() => remover(item.id)}
                className="mt-2 text-[11px] flex items-center gap-1"
                style={{ color: COLORS.bad }}
              >
                <Trash2 size={12} /> Não é um produto, remover
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="px-5 pb-6 pt-3">
        <PrimaryButton disabled={itens.length === 0} onClick={() => onConfirmar(itens)}>
          Confirmar e adicionar {itens.length > 0 ? `${itens.length} ` : ""}à lista
        </PrimaryButton>
      </div>
    </div>
  );
}

// ---------- Tela: Conferência física (passo 4 — toca no produto, preenche o que chegou) ----------
function ConferirItensScreen({
  onBack,
  onIrParaLista,
  itens,
  onSalvarConferenciaItem,
  onExcluirItem,
  onFinalizar,
  observacao,
  onSalvarObservacao,
}) {
  const [itemAtivo, setItemAtivo] = useState(null); // item sendo conferido agora (abre o modal)
  const [qtdRecebida, setQtdRecebida] = useState("");
  const [lote, setLote] = useState("");
  const [validade, setValidade] = useState("");
  const [mensagemItem, setMensagemItem] = useState("");
  const [erro, setErro] = useState("");
  const [modalObsAberto, setModalObsAberto] = useState(false);
  const [textoObs, setTextoObs] = useState(observacao || "");

  const conferidos = itens.filter((i) => i.conferido).length;

  function abrirItem(item) {
    setItemAtivo(item);
    setQtdRecebida(item.qtdRecebida ?? "");
    setLote(item.lote ?? "");
    setValidade(item.validade ?? "");
    setMensagemItem(item.mensagem ?? "");
    setErro("");
  }

  function salvarItemAtivo() {
    if (qtdRecebida === "") {
      setErro("Informe a quantidade recebida.");
      return;
    }
    if (!lote.trim()) {
      setErro("Informe o lote.");
      return;
    }
    if (!validade) {
      setErro("Informe a data de validade.");
      return;
    }
    onSalvarConferenciaItem(itemAtivo.id, {
      qtdRecebida,
      lote: lote.trim(),
      validade,
      mensagem: mensagemItem.trim(),
    });
    setItemAtivo(null);
  }

  function salvarObservacao() {
    onSalvarObservacao(textoObs.trim());
    setModalObsAberto(false);
  }

  return (
    <div className="flex-1 flex flex-col">
      <TopBar title={`Conferência física (${conferidos}/${itens.length})`} onBack={onBack} />
      <p className="px-5 text-[11px] -mt-2 mb-2" style={{ color: COLORS.sub }}>
        Toque em cada produto da lista pra preencher o que chegou de verdade.
      </p>
      <div className="px-5 mb-2">
        <button onClick={onIrParaLista} className="text-[11px] underline flex items-center gap-1" style={{ color: COLORS.brand }}>
          <Plus size={12} /> Esqueceu algum produto? Voltar pra lista pra adicionar
        </button>
      </div>
      <div className="px-5 mb-3">
        <button
          onClick={() => {
            setTextoObs(observacao || "");
            setModalObsAberto(true);
          }}
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-left"
          style={{ background: COLORS.ink, border: `1px solid ${COLORS.border}` }}
        >
          <MessageSquare size={16} style={{ color: COLORS.brand }} />
          <span className="text-xs flex-1 truncate" style={{ color: observacao ? COLORS.text : COLORS.sub }}>
            {observacao ? observacao : "Adicionar mensagem sobre essa conferência"}
          </span>
        </button>
      </div>

      <div className="px-5 flex-1 overflow-y-auto pb-6">
        <div className="flex flex-col gap-2">
          {itens.map((item) => {
            const info = item.conferido ? STATUS_INFO[item.status] : null;
            return (
              <div key={item.id} className="flex items-stretch gap-2">
                <button
                  onClick={() => abrirItem(item)}
                  className="flex-1 text-left p-3 rounded-2xl flex items-start gap-3"
                  style={{
                    background: COLORS.card,
                    border: `1px solid ${item.conferido ? COLORS.border : COLORS.brand}`,
                  }}
                >
                  <div
                    className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                    style={{ background: item.conferido ? info.color : COLORS.sub }}
                  />
                  <div className="flex-1 min-w-0">
                    <p className={"text-xs " + (item.nome ? "" : "font-mono")} style={{ color: COLORS.text }}>
                      {identificador(item)}
                    </p>
                    {!item.conferido ? (
                      <p className="text-[11px] mt-0.5" style={{ color: COLORS.brand }}>
                        Esperado: {item.qtdEsperada} {item.unidade} · toque pra conferir
                      </p>
                    ) : (
                      <>
                        <p className="text-[11px] mt-0.5" style={{ color: COLORS.sub }}>
                          Lote {item.lote} · Val. {formatDateBR(item.validade)} · {item.qtdRecebida}/
                          {item.qtdEsperada} {item.unidade}
                        </p>
                        <p className="text-[11px] mt-0.5 font-medium" style={{ color: info.color }}>
                          {info.label}
                        </p>
                        {item.mensagem && (
                          <p className="text-[11px] mt-1 flex items-start gap-1" style={{ color: COLORS.brand }}>
                            <MessageSquare size={11} style={{ marginTop: 1, flexShrink: 0 }} />
                            {item.mensagem}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                  <ChevronRight size={16} style={{ color: COLORS.sub, marginTop: 2 }} />
                </button>
                {!item.conferido && (
                  <button
                    onClick={() => onExcluirItem(item.id)}
                    className="px-2 rounded-xl shrink-0"
                    style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, color: COLORS.sub }}
                    title="Remover da lista"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="px-5 pb-6 pt-3">
        <PrimaryButton onClick={onFinalizar}>Finalizar conferência e ver relatório</PrimaryButton>
      </div>

      {modalObsAberto && (
        <Modal title="Mensagem da conferência" icon={MessageSquare} onClose={() => setModalObsAberto(false)}>
          <p className="text-xs mb-3" style={{ color: COLORS.sub }}>
            Uma observação geral sobre essa nota — ex: "chegou com 1h de atraso", "motorista avisou que
            falta reposição". Fica junto com o relatório final.
          </p>
          <textarea
            value={textoObs}
            onChange={(e) => setTextoObs(e.target.value)}
            rows={4}
            className="w-full px-3 py-2.5 rounded-xl text-sm outline-none resize-none"
            style={inputStyle}
            placeholder="Digite aqui…"
          />
          <div className="mt-3">
            <PrimaryButton onClick={salvarObservacao}>Salvar mensagem</PrimaryButton>
          </div>
        </Modal>
      )}

      {itemAtivo && (
        <Modal title="Conferir produto" icon={Package} onClose={() => setItemAtivo(null)}>
          <div className="mb-3 p-3 rounded-xl" style={{ background: COLORS.ink, border: `1px solid ${COLORS.border}` }}>
            <p className={"text-xs " + (itemAtivo.nome ? "" : "font-mono")} style={{ color: COLORS.text }}>
              {identificador(itemAtivo)}
            </p>
            <p className="text-[11px] mt-0.5" style={{ color: COLORS.sub }}>
              Esperado na nota: {itemAtivo.qtdEsperada} {itemAtivo.unidade}
            </p>
          </div>

          <Field label="Qtd. recebida (conferida agora)">
            <TextInput
              value={qtdRecebida}
              onChange={(e) => setQtdRecebida(e.target.value.replace(/[^0-9.,]/g, ""))}
              placeholder="0"
              inputMode="decimal"
              autoFocus
            />
          </Field>
          <Field label="Lote">
            <TextInput value={lote} onChange={(e) => setLote(e.target.value)} placeholder="Ex: L2408A" />
          </Field>
          <Field label="Validade">
            <TextInput type="date" value={validade} onChange={(e) => setValidade(e.target.value)} />
          </Field>
          <Field label="Observação desse produto (opcional)">
            <TextInput
              value={mensagemItem}
              onChange={(e) => setMensagemItem(e.target.value)}
              placeholder="Ex: caixa amassada, embalagem violada…"
            />
          </Field>

          {erro && (
            <p className="text-xs mb-3" style={{ color: COLORS.bad }}>
              {erro}
            </p>
          )}

          <PrimaryButton onClick={salvarItemAtivo}>Salvar conferência do item</PrimaryButton>
        </Modal>
      )}
    </div>
  );
}

// ---------- Tela: Relatório final ----------
function RelatorioScreen({ conferencia, onExcluirItem, onVoltarHome }) {
  const [compartilhando, setCompartilhando] = useState(false);

  async function compartilhar() {
    setCompartilhando(true);
    try {
      await compartilharRelatorio(conferencia, formatDateBR);
    } catch {
      // pessoa cancelou o compartilhamento, ou não tinha nenhum app disponível — sem problema, sem erro pra mostrar
    } finally {
      setCompartilhando(false);
    }
  }

  const resumo = useMemo(() => {
    const r = { ok: 0, falta: 0, sobra: 0, naoConferido: 0 };
    conferencia.itens.forEach((i) => {
      if (!i.conferido) r.naoConferido++;
      else r[i.status]++;
    });
    return r;
  }, [conferencia.itens]);

  return (
    <div className="flex-1 flex flex-col">
      <TopBar title="Relatório da conferência" />
      <div className="px-5 flex-1 overflow-y-auto pb-6">
        <div
          className="rounded-2xl p-4 mb-4"
          style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
        >
          <p className="text-sm font-semibold mb-1" style={{ color: COLORS.text }}>
            {conferencia.fornecedorNome}
          </p>
          <p className="text-xs" style={{ color: COLORS.sub }}>
            Nota nº {conferencia.numeroNota} · {formatDateBR(conferencia.dataConferencia)}
          </p>
          <div className="flex gap-2 mt-3 flex-wrap">
            <span className="text-xs px-2 py-1 rounded-full font-medium" style={{ background: COLORS.okBg, color: COLORS.ok }}>
              {resumo.ok} ok
            </span>
            {resumo.falta > 0 && (
              <span className="text-xs px-2 py-1 rounded-full font-medium" style={{ background: COLORS.badBg, color: COLORS.bad }}>
                {resumo.falta} a menos
              </span>
            )}
            {resumo.sobra > 0 && (
              <span className="text-xs px-2 py-1 rounded-full font-medium" style={{ background: COLORS.warnBg, color: COLORS.warn }}>
                {resumo.sobra} a mais
              </span>
            )}
            {resumo.naoConferido > 0 && (
              <span
                className="text-xs px-2 py-1 rounded-full font-medium"
                style={{ background: "rgba(140,160,196,0.15)", color: COLORS.sub }}
              >
                {resumo.naoConferido} não conferido(s)
              </span>
            )}
          </div>
        </div>

        {conferencia.observacao && (
          <div
            className="rounded-2xl p-3 mb-4 flex items-start gap-2"
            style={{ background: COLORS.ink, border: `1px solid ${COLORS.border}` }}
          >
            <MessageSquare size={14} style={{ color: COLORS.brand, marginTop: 2, flexShrink: 0 }} />
            <p className="text-xs" style={{ color: COLORS.text }}>
              {conferencia.observacao}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {conferencia.itens.map((item) => {
            if (!item.conferido) {
              return (
                <div
                  key={item.id}
                  className="p-3 rounded-2xl flex items-start gap-3"
                  style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    style={{ background: "rgba(140,160,196,0.12)" }}
                  >
                    <AlertTriangle size={16} style={{ color: COLORS.sub }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={"text-xs " + (item.nome ? "" : "font-mono")} style={{ color: COLORS.text }}>
                      {identificador(item)}
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: COLORS.sub }}>
                      Não chegou a ser conferido fisicamente (esperado: {item.qtdEsperada} {item.unidade})
                    </p>
                  </div>
                </div>
              );
            }
            const info = STATUS_INFO[item.status];
            const Icon = info.Icon;
            return (
              <div
                key={item.id}
                className="p-3 rounded-2xl flex items-start gap-3"
                style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
              >
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ background: info.bg }}
                >
                  <Icon size={16} style={{ color: info.color }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className={"text-xs " + (item.nome ? "" : "font-mono")} style={{ color: COLORS.text }}>
                    {identificador(item)}
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: COLORS.sub }}>
                    Lote {item.lote} · Val. {formatDateBR(item.validade)}
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: info.color }}>
                    {info.label}: esperado {item.qtdEsperada} {item.unidade}, recebido {item.qtdRecebida}{" "}
                    {item.unidade}
                  </p>
                  {item.mensagem && (
                    <p className="text-xs mt-1 flex items-start gap-1" style={{ color: COLORS.brand }}>
                      <MessageSquare size={12} style={{ marginTop: 1, flexShrink: 0 }} />
                      {item.mensagem}
                    </p>
                  )}
                </div>
                <button onClick={() => onExcluirItem(item.id)} style={{ color: COLORS.sub }}>
                  <Trash2 size={16} />
                </button>
              </div>
            );
          })}
          {conferencia.itens.length === 0 && (
            <p className="text-sm text-center mt-8" style={{ color: COLORS.sub }}>
              Nenhum item conferido.
            </p>
          )}
        </div>
      </div>
      <div className="px-5 pb-6 pt-3">
        <button
          onClick={compartilhar}
          disabled={compartilhando}
          className="w-full py-3 mb-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
          style={{ background: COLORS.ink, border: `1px solid ${COLORS.border}`, color: COLORS.text }}
        >
          {compartilhando ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />}
          {compartilhando ? "Preparando…" : "Compartilhar relatório"}
        </button>
        <PrimaryButton onClick={onVoltarHome}>Concluir</PrimaryButton>
      </div>
    </div>
  );
}

// ---------- App principal ----------
export default function App() {
  const [cnpjLogado, setCnpjLogado] = useState(null);
  const [loading, setLoading] = useState(true);
  const [conferencias, setConferencias] = useState([]);
  const [fornecedores, setFornecedores] = useState({});

  const [tela, setTela] = useState("home"); // home | biparNota | confirmarFornecedor | cadastrarItens | conferirItens | relatorio
  const [rascunho, setRascunho] = useState(null); // conferência em construção
  const [origemAba, setOrigemAba] = useState("home"); // pra onde "voltar" deve levar: home ou historico
  const [ocrCandidatos, setOcrCandidatos] = useState([]); // itens sugeridos pela foto, aguardando revisão
  const [notifStatus, setNotifStatus] = useState("default");
  const [notifiedKeys, setNotifiedKeys] = useState(new Set());

  useEffect(() => {
    (async () => {
      const auth = await storage.get(AUTH_KEY).catch(() => null);
      if (auth) {
        const saved = JSON.parse(auth.value);
        if (saved?.cnpj) setCnpjLogado(saved.cnpj);
      }
      const listaRes = await storage.get(CONFERENCIAS_KEY).catch(() => null);
      if (listaRes) {
        const todas = JSON.parse(listaRes.value);
        // Limpeza automática: cada conferência some sozinha 1 ano depois da
        // data em que foi feita (não espera virar o ano-calendário). Os
        // fornecedores cadastrados NÃO são afetados, ficam salvos sempre.
        const dentroDoPrazo = todas.filter((c) => diasDesde(c.dataConferencia) <= 365);
        if (dentroDoPrazo.length !== todas.length) {
          storage.set(CONFERENCIAS_KEY, JSON.stringify(dentroDoPrazo)).catch(() => {});
        }
        setConferencias(dentroDoPrazo);
      }
      const fornRes = await storage.get(FORNECEDORES_KEY).catch(() => null);
      if (fornRes) setFornecedores(JSON.parse(fornRes.value));
      const notifRes = await storage.get(NOTIF_KEY).catch(() => null);
      setNotifiedKeys(new Set(notifRes ? JSON.parse(notifRes.value) : []));
      const status = await getNotificationStatus();
      setNotifStatus(status);
      setLoading(false);
    })();
  }, []);

  async function handleAtivarNotificacoes() {
    if (notifStatus === "denied") return; // já bloqueado, só ajustável nos Ajustes do celular
    const perm = await requestNotificationPermission();
    setNotifStatus(perm);
  }

  // Varre os produtos já conferidos (com validade preenchida) em todas as
  // conferências e dispara um alerta local a 30, 10 e 1 dia do vencimento,
  // e quando já vencido — uma única vez por produto+marco.
  useEffect(() => {
    if (loading || notifStatus !== "granted") return;
    (async () => {
      let mudou = false;
      const next = new Set(notifiedKeys);
      for (const c of conferencias) {
        for (const item of c.itens) {
          if (!item.conferido || !item.validade) continue;
          const dias = diasRestantes(item.validade);
          let marco = null;
          if (dias < 0) marco = "vencido";
          else if (dias === 1) marco = "1";
          else if (dias === 10) marco = "10";
          else if (dias === 30) marco = "30";
          if (!marco) continue;
          const key = `${item.id}:${marco}`;
          if (next.has(key)) continue;
          next.add(key);
          mudou = true;
          try {
            await fireLocalAlert(
              key,
              "Conferência de Mercadorias — validade",
              marco === "vencido"
                ? `Produto ${identificador(item)} (lote ${item.lote}) está vencido.`
                : `Produto ${identificador(item)} (lote ${item.lote}) vence em ${marco} dia${marco === "1" ? "" : "s"}.`
            );
          } catch {
            // agendar pode falhar se a permissão foi revogada no meio da sessão; ignora e segue
          }
        }
      }
      if (mudou) {
        setNotifiedKeys(next);
        storage.set(NOTIF_KEY, JSON.stringify(Array.from(next))).catch(() => {});
      }
    })();
  }, [conferencias, notifStatus, loading]);

  function persistFornecedores(next) {
    setFornecedores(next);
    storage.set(FORNECEDORES_KEY, JSON.stringify(next)).catch(() => {});
  }

  function iniciarNovaConferencia() {
    setRascunho(null);
    setOrigemAba("home");
    setTela("biparNota");
  }

  function upsertConferencia(atualizada) {
    setConferencias((prev) => {
      const existe = prev.some((c) => c.id === atualizada.id);
      const next = existe ? prev.map((c) => (c.id === atualizada.id ? atualizada : c)) : [...prev, atualizada];
      storage.set(CONFERENCIAS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }

  function handleParsed(parsed) {
    setRascunho({
      id: uid(),
      notaParsed: parsed, // todos os campos decodificados da chave, pra mostrar na tela seguinte
      chaveNota: parsed.chave,
      cnpjFornecedor: parsed.cnpjEmitente,
      numeroNota: parsed.numeroNota,
      dataEmissaoNota: `${parsed.anoEmissao}-${String(parsed.mesEmissao).padStart(2, "0")}`,
      dataConferencia: todayISO(),
      itens: [],
      observacao: "",
      finalizada: false,
    });
    setTela("confirmarFornecedor");
  }

  function handleConfirmFornecedor(nome) {
    const next = { ...fornecedores, [rascunho.cnpjFornecedor]: nome };
    persistFornecedores(next);
    const atualizada = { ...rascunho, fornecedorNome: nome };
    setRascunho(atualizada);
    // salva já nesse momento — mesmo sem nenhum item ainda, a conferência
    // aparece como "em andamento" e não se perde se o usuário sair agora.
    upsertConferencia(atualizada);
    setTela("cadastrarItens");
  }

  // Passo 1 dos itens: cadastrar o produto na lista, com a quantidade esperada
  // (o que está escrito na nota) — ainda sem lote/validade/recebido.
  function handleAdicionarNaLista(item) {
    setRascunho((r) => {
      const next = { ...r, itens: [...r.itens, item] };
      upsertConferencia(next);
      return next;
    });
  }

  // Quando a pessoa bipa um código que já está na lista e escolhe somar em
  // vez de duplicar a linha.
  function handleSomarQuantidade(id, novaQtdEsperada) {
    setRascunho((r) => {
      const next = {
        ...r,
        itens: r.itens.map((i) => (i.id === id ? { ...i, qtdEsperada: novaQtdEsperada } : i)),
      };
      upsertConferencia(next);
      return next;
    });
  }

  function handleFotoReconhecida(candidatos) {
    setOcrCandidatos(candidatos);
    setTela("revisarOcr");
  }

  function handleConfirmarOcr(itensRevisados) {
    setRascunho((r) => {
      const novos = itensRevisados.map((it) => ({
        id: it.id,
        nome: (it.nome || "").trim(),
        codigoBarras: "",
        unidade: it.unidade,
        qtdEsperada: it.qtdEsperada,
        conferido: false,
      }));
      const next = { ...r, itens: [...r.itens, ...novos] };
      upsertConferencia(next);
      return next;
    });
    setOcrCandidatos([]);
    setTela("cadastrarItens");
  }

  function handleExcluirItem(id) {
    setRascunho((r) => {
      const next = { ...r, itens: r.itens.filter((i) => i.id !== id) };
      upsertConferencia(next);
      return next;
    });
  }

  function handleIniciarConferenciaFisica() {
    setTela("conferirItens");
  }

  // Passo 2 dos itens: a pessoa toca num produto da lista e preenche o que
  // realmente chegou — aí sim dá pra saber se bateu com o esperado.
  function handleSalvarConferenciaItem(id, dados) {
    setRascunho((r) => {
      const next = {
        ...r,
        itens: r.itens.map((i) => {
          if (i.id !== id) return i;
          const atualizado = { ...i, ...dados, conferido: true };
          atualizado.status = computeStatus(atualizado);
          return atualizado;
        }),
      };
      upsertConferencia(next);
      return next;
    });
  }

  function handleFinalizar() {
    const finalizada = { ...rascunho, finalizada: true, dataFinalizacao: todayISO() };
    upsertConferencia(finalizada);
    setRascunho(finalizada);
    setTela("relatorio");
  }

  function handleSalvarObservacao(texto) {
    setRascunho((r) => {
      const next = { ...r, observacao: texto };
      upsertConferencia(next);
      return next;
    });
  }

  function abrirConferenciaExistente(id, aba) {
    const c = conferencias.find((x) => x.id === id);
    if (!c) return;
    setRascunho(c);
    setOrigemAba(aba || "home");
    // conferência já finalizada abre no relatório (só consulta). Uma em
    // andamento volta pra onde a pessoa parou: se ainda não tem nenhum
    // produto na lista, volta pro cadastro; se já tem, volta direto pra
    // conferência física.
    if (c.finalizada) setTela("relatorio");
    else if (c.itens.length === 0) setTela("cadastrarItens");
    else setTela("conferirItens");
  }

  function voltarHome() {
    // nada se perde aqui: cada mudança já foi salva assim que aconteceu,
    // então só precisamos limpar a tela — a conferência continua na
    // lista, marcada como "em andamento".
    setRascunho(null);
    setTela(origemAba);
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center" style={{ background: "#05070C" }}>
      <div
        className="relative w-full max-w-[430px] min-h-screen sm:min-h-0 sm:h-[880px] flex flex-col sm:rounded-[2.5rem] sm:shadow-2xl overflow-hidden"
        style={{ background: COLORS.bg }}
      >
        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 size={28} className="animate-spin" style={{ color: COLORS.brand }} />
          </div>
        ) : !cnpjLogado ? (
          <LoginScreen onLogin={setCnpjLogado} />
        ) : tela === "home" ? (
          <HomeScreen
            conferencias={conferencias}
            onNew={iniciarNovaConferencia}
            onOpen={abrirConferenciaExistente}
            aba="conferencias"
            onChangeAba={(a) => setTela(a === "conferencias" ? "home" : "historico")}
            notifStatus={notifStatus}
            onAtivarNotificacoes={handleAtivarNotificacoes}
          />
        ) : tela === "historico" ? (
          <HistoricoScreen
            conferencias={conferencias}
            onOpen={abrirConferenciaExistente}
            aba="historico"
            onChangeAba={(a) => setTela(a === "conferencias" ? "home" : "historico")}
          />
        ) : tela === "biparNota" ? (
          <BiparNotaScreen onBack={voltarHome} onParsed={handleParsed} />
        ) : tela === "confirmarFornecedor" ? (
          <ConfirmarFornecedorScreen
            parsed={rascunho.notaParsed}
            fornecedores={fornecedores}
            onBack={() => setTela("biparNota")}
            onConfirm={handleConfirmFornecedor}
          />
        ) : tela === "cadastrarItens" ? (
          <CadastrarItensScreen
            onBack={voltarHome}
            onSave={handleAdicionarNaLista}
            onSomarQuantidade={handleSomarQuantidade}
            onExcluirItem={handleExcluirItem}
            onContinuar={handleIniciarConferenciaFisica}
            itens={rascunho.itens}
            onFotoReconhecida={handleFotoReconhecida}
          />
        ) : tela === "revisarOcr" ? (
          <RevisarOcrScreen
            candidatos={ocrCandidatos}
            onCancelar={() => {
              setOcrCandidatos([]);
              setTela("cadastrarItens");
            }}
            onConfirmar={handleConfirmarOcr}
          />
        ) : tela === "conferirItens" ? (
          <ConferirItensScreen
            onBack={voltarHome}
            onIrParaLista={() => setTela("cadastrarItens")}
            itens={rascunho.itens}
            onSalvarConferenciaItem={handleSalvarConferenciaItem}
            onExcluirItem={handleExcluirItem}
            onFinalizar={handleFinalizar}
            observacao={rascunho.observacao}
            onSalvarObservacao={handleSalvarObservacao}
          />
        ) : tela === "relatorio" ? (
          <RelatorioScreen conferencia={rascunho} onExcluirItem={handleExcluirItem} onVoltarHome={voltarHome} />
        ) : null}
      </div>
    </div>
  );
}
