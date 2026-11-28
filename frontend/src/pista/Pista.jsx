// =====================================================================
//  Mapa de la maqueta (vista desde arriba) con el carro moviéndose
//  según el estado de la ronda que reporta el ESP32.
//  Las medidas están en cm (geometria.js): 1 unidad del SVG = 1 cm.
// =====================================================================
import { useAvance } from './useAvance.js'
import { LUGARES, TRAZO, barreraArriba, led, puntoEn } from './geometria.js'

const COLOR_LED = { APAGADO: '#cbd2d9', ROJO: '#e12d39', VERDE: '#27ab83' }
const COLOR_ORDEN = { NORMAL: '#27ab83', LENTO: '#f0b429', DETENERSE: '#e12d39' }

/** Componente para la página: anima el carro. */
export function Pista({ esp32, conectado, orden }) {
  const avanzado = useAvance(esp32?.estado, orden)
  return <MapaPista esp32={esp32} conectado={conectado} orden={orden} avanzado={avanzado} />
}

/** El dibujo en sí, sin animación (recibe la posición ya calculada). */
export function MapaPista({ esp32, conectado, orden, avanzado }) {
  const estado = esp32?.estado ?? 'EN_BODEGA'
  const carro = avanzado === null || avanzado === undefined ? null : puntoEn(avanzado)
  const colorCarro = conectado ? COLOR_ORDEN[orden] ?? '#7b8794' : '#9aa5b1'

  return (
    <figure className="pista">
      <svg viewBox="-2 -2 104 74" role="img" aria-label={`Mapa de la pista. Estado: ${estado}`}>
        {/* Cartulina */}
        <rect x="0" y="0" width="100" height="70" rx="2" className="cartulina" />

        {/* Pista: franja clara, zona de lluvia encima y la línea negra de 2,5 cm */}
        <path d={TRAZO} className="via" />
        <ZonaLluvia mojado={Boolean(esp32?.mojado)} />
        <path d={TRAZO} className="linea" />
        <Flechas />

        {/* Bodega con su display y su termómetro */}
        <Bodega esp32={esp32} />
        <Barrera arriba={barreraArriba(estado)} />

        {/* Estaciones (los sensores se iluminan cuando detectan el carro) */}
        <Estacion
          letra="A" x={56} led={led(estado, 'A')}
          ultrasonicoX={70} fotoceldaX={64}
          ultrasonicoActivo={estado === 'APROXIMANDO_A'} fotoceldaActiva={estado === 'EN_ESTACION_A'}
        />
        <Estacion
          letra="B" x={32} led={led(estado, 'B')}
          ultrasonicoX={46} fotoceldaX={42}
          ultrasonicoActivo={estado === 'APROXIMANDO_B'} fotoceldaActiva={estado === 'EN_ESTACION_B'}
        />

        {/* El carro */}
        {carro && <Carro x={carro.x} y={carro.y} angulo={carro.angulo} color={colorCarro} />}
      </svg>
      <figcaption>
        Posición aproximada según el estado de la ronda (el sistema sabe en qué tramo está el carro, no su
        posición exacta). Color del carro: la orden al robot.
      </figcaption>
    </figure>
  )
}

function Flechas() {
  // Pequeñas flechas que muestran el sentido horario
  return [30, 75, 160, 200].map((s) => {
    const p = puntoEn(s)
    return (
      <polygon
        key={s}
        points="-1.6,-1.4 1.6,0 -1.6,1.4"
        className="flecha"
        transform={`translate(${p.x} ${p.y}) rotate(${p.angulo})`}
      />
    )
  })
}

function ZonaLluvia({ mojado }) {
  const desde = puntoEn(LUGARES.lluviaDesde)
  const hasta = puntoEn(LUGARES.lluviaHasta)
  return (
    <g className={`lluvia ${mojado ? 'mojada' : ''}`}>
      <rect x={desde.x - 6} y={desde.y - 2} width="12" height={hasta.y - desde.y + 4} rx="2" className="zona" />
      {/* Sensor de lluvia (x 73–81, y 27–36) */}
      <rect x="73" y="27" width="8" height="9" rx="1" className="sensor" />
      <path d="M77 29 C 75.5 31.5, 75.2 33, 77 34 C 78.8 33, 78.5 31.5, 77 29 Z" className="gota" />
      <text x="77" y="38.8" className="rotulo">lluvia</text>
    </g>
  )
}

function Bodega({ esp32 }) {
  const alarma = Boolean(esp32?.alarma)
  const temperatura = esp32?.temperatura
  return (
    <g className={`bodega ${alarma ? 'alarma' : ''}`}>
      <rect x="30" y="22" width="26" height="13" rx="1.5" className="caja" />
      <text x="38.5" y="27.5" className="titulo">Bodega</text>
      <text x="38.5" y="32" className="dato">
        {temperatura != null ? `${temperatura.toFixed(1)} °C` : '— °C'}
        {alarma ? ' ⚠' : ''}
      </text>
      {/* Display de 7 segmentos: paquetes pendientes */}
      <rect x="47" y="24" width="7" height="9" rx="0.8" className="display" />
      <text x="50.5" y="31.4" className="digito7">{esp32?.paquetes ?? '-'}</text>
    </g>
  )
}

function Barrera({ arriba }) {
  // Poste en (60, 22); el brazo cruza la línea (y = 10). Visto desde arriba,
  // al subir el brazo "se acorta" hasta quedar casi en el poste.
  return (
    <g className={`barrera ${arriba ? 'arriba' : ''}`}>
      <g className="brazo">
        <rect x="59.2" y="4.5" width="1.6" height="17.5" rx="0.6" className="palo" />
        <rect x="59.2" y="7" width="1.6" height="2" className="franja" />
        <rect x="59.2" y="11.5" width="1.6" height="2" className="franja" />
        <rect x="59.2" y="16" width="1.6" height="2" className="franja" />
      </g>
      <circle cx="60" cy="22" r="1.6" className="poste" />
      <text x="63.5" y="21.5" className="rotulo izq">{arriba ? 'LIBRE' : 'PARE'}</text>
    </g>
  )
}

function Estacion({ letra, x, led: colorLed, ultrasonicoX, fotoceldaX, ultrasonicoActivo, fotoceldaActiva }) {
  return (
    <g className="estacion">
      <rect x={x} y="38" width="16" height="10" rx="1.5" className="caja" />
      <text x={x + 5} y="45.3" className="letra">{letra}</text>
      {/* LED de la estación (rojo pendiente, verde entregado) */}
      <circle cx={x + 11.5} cy="42.5" r="2" fill={COLOR_LED[colorLed]} className="led" />
      {/* Ultrasónico en la cara frontal */}
      <g className={`ultrasonico ${ultrasonicoActivo ? 'activo' : ''}`}>
        <rect x={ultrasonicoX - 1.5} y="47.4" width="3" height="1.4" rx="0.3" />
        {ultrasonicoActivo && <path d={`M ${ultrasonicoX - 2} 50.5 Q ${ultrasonicoX} 52.5 ${ultrasonicoX + 2} 50.5`} className="onda" />}
      </g>
      {/* Fotocelda junto a la línea */}
      <circle cx={fotoceldaX} cy="57" r="1.1" className={`fotocelda ${fotoceldaActiva ? 'activa' : ''}`} />
    </g>
  )
}

function Carro({ x, y, angulo, color }) {
  // mBot visto desde arriba (17 x 13 cm en la realidad; aquí un poco más chico para que se lea)
  return (
    <g className="carro" transform={`translate(${x} ${y}) rotate(${angulo})`}>
      <rect x="-5" y="-4.6" width="3" height="1.4" rx="0.4" className="rueda" />
      <rect x="-5" y="3.2" width="3" height="1.4" rx="0.4" className="rueda" />
      <rect x="-6" y="-3.6" width="12" height="7.2" rx="1.8" fill={color} className="cuerpo" />
      <polygon points="3,-1.8 5.4,0 3,1.8" className="frente" />
    </g>
  )
}
