export interface PrizeSpec {
  label: string
  value: string
}

export interface CarColor {
  id: string
  name: string
  hex: string
  glowRgba: string
  image: string
  video?: string | null
}

export interface FloodChronicle {
  id: string
  stage: string
  title: string
  quote: string
  story: string
  author: string
  impactMetric: string
  image: string
}

export interface ReconstructionItem {
  title: string
  percentage: number
  description: string
}

export const raffle = {
  brand: "Club Huazihul",
  fullClubName: "Huazihul San Juan Rugby Club",
  motto: "Cacique desde 1927",
  instagramUrl: "https://www.instagram.com/clubhuazihul",
  instagramHandle: "@clubhuazihul",
  title: "Gran Sorteo Solidario Club Huazihul · BYD Dolphin Mini 0km + 2 Motos Eléctricas",
  prizeName: "BYD Dolphin Mini GL",
  prizeYear: 2026,
  // 1ª fecha oficial (si se vende al menos el 70% de los números)
  drawDate: "2027-07-14T21:00:00-03:00",
  drawDateDisplay: "14/07/2027",
  minSalesPercentForFirstDraw: 70,
  // 2ª fecha alternativa si no se alcanza el 70% de ventas
  fallbackDrawDate: "2027-12-11T21:00:00-03:00",
  fallbackDrawDateDisplay: "11/12/2027",
  drawChannel: "Instagram Oficial @clubhuazihul y Predio del Club",
  // Precio escalonado oficial
  ticketBasePrice: 150000,
  earlyBirdPrice: 150000,
  earlyBirdDeadline: "2027-03-31T23:59:59-03:00",
  earlyBirdDeadlineDisplay: "31/03/2027",
  regularPrice: 200000,
  currency: "ARS",
  soldPercentage: 0,
  totalNumbers: 2000,
  heroImage: "/portada.webp",
  ogImage: "/portada.png",
  interiorImage: "/premio-interior.webp",
  prizeSpecs: [
    { label: "Motor", value: "Eléctrico 87cv" },
    { label: "Autonomía", value: "Hasta 280km" },
    { label: "Carga Rápida", value: "30 min (30-80%)" },
    { label: "Versión", value: "GL 0 km" },
  ] as PrizeSpec[],
  secondPrize: {
    name: "BIKE MOTO",
    tagline: "Moto 100% Eléctrica",
    badge: "2º PREMIO",
    image: "/prizes/moto.jpg",
    riderImage: "/prizes/moto.jpg",
    specsImage: "/prizes/moto.jpg",
    specs: [
      { label: "Potencia", value: "499 W" },
      { label: "Batería", value: "48V 20Ah Plomo-Ácido" },
      { label: "Velocidad Máx", value: "29 km/h (3 vel.)" },
      { label: "Tablero", value: "Instrumento LCD Digital" },
      { label: "Conectividad", value: "Altavoz Bluetooth" },
      { label: "Controlador", value: "6 + Tubos" },
    ] as PrizeSpec[],
  },
  thirdPrize: {
    name: "BIKE MOTO",
    tagline: "Moto 100% Eléctrica",
    badge: "3º PREMIO",
    image: "/prizes/moto.jpg",
    specs: [
      { label: "Potencia", value: "499 W" },
      { label: "Batería", value: "48V 20Ah Plomo-Ácido" },
      { label: "Velocidad Máx", value: "29 km/h (3 vel.)" },
      { label: "Tablero", value: "Instrumento LCD Digital" },
    ] as PrizeSpec[],
  },
  carColors: [
    {
      id: "green",
      name: "Verde Lima",
      hex: "#C8D626",
      glowRgba: "rgba(200, 214, 38, 0.16)",
      image: "/cars/dolphin-green.webp",
      video: "/videos/360_verde.mp4",
    },
    {
      id: "white",
      name: "Blanco Perla",
      hex: "#F5F0E8",
      glowRgba: "rgba(245, 240, 232, 0.25)",
      image: "/cars/dolphin-white.webp",
      video: "/videos/360_blanco.mp4",
    },
    {
      id: "black",
      name: "Negro Azabache",
      hex: "#1A1A1A",
      glowRgba: "rgba(30, 37, 50, 0.14)",
      image: "/cars/dolphin-black.webp",
      video: "/videos/360_negro.mp4",
    },
    {
      id: "blue",
      name: "Celeste Cielo",
      hex: "#A3C4E0",
      glowRgba: "rgba(130, 175, 212, 0.20)",
      image: "/cars/dolphin-blue.webp",
      video: "/videos/360_celeste.mp4",
    },
  ] as CarColor[],
  floodChronicles: [
    {
      id: "cronica-1",
      stage: "Capítulo 01 · El Impacto del Temporal",
      title: "El día que el agua cubrió nuestras Haches",
      quote: "“Llegar al club al amanecer y ver los palos de rugby en medio de una laguna de agua y lodo nos partió el alma.”",
      story:
        "Las fuertes inundaciones golpearon de lleno el predio del Huazihul San Juan Rugby Club. En pocas horas, el desborde anegó por completo las canchas principales donde cada semana entrenan y crecen más de 500 niños, jóvenes y planteles de rugby y hockey.",
      author: "Comisión Directiva y Subcomisión de Rugby · Club Huazihul",
      impactMetric: "2 canchas principales bajo el agua y pérdida total del drenaje",
      image: "/huazihul/inundacion-palos.jpg",
    },
    {
      id: "cronica-2",
      stage: "Capítulo 02 · Lo que dejó el agua",
      title: "Toneladas de barro, riego destruido y el club en pausa",
      quote: "“El agua bajó, pero dejó una capa compacta de sedimento que inutilizó el césped, las bombas y los cercos perimetrales.”",
      story:
        "Al retirarse el caudal, quedó al descubierto la verdadera dimensión de los daños: bombas de riego quemadas, tableros eléctricos afectados, alambrados caídos y toneladas de barro arcilloso sobre el campo de juego. Las divisiones infantiles y juveniles se quedaron temporalmente sin su segundo hogar.",
      author: "Equipo de Infraestructura y Mantenimiento · El Cacique",
      impactMetric: "Bombas de riego, luminarias y más de 14.000 m² de suelo afectados",
      image: "/huazihul/inundacion-cancha.jpg",
    },
    {
      id: "cronica-3",
      stage: "Capítulo 03 · El Espíritu Cacique",
      title: "Pala, carretilla y el corazón rojinegro en la cancha",
      quote: "“Como desde 1927, cuando el club nos necesita, la familia del Cacique se pone la camiseta y sale a empujar junta.”",
      story:
        "Jugadores del plantel superior, las chicas de hockey, entrenadores, padres y veteranos se autoconvocaron con palas, botas y carretillas para sacar el barro a pulmón. Ese esfuerzo heroico fue el primer paso, pero la recuperación definitiva requiere maquinaria pesada, nivelación láser, nuevo sistema de bombeo y resiembra total.",
      author: "Jugadores, Socios y Familias Voluntarias de Huazihul",
      impactMetric: "+180 socios y jugadores trabajando en las jornadas solidarias",
      image: "/huazihul/reconstruccion-socios.jpg",
    },
    {
      id: "cronica-4",
      stage: "Capítulo 04 · Ponernos de Pie rumbo al Centenario",
      title: "Cada bono es un metro cuadrado de club que vuelve a latir",
      quote: "“Queremos que los más chicos vuelvan a correr detrás de una guinda y una bocha en una cancha aún mejor que antes.”",
      story:
        "Organizamos este Gran Sorteo Solidario de un BYD Dolphin Mini GL 0km y dos Motos Eléctricas para financiar el 100% de las obras de reconstrucción. Al comprar tu número no solo tenés triple chance de ganar: estás quedando en la historia de quienes levantaron al Cacique después de la inundación.",
      author: "Familia del Huazihul San Juan Rugby Club (1927 - 2027)",
      impactMetric: "100% de lo recaudado auditado para el Fondo de Reconstrucción",
      image: "/huazihul/plantel-cacique.jpg",
    },
  ] as FloodChronicle[],
  reconstructionGoals: [
    {
      title: "Movimiento de Suelo, Nivelación y Resiembra de Canchas",
      percentage: 45,
      description: "Extracción mecánica de sedimento, aireado profundo, nivelación y sembrado de césped deportivo en canchas afectadas.",
    },
    {
      title: "Nuevo Sistema de Riego, Bombas y Drenaje Pluvial",
      percentage: 35,
      description: "Reemplazo de bombas sumergibles dañadas por la inundación y obras de contención/desagüe para prevenir futuros anegamientos.",
    },
    {
      title: "Cercos Perimetrales, Luminarias e Infraestructura para Infantiles",
      percentage: 20,
      description: "Reposición de alambrados, tableros eléctricos seguros y equipamiento deportivo para las divisiones formativas de Rugby y Hockey.",
    },
  ] as ReconstructionItem[],
}

export function getScheduledTicketPrice(nowMs = Date.now()): number {
  const deadlineMs = new Date(raffle.earlyBirdDeadline).getTime()
  if (!isNaN(deadlineMs) && nowMs > deadlineMs) {
    return raffle.regularPrice
  }
  return raffle.earlyBirdPrice
}

export function isEarlyBirdActive(nowMs = Date.now()): boolean {
  const deadlineMs = new Date(raffle.earlyBirdDeadline).getTime()
  return isNaN(deadlineMs) ? true : nowMs <= deadlineMs
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: raffle.currency,
    maximumFractionDigits: 0,
  }).format(value)
}
