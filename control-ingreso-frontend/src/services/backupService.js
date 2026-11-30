import { strApiBaseUrl } from "./apiConfig";

const fnObtenerHeaders = () => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${localStorage.getItem("token")}`,
});

async function fnRequest(strRuta, objOpciones = {}) {
    const res = await fetch(`${strApiBaseUrl}/api/admin/backups${strRuta}`, {
        ...objOpciones,
        headers: fnObtenerHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.mensaje || "Error en la operación");
    return data;
}

export const listarBackups = () => fnRequest("");
export const generarBackup = () => fnRequest("", { method: "POST" });
export const obtenerUrlDescarga = (strNombre) =>
    fnRequest(`/${encodeURIComponent(strNombre)}/descarga`);

export async function descargarArchivoBackup(strUrl, strNombre) {
    if (!strUrl.startsWith("/")) {
        window.location.href = strUrl;
        return;
    }
    const res = await fetch(`${strApiBaseUrl}${strUrl}`, {
        headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.mensaje || "No se pudo descargar la copia de seguridad");
    }
    const blob = await res.blob();
    const urlObjeto = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = urlObjeto;
    enlace.download = strNombre;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(urlObjeto);
}
export const restaurarBackup = (strNombre) =>
    fnRequest(`/${encodeURIComponent(strNombre)}/restaurar`, { method: "POST" });
export const listarBitacoraBackups = () => fnRequest("/bitacora");