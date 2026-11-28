// =====================================================================
//  Panel en vivo de la red de mini-entregas (pasos F1 y F2).
//  Todo sale de GET /api/estado (ver frontend/README.md).
// =====================================================================
import { useEstado } from './useEstado.js'
import { ESTADOS, ORDENES, infoEstado } from './textos.js'
import { Pista } from './pista/Pista.jsx'

// El robot pregunta cada ~200 ms: si lleva más de 1,5 s sin preguntar, no está corriendo.
const ROBOT_SIN_CONSULTA_MS = 1500

function Indicador({ ok, texto, detalle }) {
  return (
    <span className={`indicador ${ok ? 'ok' : 'mal'}`} title={detalle}>
      <span className="punto" /> {texto}
    </span>
  )
}

function Progreso({ estado }) {
  const actual = ESTADOS.findIndex((e) => e.id === estado)
  return (
    <ol className="progreso">
      {ESTADOS.map((e, i) => (
        <li key={e.id} className={i < actual ? 'hecho' : i === actual ? 'actual' : ''}>
          {e.corto}
        </li>
      ))}
    </ol>
  )
}

export default function App() {
  const { datos, error, actualizado } = useEstado()

  const servidorOk = datos !== null && error === null
  const esp32 = datos?.esp32 ?? null
  const esp32Ok = servidorOk && datos.esp32_conectado
  const robotOk =
    servidorOk && datos.ms_desde_consulta_robot !== null && datos.ms_desde_consulta_robot < ROBOT_SIN_CONSULTA_MS
  const orden = datos ? ORDENES[datos.robot.orden] : null
  const estado = esp32 ? infoEstado(esp32.estado) : null

  return (
    <div className="pagina">
      <header>
        <h1>Red de mini-entregas IoT</h1>
        <div className="indicadores">
          <Indicador ok={servidorOk} texto="Servidor" detalle={error ?? 'Respondiendo'} />
          <Indicador
            ok={esp32Ok}
            texto="ESP32"
            detalle={datos?.ms_desde_latido != null ? `Último latido hace ${datos.ms_desde_latido} ms` : 'Nunca se ha conectado'}
          />
          <Indicador
            ok={robotOk}
            texto="Robot"
            detalle={datos?.ms_desde_consulta_robot != null ? `Última consulta hace ${datos.ms_desde_consulta_robot} ms` : 'Nunca ha consultado'}
          />
        </div>
      </header>

      {error && <p className="aviso">{error}</p>}
      {servidorOk && !esp32 && <p className="aviso">Esperando al ESP32… (o ejecuten npm run simular en backend/)</p>}
      {servidorOk && esp32 && !esp32Ok && (
        <p className="aviso">
          El ESP32 dejó de enviar latidos: los datos de abajo son los últimos que llegaron y el robot está en modo
          degradado.
        </p>
      )}

      {esp32 && (
        <main className="tarjetas">
          <section className="tarjeta ancha">
            <h2>
              Ronda {esp32.recorrido > 0 ? `#${esp32.recorrido}` : '—'}
              {esp32.lluvia_recorrido && <span className="etiqueta azul">ronda con lluvia</span>}
            </h2>
            <p className="grande">{estado.texto}</p>
            <p className="tenue">{estado.detalle}</p>
            <Progreso estado={esp32.estado} />
            <Pista esp32={esp32} conectado={datos.robot.conectado} orden={datos.robot.orden} />
          </section>

          <section className={`tarjeta orden ${datos.robot.conectado ? orden.clase : 'gris'}`}>
            <h2>Orden al robot</h2>
            <p className="grande">{datos.robot.conectado ? orden.texto : 'Sin sistema'}</p>
            <p className="tenue">
              {datos.robot.conectado ? orden.detalle : 'Sin ESP32 el robot usa su PARE original de 3 s'}
            </p>
          </section>

          <section className="tarjeta">
            <h2>Paquetes pendientes</h2>
            <p className="digito">{esp32.paquetes ?? '—'}</p>
            <p className="tenue">Lo mismo que muestra el display de la bodega</p>
          </section>

          <section className="tarjeta">
            <h2>Pista</h2>
            <p className="grande">{esp32.mojado ? '💧 Mojada' : 'Seca'}</p>
            <p className="tenue">
              {esp32.lluvia_recorrido ? 'Llovió en esta ronda: el robot va lento hasta volver' : 'Sin lluvia en esta ronda'}
            </p>
          </section>

          <section className={`tarjeta ${esp32.alarma ? 'alerta' : ''}`}>
            <h2>Bodega (cadena de frío)</h2>
            <p className="grande">{esp32.temperatura != null ? `${esp32.temperatura.toFixed(1)} °C` : '—'}</p>
            <p className="tenue">{esp32.alarma ? '⚠ Temperatura alta: el buzzer está sonando' : 'Temperatura normal'}</p>
          </section>
        </main>
      )}

      <details className="crudo">
        <summary>
          Datos crudos de /api/estado {actualizado && `(actualizado ${new Date(actualizado).toLocaleTimeString()})`}
        </summary>
        <pre>{JSON.stringify(datos, null, 2)}</pre>
      </details>
    </div>
  )
}
