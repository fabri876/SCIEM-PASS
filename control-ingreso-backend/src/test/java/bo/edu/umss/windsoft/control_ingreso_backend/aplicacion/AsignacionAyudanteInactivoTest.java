package bo.edu.umss.windsoft.control_ingreso_backend.aplicacion;

import bo.edu.umss.windsoft.control_ingreso_backend.dominio.*;
import bo.edu.umss.windsoft.control_ingreso_backend.persistencia.*;
import bo.edu.umss.windsoft.control_ingreso_backend.presentacion.dto.AsignacionIngresoRequestDTO;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AsignacionAyudanteInactivoTest {
    @Mock ExamenRepository examenes;
    @Mock AmbienteRepository ambientes;
    @Mock AulaRepository aulas;
    @Mock AyudanteExamenRepository asignaciones;
    @Mock AyudanteRepository ayudantes;
    @Mock UsuarioRepository usuarios;
    @Mock ResponsableExamenRepository responsables;
    @InjectMocks AsignacionIngresoService servicio;

    private final AyudanteExamenId idPrevio = new AyudanteExamenId(1, 3, 4, 5);
    private final ContextoUsuarioService.UsuarioActual admin =
            new ContextoUsuarioService.UsuarioActual(9, "prueba@example.test", "ADMINISTRADOR");

    @BeforeEach
    void preparar() {
        Examen examen = new Examen();
        examen.setIdAsignatura(3);
        Ambiente primera = mock(Ambiente.class);
        Ambiente segunda = mock(Ambiente.class);
        when(primera.getIdAmbiente()).thenReturn(5);
        when(segunda.getIdAmbiente()).thenReturn(6);
        when(examenes.findById(4)).thenReturn(Optional.of(examen));
        when(ambientes.findByIdExamen(4)).thenReturn(List.of(primera, segunda));
        prepararCuenta(1, false);
        prepararCuenta(2, true);
    }

    @Test
    void altaInactivaRechazaTodoAntesDeEscribir() {
        verificarConflicto(solicitud("N", "Z"));
    }

    @Test
    void rangoAnteriorExactoRechazaTodoAntesDeEscribir() {
        AyudanteExamen anterior = new AyudanteExamen(idPrevio, "ACTIVO");
        anterior.setApellidoDesde("A");
        anterior.setApellidoHasta("M");
        lenient().when(asignaciones.findById(idPrevio)).thenReturn(Optional.of(anterior));
        lenient().when(asignaciones.findByIdIdasignaturaAndIdIdexamenAndIdIdambienteAndEstadoAsignacion(3, 4, 5, "ACTIVO"))
                .thenReturn(List.of(anterior));
        verificarConflicto(solicitud("A", "M"));
        assertEquals("ACTIVO", anterior.getEstadoAsignacion());
    }

    private void prepararCuenta(int id, boolean activa) {
        Usuario cuenta = new Usuario();
        cuenta.setEstadousuario(activa);
        when(usuarios.bloquearPorId(id)).thenReturn(Optional.of(cuenta));
        when(ayudantes.existsByIdusuario(id)).thenReturn(true);
    }

    private void verificarConflicto(AsignacionIngresoRequestDTO solicitud) {
        var error = assertThrows(ResponseStatusException.class,
                () -> servicio.guardarAsignacion(4, solicitud, admin));
        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        assertTrue(error.getReason().contains("Recarga"));
        verifyNoInteractions(asignaciones, responsables);
    }

    private AsignacionIngresoRequestDTO solicitud(String desde, String hasta) {
        return new AsignacionIngresoRequestDTO(3, List.of(
                new AsignacionIngresoRequestDTO.ItemAsignacion(6, 2, "A", "Z", "OPERADOR"),
                new AsignacionIngresoRequestDTO.ItemAsignacion(6, 9, "A", "M", "DOCENTE"),
                new AsignacionIngresoRequestDTO.ItemAsignacion(5, 1, desde, hasta, "OPERADOR")), "SUBDIVISION");
    }
}
