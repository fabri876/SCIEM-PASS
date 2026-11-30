package bo.edu.umss.windsoft.control_ingreso_backend.backup;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

@Component
@ConditionalOnProperty(prefix = "backup", name = "enabled", havingValue = "true")
public class SupabaseStorageClient {

    @Value("${backup.storage.url:}")
    private String baseUrl;

    @Value("${backup.storage.service-key:}")
    private String serviceKey;

    @Value("${backup.storage.bucket:backups}")
    private String bucket;

    @Value("${backup.local-dir:${app.storage.evidencias-dir:./storage}/backups}")
    private String localDir;

    private final HttpClient http = HttpClient.newHttpClient();
    private final ObjectMapper mapper = new ObjectMapper();

    /** Usa Supabase solo si hay URL con esquema http/https y service-key configurados. */
    public boolean esRemoto() {
        String url = baseUrl == null ? "" : baseUrl.trim();
        return (url.startsWith("http://") || url.startsWith("https://"))
                && serviceKey != null && !serviceKey.isBlank();
    }

    private Path directorioLocal() throws IOException {
        Path dir = Path.of(localDir).toAbsolutePath().normalize();
        Files.createDirectories(dir);
        return dir;
    }

    private Path resolverArchivoLocal(String nombre) throws IOException {
        Path dir = directorioLocal();
        Path destino = dir.resolve(nombre).normalize();
        if (!destino.startsWith(dir)) {
            throw new IllegalArgumentException("Ruta de respaldo inválida");
        }
        return destino;
    }

    private HttpRequest.Builder req(String path) {
        String urlLimpia = baseUrl.trim().replaceAll("/+$", "");
        return HttpRequest.newBuilder(URI.create(urlLimpia + "/storage/v1" + path))
                .header("Authorization", "Bearer " + serviceKey)
                .header("apikey", serviceKey);
    }

    private void validar(HttpResponse<?> res, String accion) throws IOException {
        if (res.statusCode() >= 300) {
            throw new IOException("Storage (" + accion + ") respondió " + res.statusCode() + ": " + res.body());
        }
    }

    public void subir(Path archivo, String nombre) throws Exception {
        if (!esRemoto()) {
            Files.copy(archivo, resolverArchivoLocal(nombre), StandardCopyOption.REPLACE_EXISTING);
            return;
        }
        HttpRequest r = req("/object/" + bucket + "/" + nombre)
                .header("Content-Type", "application/octet-stream")
                .POST(HttpRequest.BodyPublishers.ofFile(archivo))
                .build();
        validar(http.send(r, HttpResponse.BodyHandlers.ofString()), "subir");
    }

    public void descargar(String nombre, Path destino) throws Exception {
        if (!esRemoto()) {
            Path origen = resolverArchivoLocal(nombre);
            if (!Files.exists(origen)) {
                throw new IOException("No se encontró la copia de seguridad local: " + nombre);
            }
            Files.copy(origen, destino, StandardCopyOption.REPLACE_EXISTING);
            return;
        }
        HttpRequest r = req("/object/" + bucket + "/" + nombre).GET().build();
        HttpResponse<Path> res = http.send(r, HttpResponse.BodyHandlers.ofFile(destino));
        if (res.statusCode() >= 300) {
            throw new IOException("Storage (descargar) respondió " + res.statusCode());
        }
    }

    public byte[] leerBytesLocal(String nombre) throws IOException {
        Path archivo = resolverArchivoLocal(nombre);
        if (!Files.exists(archivo)) {
            throw new IOException("No se encontró la copia de seguridad: " + nombre);
        }
        return Files.readAllBytes(archivo);
    }

    public String urlFirmada(String nombre, int segundos) throws Exception {
        if (!esRemoto()) {
            Path archivo = resolverArchivoLocal(nombre);
            if (!Files.exists(archivo)) {
                throw new IOException("No se encontró la copia de seguridad: " + nombre);
            }
            return "/api/admin/backups/" + nombre + "/archivo";
        }
        HttpRequest r = req("/object/sign/" + bucket + "/" + nombre)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{\"expiresIn\":" + segundos + "}"))
                .build();
        HttpResponse<String> res = http.send(r, HttpResponse.BodyHandlers.ofString());
        validar(res, "firmar");
        String firmada = mapper.readTree(res.body()).get("signedURL").asText();
        String urlLimpia = baseUrl.trim().replaceAll("/+$", "");
        return urlLimpia + "/storage/v1" + firmada + "&download=" + nombre;
    }

    public List<Map<String, Object>> listar() throws Exception {
        if (!esRemoto()) {
            Path dir = directorioLocal();
            List<Map<String, Object>> lista = new ArrayList<>();
            try (Stream<Path> stream = Files.list(dir)) {
                stream.filter(Files::isRegularFile)
                        .filter(p -> p.getFileName().toString().endsWith(".sql"))
                        .sorted(Comparator.comparing((Path p) -> {
                            try {
                                return Files.getLastModifiedTime(p).toInstant();
                            } catch (IOException e) {
                                return Instant.EPOCH;
                            }
                        }).reversed())
                        .forEach(p -> {
                            try {
                                Map<String, Object> item = new HashMap<>();
                                item.put("nombre", p.getFileName().toString());
                                item.put("fecha", Files.getLastModifiedTime(p).toInstant().toString());
                                item.put("tamano", Files.size(p));
                                lista.add(item);
                            } catch (IOException ignored) {
                            }
                        });
            }
            return lista;
        }

        String body = "{\"prefix\":\"\",\"limit\":200,\"offset\":0,"
                + "\"sortBy\":{\"column\":\"created_at\",\"order\":\"desc\"}}";
        HttpRequest r = req("/object/list/" + bucket)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> res = http.send(r, HttpResponse.BodyHandlers.ofString());
        validar(res, "listar");

        List<Map<String, Object>> lista = new ArrayList<>();
        for (JsonNode n : mapper.readTree(res.body())) {
            String nombre = n.get("name").asText();
            if (!nombre.endsWith(".sql")) continue;
            Map<String, Object> item = new HashMap<>();
            item.put("nombre", nombre);
            item.put("fecha", n.path("created_at").asText());
            item.put("tamano", n.path("metadata").path("size").asLong(0));
            lista.add(item);
        }
        return lista;
    }

    public void eliminar(String nombre) throws Exception {
        if (!esRemoto()) {
            Files.deleteIfExists(resolverArchivoLocal(nombre));
            return;
        }
        HttpRequest r = req("/object/" + bucket + "/" + nombre).DELETE().build();
        validar(http.send(r, HttpResponse.BodyHandlers.ofString()), "eliminar");
    }
}
