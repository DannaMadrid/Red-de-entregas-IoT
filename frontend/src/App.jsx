// =====================================================================
//  Marco de la página: encabezado con el estado de las conexiones y
//  pestañas (En vivo, Historial, Métricas, Sistema). En el celular las
//  pestañas van abajo, como en una aplicación.
//  El estado en vivo (GET /api/estado) se consulta aquí cada segundo para
//  que los indicadores del encabezado estén siempre al día.
// =====================================================================
import { useEstado } from './useEstado.js'
import { useRuta } from './useRuta.js'
import { EnVivo } from './vistas/EnVivo.jsx'
import { Historial } from './vistas/Historial.jsx'
import { Metricas } from './vistas/Metricas.jsx'
import { Sistema } from './vistas/Sistema.jsx'

// El robot pregunta cada ~200 ms: si lleva más de 1,5 s sin preguntar, no está corriendo.
const ROBOT_SIN_CONSULTA_MS = 1500

const PESTANAS = [
  { id: 'vivo', texto: 'En vivo', icono: '●' },
  { id: 'historial', texto: 'Historial', icono: '☰' },
  { id: 'metricas', texto: 'Métricas', icono: '▤' },
  { id: 'sistema', texto: 'Sistema', icono: 'ⓘ' },
]

function Indicador({ ok, texto, detalle }) {
  return (
    <span className={`indicador ${ok ? 'ok' : 'mal'}`} title={detalle}>
      <span className="punto" /> {texto}
    </span>
  )
}

export default function App() {
  const ruta = useRuta()
  const { datos, error, actualizado } = useEstado()

  const servidorOk = datos !== null && error === null
  const esp32Ok = servidorOk && datos.esp32_conectado
  const robotOk =
    servidorOk && datos.ms_desde_consulta_robot !== null && datos.ms_desde_consulta_robot < ROBOT_SIN_CONSULTA_MS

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

      <nav className="pestanas" aria-label="Secciones">
        {PESTANAS.map((p) => (
          <a key={p.id} href={`#/${p.id}`} className={ruta === p.id ? 'activa' : ''} aria-current={ruta === p.id ? 'page' : undefined}>
            <span className="icono" aria-hidden="true">
              {p.icono}
            </span>
            {p.texto}
          </a>
        ))}
      </nav>

      {ruta === 'vivo' && (
        <EnVivo datos={datos} error={error} actualizado={actualizado} servidorOk={servidorOk} esp32Ok={esp32Ok} />
      )}
      {ruta === 'historial' && <Historial />}
      {ruta === 'metricas' && <Metricas />}
      {ruta === 'sistema' && <Sistema />}
    </div>
  )
}
