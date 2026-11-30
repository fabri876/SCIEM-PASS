package bo.edu.umss.windsoft.control_ingreso_backend.backup;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SupabaseStorageClientTest {

    @TempDir
    Path tempDir;

    @Test
    void sinSupabaseUrlOperaEnDiscoLocalSinErrorDeUri() throws Exception {
        Path localBackups = tempDir.resolve("backups");
        SupabaseStorageClient client = new SupabaseStorageClient();
        ReflectionTestUtils.setField(client, "baseUrl", "");
        ReflectionTestUtils.setField(client, "serviceKey", "");
        ReflectionTestUtils.setField(client, "bucket", "backups");
        ReflectionTestUtils.setField(client, "localDir", localBackups.toString());

        assertFalse(client.esRemoto());
        assertTrue(client.listar().isEmpty());

        Path origen = tempDir.resolve("origen.sql");
        Files.writeString(origen, "-- backup de prueba\nSELECT 1;");
        client.subir(origen, "backup_20261130_114000.sql");

        List<Map<String, Object>> lista = client.listar();
        assertEquals(1, lista.size());
        assertEquals("backup_20261130_114000.sql", lista.get(0).get("nombre"));
        assertEquals("/api/admin/backups/backup_20261130_114000.sql/archivo",
                client.urlFirmada("backup_20261130_114000.sql", 60));

        byte[] leido = client.leerBytesLocal("backup_20261130_114000.sql");
        assertArrayEquals(Files.readAllBytes(origen), leido);

        Path destino = tempDir.resolve("restaurado.sql");
        client.descargar("backup_20261130_114000.sql", destino);
        assertArrayEquals(Files.readAllBytes(origen), Files.readAllBytes(destino));

        client.eliminar("backup_20261130_114000.sql");
        assertTrue(client.listar().isEmpty());
    }
}
