import ReporteLista from '../../components/common/ReporteLista.jsx';
import { textoAsignatura, textoInterfaz } from '../../utils/textoInterfaz.js';
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Clock3, RefreshCw, ScanFace, ShieldCheck, UserRound } from "lucide-react";
import { obtenerExamenes } from "../../services/examenService";
import { listarHistorialInmodificable } from "../../services/historialInmodificableService";

const EVENTOS = {
  FACIAL_CONSENTIMIENTO_ACEPTADO: ["Consentimiento aceptado", "CONFIRMADO"], FACIAL_ENROLAMIENTO_INICIAL_COMPLETADO: ["Enrolamiento inicial completado", "CONFIRMADO"], FACIAL_REENROLAMIENTO_AUTORIZADO: ["Re-enrolamiento autorizado", "CONFIRMADO"], FACIAL_ENROLAMIENTO_BLOQUEADO: ["Enrolamiento bloqueado", "ALERTA"], FACIAL_REENROLAMIENTO_COMPLETADO: ["Re-enrolamiento completado", "CONFIRMADO"], FACIAL_QR_AUTORIZADO: ["Verificación para QR autorizada", "AUTORIZADO"], FACIAL_QR_RECHAZADO: ["Verificación para QR rechazada", "RECHAZADO"], FACIAL_QR_LIMITE_INTENTOS: ["Límite de intentos QR alcanzado", "ALERTA"], FACIAL_CONTROL_AUTORIZADO: ["Control facial autorizado", "AUTORIZADO"], FACIAL_CONTROL_RECHAZADO: ["Control facial rechazado", "RECHAZADO"], FACIAL_INGRESO_MANUAL_EXCEPCIONAL: ["Ingreso manual excepcional", "EXCEPCIONAL"], FACIAL_COLISION_OFFLINE: ["Colisión durante sincronización offline", "ALERTA"],
};

function camposDetalle(detalles) { return Object.fromEntries(String(detalles || "").split(" | ").map((parte) => { const i = parte.indexOf("="); return i < 0 ? [parte, ""] : [parte.slice(0, i), parte.slice(i + 1)]; })); }
function etiquetaEvento(operacion) { return EVENTOS[operacion] || [operacion?.replaceAll("_", " ") || "Evento facial", "REGISTRADO"]; }
function estiloEstado(estado) {
  if (["AUTORIZADO", "CONFIRMADO"].includes(estado)) {
    return "bg-primary-blue/10 text-[#1860A3] border-primary-blue/35";
  }
  if (["RECHAZADO", "ALERTA"].includes(estado)) {
    return "bg-accent-red/10 text-[#B91C1C] border-accent-red/30";
  }
  return "bg-white text-secondary-data border-slate-300";
}

/** Línea de tiempo de eventos FACIAL sellados en el Historial Inmodificable. */
export default function AuditoriaFacialAdmin() {
  const [filas, setFilas] = useState([]); const [error, setError] = useState(""); const [cargando, setCargando] = useState(true); const [expandido, setExpandido] = useState(null);
  const [examenesPorId, setExamenesPorId] = useState(() => new Map());
  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [eventos, examenes] = await Promise.all([
        listarHistorialInmodificable({ modulo: "FACIAL" }),
        obtenerExamenes().catch(() => []),
      ]);
      const catalogo = Array.isArray(examenes) ? examenes : [];
      setExamenesPorId(new Map(catalogo.map(examen => [String(examen.idExamen), examen])));
      setFilas(eventos);
      setError("");
    } catch (err) {
      setError(err.message || "No se pudo cargar la auditoría facial.");
    } finally {
      setCargando(false);
    }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  return <section className="rounded-3xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 sm:p-6 font-sans shadow-sm">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="flex gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0F6FC] text-[#003770]"><ScanFace className="h-5 w-5" /></div><div><h2 className="text-lg font-extrabold tracking-tight text-[#003770]">Auditoría facial</h2><p className="mt-0.5 text-sm text-[var(--color-text-body)]">Eventos faciales confirmados y sellados por el servidor.</p></div></div><button type="button" onClick={cargar} disabled={cargando} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#B6D3EE] bg-white px-3.5 text-xs font-bold text-[#003770] transition hover:bg-[#F0F6FC] disabled:cursor-wait disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />Actualizar</button></div>
    <ReporteLista titulo="Auditoría facial" contenido={() => <table><thead><tr><th>Estudiante</th><th>Evento facial</th><th>Resultado</th><th>Fecha y hora oficial</th><th>Ejecutor</th></tr></thead><tbody>{filas.map(fila => { const campos = camposDetalle(fila.detalles); const [evento, estado] = etiquetaEvento(fila.operacionEjecutada); return <tr key={fila.idBloque}><td>{[campos.sis, campos.estudiante_correo].filter(Boolean).join(' · ')}</td><td>{textoInterfaz(evento)}</td><td>{textoInterfaz(estado)}</td><td>{fila.fechaHoraOficial}</td><td>{fila.usuarioEjecutor}</td></tr>; })}</tbody></table>} />
    {error && <div role="alert" className="mt-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700"><AlertTriangle className="h-4 w-4" />{error}</div>}
    {!cargando && !error && filas.length === 0 && <div className="mt-6 rounded-2xl border border-dashed border-[#B6D3EE] bg-[#F8FBFF] px-5 py-10 text-center"><ShieldCheck className="mx-auto h-7 w-7 text-[#003770]" /><p className="mt-3 text-sm font-bold text-[#003770]">Aún no existen eventos faciales inmutables registrados.</p><p className="mt-1 text-xs text-slate-500">Aquí aparecerán enrolamientos, verificaciones QR, controles e incidencias faciales confirmadas.</p></div>}
    {filas.length > 0 && <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200"><div className="hidden grid-cols-5 gap-4 bg-slate-50 px-5 py-3 text-[10px] font-extrabold tracking-wider text-slate-500 lg:grid"><span>Estudiante</span><span>Evento facial</span><span>Resultado</span><span>Fecha y hora oficial</span><span /></div><div className="divide-y divide-slate-200">{filas.map((fila) => <Fila key={fila.idBloque} fila={fila} examenesPorId={examenesPorId} abierto={expandido === fila.idBloque} alAlternar={() => setExpandido(expandido === fila.idBloque ? null : fila.idBloque)} />)}</div></div>}
  </section>;
}

function Fila({ fila, examenesPorId, abierto, alAlternar }) {
  const campos = camposDetalle(fila.detalles); const [evento, estado] = etiquetaEvento(fila.operacionEjecutada); const estudiante = [campos.sis && `SIS ${campos.sis}`, campos.estudiante_correo].filter(Boolean).join(" · ") || "Estudiante no identificado";
  const idExamen = campos.examen?.trim();
  const idAmbiente = campos.ambiente?.trim();
  const examen = examenesPorId.get(idExamen);
  const ambiente = examen?.ambientes?.find(item => String(item.idAmbiente) === idAmbiente);
  const nombreExamen = [
    textoAsignatura(examen?.nombreAsignatura),
    textoInterfaz(examen?.nombreTipoExamen?.trim()),
  ].filter(Boolean).join(" · ");
  const detalleExamen = idExamen && idExamen !== "-" ? nombreExamen || `Examen #${idExamen}` : null;
  const detalleAmbiente = idAmbiente && idAmbiente !== "-" ? ambiente?.nombreAmbiente?.trim() || `Ambiente #${idAmbiente}` : null;
  return <div className="bg-white"><button type="button" onClick={alAlternar} className="grid w-full gap-x-4 gap-y-2.5 px-4 py-3 text-left transition hover:bg-[#F8FBFF] sm:grid-cols-2 sm:items-center lg:grid-cols-5 lg:px-5"><span className="flex min-w-0 items-center gap-2 text-sm font-bold text-[#003770]"><UserRound className="h-4 w-4 shrink-0 text-[#4A97D3]" /><span className="truncate">{estudiante}</span></span><span className="text-sm font-semibold text-slate-700">{evento}</span><span><span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wide ${estiloEstado(estado)}`}>{textoInterfaz(estado)}</span></span><span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500"><Clock3 className="h-3.5 w-3.5" />{fila.fechaHoraOficial || "-"}</span><span className="hidden justify-end text-[#003770] lg:flex">{abierto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</span></button>{abierto && <div className="mx-4 mb-3 rounded-xl border border-[#D8E7F5] bg-[#F8FBFF] p-3.5 text-xs sm:mx-5"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Dato etiqueta="Ejecutor" valor={fila.usuarioEjecutor} /><Dato etiqueta="Origen" valor={campos.origen} /><Dato etiqueta="Examen" valor={detalleExamen} /><Dato etiqueta="Ambiente" valor={detalleAmbiente} /><Dato etiqueta="Motivo" valor={campos.motivo} /><Dato etiqueta="Score facial" valor={campos.score} /><Dato etiqueta="Prueba de vida" valor={campos.liveness} /><Dato etiqueta="IP registrada" valor={fila.ipOrigen} /></div></div>}</div>;
}

function Dato({ etiqueta, valor }) { if (valor == null || valor === "" || valor === "-") return null; return <div><p className="text-[10px] font-extrabold tracking-wider text-slate-400">{textoInterfaz(etiqueta)}</p><p className="mt-0.5 break-words font-semibold text-slate-700">{textoInterfaz(valor)}</p></div>; }
