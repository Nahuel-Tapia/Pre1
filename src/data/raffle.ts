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
  framesBasePath: string
  frameCount: number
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
  description?: string
}

export interface ImpactHighlight {
  value: string
  label: string
  detail: string
}

export interface PressArticle {
  id: string
  source: string
  category: string
  date: string
  title: string
  summary: string
  quote: string
  quoteAuthor: string
  highlights: string[]
  url: string
}

export const raffle = {
  brand: "Club Huazihul",
  fullClubName: "Huazihul San Juan Rugby Club",
  siteUrl: "https://sorteohuazihul.vercel.app",
  motto: "Cacique desde 1927",
  instagramUrl: "https://www.instagram.com/clubhuazihul",
  instagramHandle: "@clubhuazihul",
  // Número oficial de WhatsApp del club (con código de país sin +, ej. "5492644123456"). Si está vacío, el botón flotante deriva a Instagram oficial.
  whatsappNumber: "",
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
  ogImage: "/og-portada.jpg",
  interiorImage: "/premio-interior.webp",
  interiorSideImage: "/premio-interior-lateral.webp",
  prizeSupplier: {
    name: "Valdivia Automotores",
    logo: "/valdivia-automotores.png",
  },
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
      image: "/cars/360/green/00.webp",
      framesBasePath: "/cars/360/green",
      frameCount: 48,
      video: "/videos/360_verde.mp4",
    },
    {
      id: "white",
      name: "Blanco Perla",
      hex: "#F5F0E8",
      glowRgba: "rgba(245, 240, 232, 0.25)",
      image: "/cars/360/white/00.webp",
      framesBasePath: "/cars/360/white",
      frameCount: 48,
      video: "/videos/360_blanco.mp4",
    },
    {
      id: "black",
      name: "Negro Azabache",
      hex: "#1A1A1A",
      glowRgba: "rgba(30, 37, 50, 0.14)",
      image: "/cars/360/black/00.webp",
      framesBasePath: "/cars/360/black",
      frameCount: 48,
      video: "/videos/360_negro.mp4",
    },
    {
      id: "blue",
      name: "Celeste Cielo",
      hex: "#A3C4E0",
      glowRgba: "rgba(130, 175, 212, 0.20)",
      image: "/cars/360/blue/00.webp",
      framesBasePath: "/cars/360/blue",
      frameCount: 48,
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
        "Al retirarse el caudal, quedó al descubierto la verdadera dimensión de los daños: base y carpeta de césped sintético de cancha de hockey totalmente afectadas y canchas de rugby devastadas, todo producto de toneladas de barro arcilloso en sus superficies; cercos y cimientos perimetrales destruidos, caminos perimetrales socavados, instalaciones eléctricas afectadas. Las divisiones infantiles y juveniles de hockey y rugby quedaron temporalmente sin su segundo hogar.",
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
      title: "Adquisición de carpeta de césped sintético de hockey, movimiento de suelo, nivelación, compactación y resiembra de canchas",
      percentage: 50,
      description:
        "Compra de nueva cancha de hockey de césped sintético, preparación de base y compactación, extracción mecánica de sedimentos, aireado profundo, nivelación y sembrado de césped deportivo en canchas afectadas.",
    },
    {
      title: "Realización de drenajes pluviales, defensas contra el agua y canalización de agua, movimiento de suelo de canchas y resembrado",
      percentage: 30,
    },
    {
      title: "Cercos perimetrales, luminarias, infraestructura y equipamiento para infantiles",
      percentage: 20,
      description:
        "Reposición y colocación de cierre perimetral de canchas, alambrados, tableros eléctricos seguros, luminarias, tribunas y elementos de entrenamiento para divisiones infantiles.",
    },
  ] as ReconstructionItem[],
  impactHighlights: [
    {
      value: "Hasta $350 M",
      label: "Presupuesto estimado",
      detail: "Inversión total proyectada para recuperar las canchas e instalaciones afectadas.",
    },
    {
      value: "~USD 130.000",
      label: "Nuevo sintético de hockey",
      detail: "Cerca de $194 millones solo para reemplazar la carpeta sintética irrecuperable.",
    },
    {
      value: "26 Nov 2026",
      label: "Temporal en San Juan",
      detail: "Lluvias bajo alerta naranja anegaron la cancha 3 de rugby y el sintético de hockey.",
    },
    {
      value: "Bono Centenario",
      label: "Rumbo a los 100 años",
      detail: "2.000 números solidarios para cubrir gran parte de la reconstrucción rumbo a 2027.",
    },
  ] as ImpactHighlight[],
  pressCoverage: [
    {
      id: "prensa-0264noticias",
      source: "0264Noticias",
      category: "Interés General · San Juan",
      date: "1 de diciembre de 2026",
      title: "Huazihul estima que necesita hasta 350 millones de pesos para recuperar las canchas afectadas por el temporal",
      summary:
        "El presidente del club, José Yanzón, detalló que la carpeta de césped sintético de hockey no se puede recuperar y requiere una inversión cercana a USD 130.000 (unos $194 millones). Sumando la aireación de suelos, resembrado de las canchas de rugby y nuevas defensas en el canal para evitar futuras crecientes, el presupuesto total trepa hasta los $350 millones, a financiarse principalmente con el Bono Centenario.",
      quote:
        "“Lamentablemente el sintético no se recupera, tenemos que comprar nuevo sintético para la cancha de hockey, que cuesta alrededor de 130.000 dólares. Con el Bono Centenario creemos que podremos cubrir gran parte del presupuesto.”",
      quoteAuthor: "José Yanzón · Presidente de Club Huazihul",
      highlights: [
        "Presupuesto estimado de hasta $350 millones",
        "Nueva carpeta sintética de hockey: ~USD 130.000 ($194 M)",
        "Nuevos bordos y defensas tras el desborde del canal",
      ],
      url: "https://www.0264noticias.com.ar/noticias/2026/12/01/119166-huazihul-estima-que-necesita-hasta-350000-millones-para-recuperar-las-canchas-afectadas-por-el-temporal",
    },
    {
      id: "prensa-diario-de-cuyo",
      source: "Diario de Cuyo",
      category: "Pasión Deportiva · San Juan",
      date: "27 de noviembre de 2026",
      title: "El temporal golpeó fuerte al Club Huazihul e inundó sus canchas: el pedido solidario de la institución",
      summary:
        "Las intensas precipitaciones del jueves 26 de noviembre afectaron de lleno la infraestructura deportiva del club, siendo la cancha 3 de rugby y el campo de hockey sintético los sectores más perjudicados. Mediante un comunicado oficial, la dirigencia convocó a socios, familias y amigos a sumarse a las jornadas de limpieza y reconstrucción bajo el lema «Juntos vamos a salir adelante».",
      quote:
        "“Sabemos que no es un momento fácil, pero Huazihul tiene casi 100 años de historia y una gran familia que siempre estuvo presente en los momentos difíciles.”",
      quoteAuthor: "Comunicado oficial · Club Huazihul",
      highlights: [
        "Temporal del jueves 26 de noviembre de 2026",
        "Cancha 3 de rugby y sintético de hockey, los sectores más afectados",
        "Cuadrillas solidarias de socios, jugadores y familias",
      ],
      url: "https://www.diariodecuyo.com.ar/pasion-deportiva/el-temporal-golpeo-fuerte-al-club-huazihul-e-inundo-sus-canchas-el-pedido-solidario-la-institucion-n6589767",
    },
  ] as PressArticle[],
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
