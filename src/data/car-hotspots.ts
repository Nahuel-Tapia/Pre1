export interface HotspotSpec {
  label: string
  value: string
}

export interface OrbitPinConfig {
  /** Frame index (0..47) where this part faces the camera most directly */
  anchorFrame: number
  /** Visible frame window half-width around anchorFrame */
  visibleSpan: number
  /** Horizontal anchor (%) at anchorFrame */
  baseX: number
  /** Vertical anchor (%) at anchorFrame */
  baseY: number
  /** Horizontal orbital shift (% per frame away from anchorFrame) */
  driftX: number
}

export interface Hotspot {
  id: string
  label: string
  icon: string
  posX: string
  posY: string
  targetFrame: number
  viewMode: "exterior" | "interior"
  angleLabel: string
  orbitPin?: OrbitPinConfig
  description: string
  specs: HotspotSpec[]
}

export const carHotspots: Hotspot[] = [
  {
    id: "faros",
    label: "Faros LED",
    icon: "💡",
    posX: "46%",
    posY: "50%",
    targetFrame: 12,
    viewMode: "exterior",
    angleLabel: "Vista frontal 3/4",
    orbitPin: {
      anchorFrame: 12,
      visibleSpan: 14,
      baseX: 46,
      baseY: 50,
      driftX: -1.65,
    },
    description: "Iluminación Full LED con firma lumínica exclusiva y función Follow me home.",
    specs: [
      { label: "Tipo", value: "Full LED" },
      { label: "DRL", value: "LED integrado" },
      { label: "Traseras", value: "Barra LED Ice Crystal" },
      { label: "Follow me home", value: "Sí" },
    ],
  },
  {
    id: "motor",
    label: "Motor Eléctrico",
    icon: "⚡",
    posX: "50%",
    posY: "58%",
    targetFrame: 0,
    viewMode: "exterior",
    angleLabel: "Vista frontal",
    orbitPin: {
      anchorFrame: 0,
      visibleSpan: 13,
      baseX: 50,
      baseY: 58,
      driftX: -1.4,
    },
    description: "Motor síncrono de imán permanente con plataforma e-Platform 3.0 de BYD.",
    specs: [
      { label: "Potencia", value: "65 kW (87 cv)" },
      { label: "Torque", value: "175 Nm" },
      { label: "Tracción", value: "Delantera (FWD)" },
      { label: "Vel. Máxima", value: "150 km/h" },
    ],
  },
  {
    id: "interior",
    label: "Interior & Tech",
    icon: "📱",
    posX: "50%",
    posY: "42%",
    targetFrame: 0,
    viewMode: "interior",
    angleLabel: "Cabina GL",
    description: "Cabina Ocean Chic versión GL en eco-cuero bitono negro y gris, pantalla rotativa de 10.1\", tablero digital 7\" y asientos con ajuste manual.",
    specs: [
      { label: "Pantalla", value: "10.1\" táctil rotativa" },
      { label: "Conectividad", value: "Apple CarPlay & Android Auto" },
      { label: "Cluster", value: "Digital 7\" · Comando \"Hi, BYD\"" },
      { label: "Puertos y Tapizado", value: "USB-A / USB-C · Eco-cuero" },
    ],
  },
  {
    id: "bateria",
    label: "Batería Blade",
    icon: "🔋",
    posX: "50%",
    posY: "69%",
    targetFrame: 24,
    viewMode: "exterior",
    angleLabel: "Perfil lateral",
    orbitPin: {
      anchorFrame: 24,
      visibleSpan: 13,
      baseX: 50,
      baseY: 69,
      driftX: -0.95,
    },
    description: "Tecnología exclusiva BYD Blade Battery (LFP) versión GL integrada en el piso con máxima seguridad y durabilidad.",
    specs: [
      { label: "Capacidad (GL)", value: "30,08 kWh" },
      { label: "Autonomía", value: "Hasta 280 km (NEDC)" },
      { label: "Carga DC", value: "Hasta 65 kW" },
      { label: "30→80%", value: "~30 minutos" },
    ],
  },
  {
    id: "seguridad",
    label: "Seguridad",
    icon: "🛡️",
    posX: "58%",
    posY: "42%",
    targetFrame: 36,
    viewMode: "exterior",
    angleLabel: "Vista trasera 3/4",
    orbitPin: {
      anchorFrame: 36,
      visibleSpan: 13,
      baseX: 58,
      baseY: 42,
      driftX: -1.4,
    },
    description: "Estructura de alta rigidez con 6 airbags, cámara HD y sistemas ADAS de asistencia al conductor.",
    specs: [
      { label: "Airbags", value: "6 (front + lat + cortina)" },
      { label: "Estabilidad", value: "ABS + EBD + ESC + TCS" },
      { label: "ADAS", value: "AEB + ACC + LCC" },
      { label: "Cámara", value: "Trasera HD con guías" },
    ],
  },
]
