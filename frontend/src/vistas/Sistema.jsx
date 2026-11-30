// =====================================================================
//  Pestaña "Sistema" (tipo wiki): cómo funciona la maqueta. Contenido
//  fijo, tomado de CLAUDE.md, frontend/README.md y
//  mini-entregas-iot/include/pines.h. Si cambia el hardware, actualizar aquí.
// =====================================================================

// Montaje actual (2026-11-30): una sola estación (A), sin fotoceldas ni display.
const PASOS_RONDA = [
  { estado: 'EN_BODEGA', disparo: 'Tarjeta RFID autorizada', efecto: 'Barrera arriba · LED A en rojo (paquete pendiente)' },
  { estado: 'SALIDA_AUTORIZADA', disparo: 'El ultrasónico A ve el carro (< 15 cm, 3 lecturas seguidas)', efecto: 'Barrera abajo · robot LENTO' },
  { estado: 'APROXIMANDO_A', disparo: 'El carro sigue frente al ultrasónico A durante 0,5 s', efecto: 'Robot DETENERSE' },
  { estado: 'EN_ESTACION_A', disparo: 'Pulsador A (entrega confirmada)', efecto: 'LED A verde · el robot sigue' },
  { estado: 'ENTREGADO_A', disparo: 'Tarjeta RFID al regresar', efecto: 'Fin de la ronda → EN_BODEGA' },
]

const COMPONENTES = [
  ['Lector RFID RC522', 'Sensor', 'SDA 5 · RST 27 · SPI 18/23/19', 'Control de acceso a la bodega (tarjeta autorizada)'],
  ['Servomotor SG90', 'Actuador', '13', 'Barrera tipo parqueadero: PARE (0°) / LIBRE (90°)'],
  ['Ultrasónico HC-SR04', 'Sensor', 'TRIG 25 · ECHO 34', 'Montado de lado en la estación A: ve pasar el carro y, si se queda 0,5 s, marca la llegada'],
  ['Pulsador', 'Sensor', '17', 'Confirmar la entrega del paquete en la estación A'],
  ['LED rojo / verde', 'Actuador', '12 / 4', 'Paquete pendiente / entregado en la estación A'],
  ['Sensor de lluvia', 'Sensor', '32 (ADC1)', 'Pista mojada: el robot va lento toda la ronda'],
  ['DHT22', 'Sensor', '15', 'Temperatura de la bodega (cadena de frío)'],
  ['Buzzer + transistor', 'Actuador', '2', 'Alarma si la bodega pasa de 30 °C'],
]

const ORDENES = [
  ['DETENERSE', 'rojo', 'El carro está en la bodega o en la estación A'],
  ['LENTO', 'amarillo', 'Se acerca a la estación A, o llovió en esta ronda'],
  ['NORMAL', 'verde', 'En cualquier otro tramo'],
]

export function Sistema() {
  return (
    <div className="sistema">
      <section className="tarjeta">
        <h2>Qué es</h2>
        <p>
          Una red de mini-entregas a escala: un robot mBot sale de una <strong>bodega con control de acceso RFID</strong>,
          entrega un paquete simbólico en la <strong>estación A</strong>, va más lento si la pista está mojada y
          regresa a la bodega. Un <strong>ESP32</strong> lee los sensores de la maqueta, controla los actuadores y lleva
          la lógica de la ronda; un <strong>servidor</strong> en la laptop guarda todo en una base de datos y le dice al
          robot qué hacer; esta página muestra la ronda en vivo, el historial y las métricas.
        </p>
      </section>

      <section className="tarjeta">
        <h2>Arquitectura</h2>
        <div className="arquitectura" role="img" aria-label="ESP32 envía al servidor; el servidor guarda en la base de datos y responde al robot y a la página">
          <div className="bloque">
            <strong>ESP32</strong>
            <span>Sensores, actuadores y máquina de la ronda</span>
          </div>
          <div className="flecha">
            WiFi · cada 1 s<br />
            <code>POST /api/esp32/sync</code>
          </div>
          <div className="bloque central">
            <strong>Servidor (Node + Express)</strong>
            <span>Calcula la orden del robot</span>
            <span className="bd">Base de datos SQLite: eventos y temperatura</span>
          </div>
          <div className="flecha">
            cada 0,2 s · <code>GET /api/robot/estado</code>
            <br />
            cada 1 s · <code>GET /api/estado</code>
          </div>
          <div className="bloque">
            <strong>Robot mBot + página web</strong>
            <span>El robot ve la pista con la cámara (CNN) y obedece la orden; la página la muestra</span>
          </div>
        </div>
        <p className="tenue">
          Todo va por el hotspot del celular (2,4 GHz). Si el ESP32 deja de enviar latidos por 3 s, el robot pasa a modo
          degradado: se detiene 3 s en cada PARE y sigue.
        </p>
      </section>

      <section className="tarjeta">
        <h2>Máquina de estados de la ronda (ESP32)</h2>
        <ol className="maquina">
          {PASOS_RONDA.map((p) => (
            <li key={p.estado}>
              <code className="estado">{p.estado}</code>
              <span className="disparo">→ {p.disparo}</span>
              <span className="tenue">{p.efecto}</span>
            </li>
          ))}
        </ol>
        <p className="tenue">
          Reglas: el pulsador solo cuenta con el carro en la estación; una tarjeta en ruta cierra la ronda (reingreso) y
          guarda las entregas hechas; una segunda lectura justo al salir se ignora; la lluvia en ruta se mantiene hasta
          volver a la bodega. Cada cambio queda guardado como evento en la base de datos.
        </p>
      </section>

      <section className="tarjeta">
        <h2>Órdenes al robot</h2>
        <ul className="ordenes">
          {ORDENES.map(([orden, color, cuando]) => (
            <li key={orden}>
              <span className={`etiqueta ${color}`}>{orden}</span> {cuando}
            </li>
          ))}
        </ul>
        <p className="tenue">
          Además, la salida y la entrega dan una <strong>liberación</strong>: en una señal de PARE el robot solo sigue
          si tiene una nueva. Así la barrera bajada lo detiene al volver.
        </p>
      </section>

      <section className="tarjeta">
        <h2>Sensores y actuadores (ESP32 DevKit)</h2>
        <div className="tabla-ancha">
          <table className="componentes">
            <thead>
              <tr>
                <th>Componente</th>
                <th>Tipo</th>
                <th>Pines</th>
                <th>Para qué</th>
              </tr>
            </thead>
            <tbody>
              {COMPONENTES.map(([nombre, tipo, pines, uso]) => (
                <tr key={nombre}>
                  <td>{nombre}</td>
                  <td>{tipo}</td>
                  <td>{pines}</td>
                  <td>{uso}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
