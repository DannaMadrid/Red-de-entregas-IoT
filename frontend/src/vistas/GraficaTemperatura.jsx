// =====================================================================
//  Gráfica de temperatura de la bodega (una serie: no lleva leyenda, el
//  título la nombra). Línea de 2 px, umbral punteado, puntos rojos donde
//  sonó la alarma, cruz + globo al pasar el dedo o el ratón y una tabla
//  para quien no pueda ver la gráfica. Cálculos en graficaTemperatura.js.
// =====================================================================
import { useRef, useState } from 'react'
import { hora } from '../formato.js'
import { masCercano, prepararGrafica } from './graficaTemperatura.js'

const CAJA = { ancho: 600, alto: 220, margen: { arriba: 12, derecha: 14, abajo: 28, izquierda: 38 } }

export function GraficaTemperatura({ muestras, umbral }) {
  const svgRef = useRef(null)
  const [indice, setIndice] = useState(null)
  const g = prepararGrafica(muestras, { ...CAJA, umbral })

  if (!g) return <p className="tenue">Sin datos de temperatura todavía: aparecen cuando el ESP32 envía lecturas del DHT22.</p>

  function alMover(evento) {
    const caja = svgRef.current.getBoundingClientRect()
    const x = ((evento.clientX - caja.left) / caja.width) * CAJA.ancho
    setIndice(masCercano(g.puntos, x))
  }

  const p = indice !== null ? g.puntos[indice] : null
  // El globo se pone al lado contrario del borde más cercano para no salirse.
  const globoX = p ? (p.x > CAJA.ancho / 2 ? p.x - 132 : p.x + 10) : 0

  return (
    <>
      <svg
        ref={svgRef}
        className="grafica"
        viewBox={`0 0 ${CAJA.ancho} ${CAJA.alto}`}
        role="img"
        aria-label={`Temperatura de la bodega: ${g.puntos.length} muestras entre ${g.yMin} y ${g.yMax} °C`}
        onPointerMove={alMover}
        onPointerDown={alMover}
        onPointerLeave={() => setIndice(null)}
      >
        {/* Rejilla y eje Y (discretos) */}
        {g.ticksY.map((t) => {
          const y = g.area.y0 + ((g.yMax - t) / (g.yMax - g.yMin)) * (g.area.y1 - g.area.y0)
          return (
            <g key={t}>
              <line className="rejilla" x1={g.area.x0} x2={g.area.x1} y1={y} y2={y} />
              <text className="eje" x={g.area.x0 - 6} y={y + 4} textAnchor="end">
                {t}°
              </text>
            </g>
          )
        })}
        {g.ticksX.map((t) => (
          <text key={t.ms} className="eje" x={t.x} y={CAJA.alto - 8} textAnchor="middle">
            {hora(t.ms).slice(0, 5)}
          </text>
        ))}

        {/* Umbral de alarma */}
        <line className="umbral" x1={g.area.x0} x2={g.area.x1} y1={g.yUmbral} y2={g.yUmbral} />
        <text className="eje umbral-texto" x={g.area.x1} y={g.yUmbral - 5} textAnchor="end">
          alarma {umbral} °C
        </text>

        {/* La serie */}
        <path className="serie" d={g.ruta} />
        {g.puntos.length === 1 && <circle className="punto-serie" cx={g.puntos[0].x} cy={g.puntos[0].y} r="4" />}
        {g.puntos
          .filter((m) => m.alarma)
          .map((m) => (
            <circle key={m.recibido_ms} className="punto-alarma" cx={m.x} cy={m.y} r="4" />
          ))}

        {/* Cruz + globo */}
        {p && (
          <g className="globo" pointerEvents="none">
            <line className="cruz" x1={p.x} x2={p.x} y1={g.area.y0} y2={g.area.y1} />
            <circle className="punto-serie" cx={p.x} cy={p.y} r="4.5" />
            <rect x={globoX} y={g.area.y0} width="122" height={p.alarma ? 50 : 36} rx="6" />
            <text x={globoX + 10} y={g.area.y0 + 15}>
              {hora(p.recibido_ms)}
            </text>
            <text x={globoX + 10} y={g.area.y0 + 30} className="valor">
              {p.temperatura.toFixed(1)} °C
            </text>
            {p.alarma && (
              <text x={globoX + 10} y={g.area.y0 + 44} className="alarma">
                ⚠ alarma
              </text>
            )}
          </g>
        )}
      </svg>

      <details className="tabla-datos">
        <summary>Ver como tabla</summary>
        <table>
          <thead>
            <tr>
              <th>Hora</th>
              <th>Temperatura</th>
              <th>Alarma</th>
            </tr>
          </thead>
          <tbody>
            {[...g.puntos].reverse().map((m) => (
              <tr key={m.recibido_ms}>
                <td>{hora(m.recibido_ms)}</td>
                <td>{m.temperatura.toFixed(1)} °C</td>
                <td>{m.alarma ? 'Sí' : 'No'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}
