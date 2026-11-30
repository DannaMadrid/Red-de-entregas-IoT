// =====================================================================
//  Pestaña "Historial": rondas guardadas en la base de datos y alertas.
//  Lee GET /api/rondas (cada 5 s), GET /api/rondas/:id y GET /api/alertas
//  (ver database/README.md).
// =====================================================================
import { useState } from 'react'
import { useConsulta } from '../api.js'
import { duracion, fechaHora, hora, resumenRonda, textoCierre, textoEvento } from '../formato.js'

const CADA_MS = 5000

function ListaRondas({ alElegir }) {
  const { datos: rondas, error, cargando } = useConsulta('/api/rondas', CADA_MS)
  if (cargando) return <p className="tenue">Cargando rondas…</p>
  if (error && !rondas) return <p className="aviso">No se pudo leer el historial: {error}</p>
  if (!rondas || rondas.length === 0)
    return <p className="tenue">Todavía no hay rondas guardadas. Pasen la tarjeta en la bodega para empezar una.</p>

  return (
    <ul className="lista-rondas">
      {rondas.map((r) => {
        const resumen = resumenRonda(r)
        return (
          <li key={r.id}>
            <button type="button" onClick={() => alElegir(r.id)}>
              <span className="numero">#{r.numero}</span>
              <span className="cuerpo">
                <strong>{fechaHora(r.inicio)}</strong>
                <span className="tenue">
                  {r.cierre === 'EN_CURSO' ? 'En curso' : duracion(r.duracion_ms)} ·{' '}
                  {r.entregas > 0 ? 'entregó en A' : 'sin entrega'}
                </span>
              </span>
              <span className="etiquetas">
                {r.con_lluvia && <span className="etiqueta azul">lluvia</span>}
                <span className={`etiqueta ${resumen.clase}`}>{resumen.texto}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function DetalleRonda({ id, alVolver }) {
  const { datos: r, error, cargando } = useConsulta(`/api/rondas/${encodeURIComponent(id)}`, CADA_MS)
  const volver = (
    <button type="button" className="volver" onClick={alVolver}>
      ← Volver al historial
    </button>
  )
  if (cargando)
    return (
      <>
        {volver}
        <p className="tenue">Cargando ronda…</p>
      </>
    )
  if (!r)
    return (
      <>
        {volver}
        <p className="aviso">No se pudo abrir la ronda: {error}</p>
      </>
    )

  const resumen = resumenRonda(r)
  return (
    <>
      {volver}
      <section className="tarjeta">
        <h2>
          Ronda #{r.numero}
          <span className={`etiqueta ${resumen.clase}`}>{resumen.texto}</span>
          {r.con_lluvia && <span className="etiqueta azul">lluvia</span>}
        </h2>
        <dl className="datos-ronda">
          <div>
            <dt>Salida</dt>
            <dd>{fechaHora(r.inicio)}</dd>
          </div>
          <div>
            <dt>Fin</dt>
            <dd>{r.fin ? hora(r.fin) : '—'}</dd>
          </div>
          <div>
            <dt>Duración</dt>
            <dd>{duracion(r.duracion_ms)}</dd>
          </div>
          <div>
            <dt>Llegada a A</dt>
            <dd>{r.estaciones.A?.llegada ? hora(r.estaciones.A.llegada) : '—'}</dd>
          </div>
          <div>
            <dt>Entrega en A</dt>
            <dd>{r.estaciones.A?.entrega ? hora(r.estaciones.A.entrega) : 'No'}</dd>
          </div>
          <div>
            <dt>Cierre</dt>
            <dd>{textoCierre(r.cierre)}</dd>
          </div>
        </dl>

        <h3>Paso a paso</h3>
        <ol className="linea-tiempo">
          {r.eventos.map((e) => (
            <li key={e.id} className={`ev-${e.tipo.toLowerCase()}`}>
              <span className="hora">{hora(e.recibido_ms)}</span>
              <span className="que">
                {textoEvento(e.tipo)}
                {e.estacion && e.estacion !== '-' && <> · estación {e.estacion}</>}
              </span>
              {e.detalle && <span className="tenue detalle">{e.detalle}</span>}
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}

function Alertas() {
  const { datos: alertas, error } = useConsulta('/api/alertas', CADA_MS)
  return (
    <section className="tarjeta">
      <h2>Alertas recientes</h2>
      {error && !alertas && <p className="aviso">{error}</p>}
      {alertas && alertas.length === 0 && <p className="tenue">Sin alertas: ni tarjetas rechazadas, ni calor, ni lluvia.</p>}
      {alertas && alertas.length > 0 && (
        <ul className="lista-alertas">
          {alertas.map((a) => (
            <li key={a.id} className={`ev-${a.tipo.toLowerCase()}`}>
              <span className="hora">{fechaHora(a.recibido_ms)}</span>
              <span>{textoEvento(a.tipo)}</span>
              {a.detalle && <span className="tenue">{a.detalle}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function Historial() {
  const [elegida, setElegida] = useState(null)
  if (elegida) return <DetalleRonda id={elegida} alVolver={() => setElegida(null)} />
  return (
    <div className="historial">
      <section className="tarjeta">
        <h2>Rondas</h2>
        <ListaRondas alElegir={setElegida} />
      </section>
      <Alertas />
    </div>
  )
}
