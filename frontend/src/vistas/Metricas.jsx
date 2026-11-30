// =====================================================================
//  Pestaña "Métricas": indicadores calculados de todas las rondas
//  guardadas (GET /api/metricas, cada 10 s) y la temperatura de la
//  bodega en las últimas 24 h (GET /api/temperaturas, cada 30 s).
//  Ver database/README.md para cómo se calcula cada número.
// =====================================================================
import { useConsulta } from '../api.js'
import { duracion } from '../formato.js'
import { GraficaTemperatura } from './GraficaTemperatura.jsx'

// Mismo umbral que el firmware (mini-entregas-iot/include/ajustes.h: UMBRAL_TEMP_C).
const UMBRAL_TEMP_C = 30

function Dato({ titulo, valor, nota }) {
  return (
    <div className="dato">
      <span className="dato-titulo">{titulo}</span>
      <span className="dato-valor">{valor}</span>
      {nota && <span className="dato-nota">{nota}</span>}
    </div>
  )
}

export function Metricas() {
  const { datos: m, error } = useConsulta('/api/metricas', 10_000)
  const { datos: temps } = useConsulta('/api/temperaturas?horas=24', 30_000)

  if (error && !m) return <p className="aviso">No se pudieron leer las métricas: {error}</p>
  if (!m) return <p className="tenue">Cargando métricas…</p>

  // Rondas que volvieron a la bodega (con o sin entrega). Una sola estación: no hay parciales.
  const cerradas = m.completas + m.sin_entregas
  const pct = (n) => (cerradas > 0 ? `${Math.round((100 * n) / cerradas)} %` : null)

  return (
    <div className="metricas">
      {m.total_rondas === 0 && (
        <p className="aviso">Todavía no hay rondas guardadas: los indicadores se llenan con la primera ronda.</p>
      )}

      <section className="tarjeta">
        <h2>Rondas</h2>
        <div className="datos">
          <Dato titulo="Rondas registradas" valor={m.total_rondas} nota={m.en_curso ? `${m.en_curso} en curso` : null} />
          <Dato titulo="Completas (entregó en A)" valor={m.completas} nota={pct(m.completas)} />
          <Dato titulo="Volvieron sin entregar" valor={m.sin_entregas} nota={pct(m.sin_entregas)} />
          <Dato
            titulo="Canceladas / interrumpidas"
            valor={m.canceladas + m.interrumpidas}
            nota={`${m.canceladas} canceladas · ${m.interrumpidas} por reinicio`}
          />
        </div>
      </section>

      <section className="tarjeta">
        <h2>Tiempos promedio</h2>
        <div className="datos">
          <Dato titulo="Duración de una ronda" valor={duracion(m.duracion_promedio_ms)} nota="salida → regreso" />
          <Dato titulo="Bodega → estación A" valor={duracion(m.tramo_bodega_a_promedio_ms)} nota="salida → llegada a A" />
          <Dato titulo="Espera en la estación A" valor={duracion(m.espera_promedio_ms.A)} nota="llegada → entrega (pulsador)" />
        </div>
      </section>

      <section className="tarjeta">
        <h2>Condiciones y seguridad</h2>
        <div className="datos">
          <Dato
            titulo="Rondas con lluvia"
            valor={m.porcentaje_con_lluvia === null ? '—' : `${m.porcentaje_con_lluvia} %`}
            nota="el robot fue lento toda la ronda"
          />
          <Dato titulo="Tarjetas rechazadas" valor={m.accesos_denegados} nota="accesos denegados en la bodega" />
          <Dato titulo="Alarmas de temperatura" valor={m.alarmas_temperatura} nota={`bodega por encima de ${UMBRAL_TEMP_C} °C`} />
        </div>
      </section>

      <section className="tarjeta">
        <h2>Temperatura de la bodega · últimas 24 h</h2>
        <GraficaTemperatura muestras={temps ?? []} umbral={UMBRAL_TEMP_C} />
      </section>
    </div>
  )
}
