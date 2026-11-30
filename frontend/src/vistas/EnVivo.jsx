// =====================================================================
//  Pestaña "En vivo": la ronda en este momento (pasos F1 y F2).
//  Todo sale de GET /api/estado (ver frontend/README.md); App.jsx lo
//  consulta cada segundo y lo pasa aquí.
// =====================================================================
import { ESTADOS, ORDENES, infoEstado } from '../textos.js'
import { Pista } from '../pista/Pista.jsx'
import { entregadoA } from '../pista/geometria.js'

function Progreso({ estado }) {
  // Los estados de la estación B (no usada) cuentan como el último paso: el regreso.
  const indice = ESTADOS.findIndex((e) => e.id === estado)
  const actual = indice === -1 && estado?.endsWith('_B') ? ESTADOS.length - 1 : indice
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

export function EnVivo({ datos, error, actualizado, servidorOk, esp32Ok }) {
  const esp32 = datos?.esp32 ?? null
  const orden = datos ? ORDENES[datos.robot.orden] : null
  const estado = esp32 ? infoEstado(esp32.estado) : null

  return (
    <>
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
            <h2>Paquete de la estación A</h2>
            <p className="grande">
              {esp32.estado === 'EN_BODEGA' ? '—' : entregadoA(esp32.estado) ? '✔ Entregado' : 'Pendiente'}
            </p>
            <p className="tenue">
              {esp32.estado === 'EN_BODEGA' ? 'Sin ronda en curso' : 'Lo mismo que el LED de la estación (rojo / verde)'}
            </p>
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
    </>
  )
}
