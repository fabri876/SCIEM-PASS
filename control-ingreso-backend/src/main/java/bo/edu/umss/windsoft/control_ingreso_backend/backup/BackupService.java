package bo.edu.umss.windsoft.control_ingreso_backend.backup;

import com.zaxxer.hikari.HikariDataSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import javax.sql.DataSource;
import java.net.URI;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

@Service
@ConditionalOnProperty(prefix = "backup", name = "enabled", havingValue = "true")
public class BackupService {

    public static final String SISTEMA_ID = "00000000-0000-0000-0000-000000000000";
    private static final long CANDADO_BACKUP = 8_821_438_911L;
    private static final Pattern NOMBRE_VALIDO = Pattern.compile("^backup_[A-Za-z0-9_\\-]+\\.sql$");
    private static final DateTimeFormatter FORMATO = DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss");

    @Value("${backup.db.host:}") private String dbHost;
    @Value("${backup.db.port:5432}") private String dbPort;
    @Value("${backup.db.user:}") private String dbUser;
    @Value("${backup.db.name:postgres}") private String dbName;
    @Value("${backup.db.password:}") private String dbPassword;
    @Value("${backup.retention.max:10}") private int maxBackups;

    @Value("${spring.datasource.url:}") private String datasourceUrl;
    @Value("${spring.datasource.username:}") private String datasourceUsername;
    @Value("${spring.datasource.password:}") private String datasourcePassword;

    @Autowired private JdbcTemplate jdbc;
    @Autowired private SupabaseStorageClient storage;
    @Autowired private DataSource dataSource;

    private final AtomicBoolean ocupado = new AtomicBoolean(false);
    private volatile boolean restaurando = false;

    public boolean isRestaurando() {
        return restaurando;
    }

    // ---------- GENERAR ----------
    public Map<String, Object> generar(String adminId, String accion) throws Exception {
        if (!ocupado.compareAndSet(false, true)) {
            throw new IllegalStateException("Hay otra operación de backup o restauración en curso");
        }
        Connection candado = null;
        try {
            candado = adquirirCandadoDistribuido();
            String nombre = generarInterno(adminId, accion, null);
            Map<String, Object> res = new HashMap<>();
            res.put("nombre", nombre);
            return res;
        } finally {
            liberarCandadoDistribuido(candado);
            ocupado.set(false);
        }
    }

    private record DbConfig(String host, String port, String user, String name, String password) {}

    private DbConfig resolverDbConfig() {
        String host = dbHost == null ? "" : dbHost.trim();
        String port = (dbPort == null || dbPort.isBlank()) ? "5432" : dbPort.trim();
        String user = dbUser == null ? "" : dbUser.trim();
        String name = dbName == null ? "" : dbName.trim();
        String pass = dbPassword == null ? "" : dbPassword;

        if (host.isEmpty() && datasourceUrl != null && datasourceUrl.startsWith("jdbc:postgresql://")) {
            URI uri = URI.create(datasourceUrl.substring("jdbc:".length()));
            if (uri.getHost() != null) host = uri.getHost();
            if (uri.getPort() > 0) port = String.valueOf(uri.getPort());
            String path = uri.getPath();
            if (path != null && path.length() > 1) {
                name = path.substring(1);
            }
        }
        if (user.isEmpty() && datasourceUsername != null) {
            user = datasourceUsername.trim();
        }
        if (pass.isEmpty() && datasourcePassword != null) {
            pass = datasourcePassword;
        }
        if (host.isEmpty() || user.isEmpty() || name.isEmpty()) {
            throw new IllegalStateException("Configuración de base de datos incompleta para backup/restauración");
        }
        return new DbConfig(host, port, user, name, pass);
    }

    private String generarInterno(String adminId, String accion, String protegido) throws Exception {
        String nombre = "backup_" + LocalDateTime.now().format(FORMATO) + ".sql";
        Path ruta = Path.of(System.getProperty("java.io.tmpdir"), nombre);
        DbConfig cfg = resolverDbConfig();
        try {
            ejecutar(List.of(
                    "pg_dump",
                    "-h", cfg.host(), "-p", cfg.port(), "-U", cfg.user(), "-d", cfg.name(),
                    "-F", "p",
                    "--schema=public",
                    "--clean", "--if-exists",
                    "--no-owner", "--no-privileges",
                    "--exclude-table=public.bitacora_backups",
                    "-f", ruta.toString()), cfg.password());
            long bytes = Files.size(ruta);
            storage.subir(ruta, nombre);
            registrar(adminId, accion, nombre, "EXITO", "Backup generado (" + bytes + " bytes)");
            aplicarRetencion(protegido);
            return nombre;
        } catch (Exception e) {
            registrar(adminId, accion, nombre, "ERROR", e.getMessage());
            throw e;
        } finally {
            borrarLocal(ruta);
        }
    }

    // ---------- DESCARGAR ----------
    public String urlDescarga(String nombre, String adminId) throws Exception {
        validarNombre(nombre);
        try {
            String url = storage.urlFirmada(nombre, 60);
            registrar(adminId, "DESCARGAR", nombre, "EXITO", "URL de descarga generada");
            return url;
        } catch (Exception e) {
            registrar(adminId, "DESCARGAR", nombre, "ERROR", e.getMessage());
            throw e;
        }
    }

    public byte[] leerArchivoLocal(String nombre) throws Exception {
        validarNombre(nombre);
        return storage.leerBytesLocal(nombre);
    }

    // ---------- RESTAURAR ----------
    public void restaurar(String nombre, String adminId) throws Exception {
        validarNombre(nombre);
        if (!ocupado.compareAndSet(false, true)) {
            throw new IllegalStateException("Hay otra operación de backup o restauración en curso");
        }
        Connection candado = null;
        Path ruta = Path.of(System.getProperty("java.io.tmpdir"), "restore_" + nombre);
        DbConfig cfg = resolverDbConfig();
        try {
            candado = adquirirCandadoDistribuido();
            storage.descargar(nombre, ruta);

            // Respaldo de seguridad antes de tocar nada
            String previo = generarInterno(adminId, "PRE_RESTAURACION", nombre);

            restaurando = true;
            ejecutar(List.of(
                    "psql",
                    "-h", cfg.host(), "-p", cfg.port(), "-U", cfg.user(), "-d", cfg.name(),
                    "-v", "ON_ERROR_STOP=1",
                    "--single-transaction",
                    "-c", "SET lock_timeout = '30s'",
                    "-f", ruta.toString()), cfg.password());

            // Las conexiones del pool pueden tener planes viejos de las tablas recreadas
            if (dataSource instanceof HikariDataSource) {
                ((HikariDataSource) dataSource).getHikariPoolMXBean().softEvictConnections();
            }
            registrar(adminId, "RESTAURAR", nombre, "EXITO", "Restaurado. Respaldo previo: " + previo);
        } catch (Exception e) {
            registrar(adminId, "RESTAURAR", nombre, "ERROR", e.getMessage());
            throw e;
        } finally {
            restaurando = false;
            borrarLocal(ruta);
            liberarCandadoDistribuido(candado);
            ocupado.set(false);
        }
    }

    // ---------- LISTADOS ----------
    public List<Map<String, Object>> listar() throws Exception {
        return storage.listar();
    }

    public List<Map<String, Object>> bitacora() {
        return jdbc.queryForList(
                "SELECT id, admin_id, accion, archivo_nombre, fecha, estado, detalles "
                + "FROM bitacora_backups ORDER BY fecha DESC LIMIT 100");
    }

    // ---------- INTERNOS ----------
    private void validarNombre(String nombre) {
        if (nombre == null || !NOMBRE_VALIDO.matcher(nombre).matches()) {
            throw new IllegalArgumentException("Nombre de archivo inválido");
        }
    }

    private void registrar(String adminId, String accion, String archivo, String estado, String detalles) {
        try {
            jdbc.update("INSERT INTO bitacora_backups (admin_id, accion, archivo_nombre, estado, detalles) "
                    + "VALUES (?, ?, ?, ?, ?)", adminId, accion, archivo, estado, detalles);
        } catch (Exception e) {
            System.err.println("No se pudo escribir en bitacora_backups: " + e.getMessage());
        }
    }

    private void aplicarRetencion(String protegido) {
        try {
            List<Map<String, Object>> todos = new ArrayList<>(storage.listar()); // más nuevos primero
            for (int i = maxBackups; i < todos.size(); i++) {
                String nombre = (String) todos.get(i).get("nombre");
                if (nombre.equals(protegido)) continue;
                storage.eliminar(nombre);
            }
        } catch (Exception e) {
            System.err.println("No se pudo aplicar la retención: " + e.getMessage());
        }
    }

    private void ejecutar(List<String> comando, String password) throws Exception {
        ProcessBuilder pb = new ProcessBuilder(comando);
        if (password != null && !password.isEmpty()) {
            pb.environment().put("PGPASSWORD", password);
        }
        pb.redirectErrorStream(true);
        Process p = pb.start();
        String salida = new String(p.getInputStream().readAllBytes());
        int codigo = p.waitFor();
        if (codigo != 0) {
            String corto = salida.length() > 800 ? salida.substring(0, 800) : salida;
            throw new RuntimeException(comando.get(0) + " terminó con código " + codigo + ": " + corto);
        }
    }

    private void borrarLocal(Path ruta) {
        try {
            Files.deleteIfExists(ruta);
        } catch (Exception ignorado) {
            // no es crítico
        }
    }

    private Connection adquirirCandadoDistribuido() throws Exception {
        Connection conexion = dataSource.getConnection();
        try (PreparedStatement sentencia = conexion.prepareStatement("SELECT pg_try_advisory_lock(?)")) {
            sentencia.setLong(1, CANDADO_BACKUP);
            try (ResultSet resultado = sentencia.executeQuery()) {
                if (resultado.next() && resultado.getBoolean(1)) {
                    return conexion;
                }
            }
        } catch (Exception e) {
            conexion.close();
            throw e;
        }
        conexion.close();
        throw new IllegalStateException("Hay otra operacion de backup o restauracion en curso");
    }

    private void liberarCandadoDistribuido(Connection conexion) {
        if (conexion == null) return;
        try (PreparedStatement sentencia = conexion.prepareStatement("SELECT pg_advisory_unlock(?)")) {
            sentencia.setLong(1, CANDADO_BACKUP);
            sentencia.execute();
        } catch (Exception e) {
            System.err.println("No se pudo liberar el candado de backup: " + e.getMessage());
        } finally {
            try {
                conexion.close();
            } catch (Exception ignorado) {
                // Al cerrar la sesion PostgreSQL tambien libera el candado.
            }
        }
    }
}
