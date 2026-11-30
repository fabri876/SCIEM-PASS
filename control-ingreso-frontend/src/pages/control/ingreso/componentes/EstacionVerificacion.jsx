import { textoInterfaz } from '../../../../utils/textoInterfaz.js';
import { useRegisterBackHandler } from "../../../../hooks/useAndroidBackButton";
// Estación de verificación en dos fases:
// 1) Identificar por QR o manual (no registra).
// 2) Verificar el rostro del estudiante ya identificado y recién ahí registrar.
import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { QrCode, Keyboard, ScanLine, ScanFace, Check, Zap } from "lucide-react";
import ControlFacialCamera from "../ControlFacialCamera";

const ID_LECTOR = "ci-lector-qr";

const CLASE_BOTON =
  "min-h-[46px] px-[22px] rounded-lg bg-[#003770] hover:bg-[#124B83] text-white text-sm font-semibold " +
  "inline-flex items-center justify-center gap-2 cursor-pointer " +
  "disabled:bg-[#CBD5E1] disabled:hover:bg-[#CBD5E1] disabled:cursor-not-allowed";

function BotonModo({ boolActivo, onClick, Icono, children }) {
  return (
    <button
      type="button"
      aria-pressed={boolActivo}
      onClick={onClick}
      className={
        "flex items-center gap-2 rounded-lg px-[18px] min-h-[42px] text-sm font-semibold cursor-pointer " +
        "max-md:justify-center max-md:px-2 " +
        (boolActivo ? "bg-[#003770] text-white" : "bg-transparent text-[#475569] hover:text-[#003770]")
      }
    >
      <Icono className="w-[18px] h-[18px]" />
      {children}
    </button>
  );
}

function Paso({ numero, texto, boolActivo, boolHecho }) {
  const clase = boolHecho
    ? "bg-[#166534] text-white border-[#166534]"
    : boolActivo
      ? "bg-[#003770] text-white border-[#003770]"
      : "bg-white text-[#94A3B8] border-[#CBD5E1]";
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider">
      <span className={"w-5 h-5 rounded-full border flex items-center justify-center " + clase}>
        {boolHecho ? <Check className="w-3 h-3" /> : numero}
      </span>
      <span className={boolActivo || boolHecho ? "text-[#08264A]" : "text-[#94A3B8]"}>{textoInterfaz(texto)}</span>
    </span>
  );
}

/* ---------------- Lector QR ---------------- */
function PanelQR({ onValidar, boolValidando }) {
  const [strEstado, setStrEstado] = useState("inactivo"); // inactivo | leyendo
  const [boolAcierto, setBoolAcierto] = useState(false);
  const [strAviso, setStrAviso] = useState("");
  const refLector = useRef(null);
  const refLeido = useRef(false);

  const fnDetener = async () => {
    const lector = refLector.current;
    refLector.current = null;
    if (lector) {
      try { if (lector.isScanning) await lector.stop(); lector.clear(); } catch { /* ya detenido */ }
    }
    setStrEstado("inactivo");
  };

  useRegisterBackHandler(strEstado === "leyendo", fnDetener);

  useEffect(() => () => { fnDetener(); }, []);

  const fnAlLeer = async (strTexto) => {
    if (refLeido.current) return;
    refLeido.current = true;
    await fnDetener();
    setBoolAcierto(true);
    setTimeout(() => setBoolAcierto(false), 500);
    onValidar(strTexto, "QR");
  };

  const fnLeer = async () => {
    setStrAviso("");
    refLeido.current = false;
    setStrEstado("leyendo");
    try {
      const lector = new Html5Qrcode(ID_LECTOR, { verbose: false });
      refLector.current = lector;
      await lector.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 150, height: 150 } },
        fnAlLeer,
        () => { }
      );
    } catch {
      await fnDetener();
      setStrAviso("No se pudo abrir la cámara. Revisa el permiso de la app en Ajustes > Apps > SCIEM-PASS > Permisos, o usa el ingreso manual.");
    }
  };

  const boolLeyendo = strEstado === "leyendo";

  return (
    <div className="mt-5 flex flex-wrap items-center gap-7 max-md:flex-col max-md:items-stretch max-md:gap-3">
      <div
        aria-hidden="true"
        className={
          "ci-visor relative w-[210px] h-[210px] shrink-0 rounded-[14px] flex items-center justify-center overflow-hidden transition-colors " +
          "max-md:w-full max-md:h-[200px] " +
          (boolAcierto ? "bg-[#267BC2]" : "bg-[#08264A]") +
          (boolLeyendo ? " ci-leyendo" : "")
        }
      >
        <div id={ID_LECTOR} className="ci-camara" />
        <i className="ci-esq ci-tl" /><i className="ci-esq ci-tr" /><i className="ci-esq ci-bl" /><i className="ci-esq ci-br" />
        <span className="ci-linea" />
        {!boolLeyendo && <QrCode className="w-[60px] h-[60px] text-white/35" strokeWidth={1.4} />}
      </div>

      <div className="flex-1 basis-[300px] min-w-0 max-md:flex-none max-md:basis-auto max-md:text-center">
        <h3 className="m-0 text-[17px] font-bold text-[#08264A]">Escanear QR de la credencial</h3>
        <p className="mt-1.5 mb-4 text-sm leading-relaxed text-[#64748B]">
          Acerca la credencial del estudiante a la cámara para identificarlo.
        </p>
        {boolLeyendo ? (
          <button type="button" onClick={fnDetener} className={CLASE_BOTON + " max-md:w-full max-md:min-h-[52px]"}>
            Detener lectura
          </button>
        ) : (
          <button type="button" onClick={fnLeer} disabled={boolValidando} className={CLASE_BOTON + " max-md:w-full max-md:min-h-[52px]"}>
            {boolValidando ? "Identificando…" : "Leer QR"}
          </button>
        )}
        {strAviso && <p className="mt-2.5 text-[13px] text-[#B91C1C]">{strAviso}</p>}
      </div>
    </div>
  );
}

/* ---------------- Ingreso manual ---------------- */
// Acepta el código SIS (9 dígitos) o el C.I. (solo números o con complemento alfanumérico,
// por ejemplo 8765432-1E). Se envía igual que se guarda en el registro de usuarios:
// sin puntos, guiones ni espacios y en mayúsculas ("87654321E").
const REGEX_SOLO_NUMEROS = /^\d{6,9}$/;
const REGEX_CI_COMPLEMENTO = /^\d{5,10}[0-9A-Z]{0,2}[A-Z]$/;

function normalizarDocumento(str) {
  return String(str || "").replace(/[.\-\s]/g, "").toUpperCase();
}

function PanelManual({ onValidar, boolValidando }) {
  const [strValor, setStrValor] = useState("");
  const [strAvisoTecla, setStrAvisoTecla] = useState("");
  const refInput = useRef(null);

  useEffect(() => { refInput.current?.focus(); }, []);

  const strNormalizado = normalizarDocumento(strValor);
  const boolTieneLetras = /[A-Z]/.test(strNormalizado);
  const boolValido = REGEX_SOLO_NUMEROS.test(strNormalizado) || REGEX_CI_COMPLEMENTO.test(strNormalizado);

  let strAyuda = "C.I. (con complemento si tiene, ej. 8765432-1E) o código SIS";
  let strColorAyuda = "text-[#64748B]";
  if (strAvisoTecla) { strAyuda = strAvisoTecla; strColorAyuda = "text-[#B91C1C]"; }
  else if (strNormalizado && boolValido) { strAyuda = "Formato válido"; strColorAyuda = "text-[#1860A3]"; }
  else if (strNormalizado && boolTieneLetras) { strAyuda = "El complemento va después de los números (ej. 8765432-1E)"; strColorAyuda = "text-[#B91C1C]"; }
  else if (strNormalizado) { strAyuda = `${strNormalizado.length} dígitos · de 6 a 9 dígitos`; strColorAyuda = "text-[#B91C1C]"; }

  const fnCambiar = (e) => {
    setStrAvisoTecla("");
    // Solo números, letras, guion y espacio; las letras en mayúscula
    setStrValor(e.target.value.toUpperCase().replace(/[^0-9A-Z\-\s]/g, "").slice(0, 16));
  };

  const fnTecla = (e) => {
    if (e.key.length === 1 && /[^0-9A-Za-z\-\s]/.test(e.key) && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      setStrAvisoTecla("Ingresa solo números y, si el C.I. tiene complemento, letras (sin otros símbolos)");
    }
  };

  const fnEnviar = async (e) => {
    e.preventDefault();
    if (!boolValido || boolValidando) return;
    await onValidar(strNormalizado, "MANUAL");
    setStrValor("");
    refInput.current?.focus();
  };

  return (
    <form onSubmit={fnEnviar} autoComplete="off" className="mt-5">
      <label htmlFor="ci-documento" className="block mb-1.5 text-[13px] font-semibold text-[#475569]">
        C.I. o Código SIS del estudiante
      </label>
      <div className="flex flex-wrap gap-3 max-md:flex-col">
        <input
          id="ci-documento"
          ref={refInput}
          value={strValor}
          onChange={fnCambiar}
          onKeyDown={fnTecla}
          inputMode="text"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={32}
          placeholder="Ej. 8765432, 8765432-1E o 202301245"
          aria-describedby="ci-ayuda"
          className={
            "flex-1 basis-[320px] min-w-0 h-[62px] px-5 rounded-[10px] border-[1.5px] border-[#CBD5E1] bg-white outline-none " +
            "font-mono text-[28px] tracking-[6px] text-[#003770] " +
            "placeholder:font-sans placeholder:text-base placeholder:tracking-normal placeholder:text-[#9AA8BA] " +
            "focus:border-[#1860A3] focus:shadow-[0_0_0_4px_#D9E8F7] " +
            "max-md:flex-none max-md:basis-auto max-md:h-[54px] max-md:px-4 max-md:text-[18px] max-md:tracking-[2px]"
          }
        />
        <button type="submit" disabled={!boolValido || boolValidando} className={CLASE_BOTON + " min-h-[62px] px-[30px] text-[15px] max-md:min-h-[52px] max-md:w-full"}>
          {boolValidando ? "Identificando…" : "Identificar estudiante"}
        </button>
      </div>
      <div id="ci-ayuda" className={"mt-2 text-[13px] " + strColorAyuda}>{strAyuda}</div>
    </form>
  );
}

/* ---------------- Estación ---------------- */
export default function EstacionVerificacion({
  onValidar,
  boolValidando,
  idExamen,
  idAsignatura,
  idAmbiente,
  objIdentificacion = null,
  boolSinRed = false,
  onVerificado,
  onSinEnrolamiento,
  onFalloFacial,
  onCancelarFacial,
  boolModoRapido = false,
  onConfirmarRapido,
}) {
  const [strModo, setStrModo] = useState("qr");
  const boolIdentificado = Boolean(objIdentificacion);

  return (
    <div className="bg-white border border-[#CBD5E1] border-t-4 border-t-[#003770] rounded-[14px] p-[22px] max-md:p-3.5 shadow-[0_2px_8px_rgba(8,38,74,.05)]">
      {/* Título dentro de la tarjeta + pasos a la derecha */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-[10px] bg-[#003770] text-white flex items-center justify-center shrink-0">
            {boolIdentificado ? <ScanFace className="w-5 h-5" /> : <ScanLine className="w-5 h-5" />}
          </span>
          <div>
            <h2 id="ci-t-verificacion" className="m-0 text-lg font-bold text-[#08264A]">Verificación de ingreso</h2>
            <p className="m-0 text-[11px] font-bold tracking-wider text-[#64748B]">
              {boolIdentificado ? (boolModoRapido ? "Fase 2 de 2 · Confirmar" : "Fase 2 de 2 · Rostro") : "Fase 1 de 2 · Identificar"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 max-md:w-full max-md:justify-between">
          <Paso numero={1} texto="Identificar" boolActivo={!boolIdentificado} boolHecho={boolIdentificado} />
          <span className="w-5 h-px bg-[#CBD5E1]" aria-hidden="true" />
          <Paso numero={2} texto="Rostro" boolActivo={boolIdentificado} boolHecho={false} />
        </div>
      </div>

      {!boolIdentificado ? (
        <>
          <div role="group" aria-label="Método de identificación" className="mt-4 inline-flex gap-1 bg-[#F1F5F9] rounded-[10px] p-1 max-md:grid max-md:grid-cols-2 max-md:w-full">
            <BotonModo boolActivo={strModo === "qr"} onClick={() => setStrModo("qr")} Icono={QrCode}>Escanear QR</BotonModo>
            <BotonModo boolActivo={strModo === "manual"} onClick={() => setStrModo("manual")} Icono={Keyboard}>Ingreso manual</BotonModo>
          </div>

          {strModo === "qr" && (
            <PanelQR onValidar={onValidar} boolValidando={boolValidando} />
          )}
          {strModo === "manual" && (
            <PanelManual onValidar={onValidar} boolValidando={boolValidando} />
          )}
        </>
      ) : (
        <div className="mt-4">
          {boolModoRapido ? (
            <div className="rounded-xl border border-[#1860A3] bg-[#F0F6FC] p-5 text-center">
              <Zap className="mx-auto h-8 w-8 text-[#003770]" />
              <h3 className="mt-2 text-base font-bold text-[#08264A]">Modo rápido activo</h3>
              <p className="mt-1 text-sm text-[#64748B]">Verifica la foto y los datos del estudiante antes de confirmar. No se realizará verificación facial.</p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                <button type="button" onClick={onCancelarFacial} className="min-h-[46px] rounded-lg border border-[#64748B] bg-white px-5 text-sm font-bold text-[#334155]">Cambiar</button>
                <button type="button" onClick={() => onConfirmarRapido?.()} disabled={boolValidando} className={CLASE_BOTON}>
                  <Zap className="h-4 w-4" /> Confirmar ingreso rápido
                </button>
              </div>
            </div>
          ) : <ControlFacialCamera
            idExamen={idExamen}
            idAsignatura={idAsignatura}
            idAmbiente={idAmbiente}
            estudianteIdentificado={objIdentificacion.estudiante}
            boolSinRed={boolSinRed}
            onVerificado={(scores) => onVerificado?.(scores, objIdentificacion)}
            onSinEnrolamiento={onSinEnrolamiento}
            onFalloFacial={onFalloFacial}
            onCancelar={onCancelarFacial}
          />}
        </div>
      )}
    </div>
  );
}
