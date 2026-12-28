import type { ShowcaseStage, ShowcaseStep } from "@qmenut/ui/theme/showcase";

export type MarketId = "es" | "ve";
type Feature = [title: string, body: string];
type Cell = "yes" | "no";
type Market = {
  country: string;
  currency: "EUR" | "USD";
  noun: string;
  // Says what Qmenut is before the hero sells it; also the page title.
  eyebrow: string;
  hero: string;
  subtitle: string;
  description: string;
  // `steps` lets one section play steps from more than one stage, one per feature.
  sections: { title: string; stage?: ShowcaseStage; steps?: ShowcaseStep[]; features: Feature[] }[];
  delivery: { title: string; body: string };
  whatsapp: { contact: string; waitlist: string };
  pricing: { title: string; intro: string; note?: string };
  // `once` marks a plan paid a single time and sold over WhatsApp; the rest are monthly or free.
  plans: {
    name: string;
    description: string;
    price: number;
    highlights: string[];
    featured?: true;
    once?: { whatsapp: string };
  }[];
  faq: [question: string, answer: string][];
  rows: [string, Cell, Cell][];
};

// One line for both markets until Venezuela has its own.
const SUPPORT_WHATSAPP = "34623161631";
export const whatsapp = (text: string): string => `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(text)}`;

// Copy is written out per market: "la carta" and "el menú" differ in gender, so templated nouns break agreement.
const languages = {
  stage: "language",
  title: "Tu carta habla el idioma de quien la abre",
  features: [
    [
      "Habla su idioma",
      "Un turista con el móvil en inglés abre tu carta y la lee en inglés, sin buscar banderitas ni pedir al camarero que traduzca.",
    ],
    [
      "Lo escribes una vez, en castellano",
      "Cada plato nuevo y cada cambio se traducen solos a los idiomas que elijas. Si una traducción no te convence, la corriges y se queda así.",
    ],
    [
      "Las lenguas de aquí, también",
      "Ofrece tu carta en catalán, valenciano o gallego a la vez que en castellano, sin mantener dos cartas.",
    ],
    [
      "Una alergia no se traduce con gestos",
      "Los 14 alérgenos de la normativa europea, con icono y en el idioma de cada cliente. Quien tiene una alergia lo comprueba antes de pedir.",
    ],
  ],
} satisfies Market["sections"][number];

// Venezuela's upkeep story in one place: the rate, then sold-out dishes, then who can change them.
const exchangeRate = {
  stage: "rate",
  // One rate step plays the whole change: the new rate, then every dish price.
  steps: ["rate:1", "soldOut:0", "soldOut:1"],
  title: "Cambia la tasa una vez y todo tu menú se actualiza",
  features: [
    [
      "Precios en dólares y bolívares, sin recalcular ni reimprimir",
      "Mantén tus precios en dólares y muestra su equivalente en bolívares a la tasa que tú decidas. Cuando cambia, la actualizas en el panel y cada plato muestra al momento su nuevo precio.",
    ],
    [
      "¿Se acabó un plato? Diez segundos y listo",
      "Márcalo como agotado, o cambia un precio o un horario, y se ve al momento en tu menú.",
    ],
    [
      "Tu equipo y tus locales",
      "Tu encargado actualiza la tasa y marca los agotados sin acceso a la suscripción ni a los ajustes. Y llevas todos tus locales desde un mismo panel.",
    ],
  ],
} satisfies Market["sections"][number];

const es: Market = {
  country: "España",
  whatsapp: {
    contact: whatsapp("Hola, quiero saber más sobre Qmenut para mi restaurante."),
    waitlist: whatsapp("Hola, quiero que me aviséis cuando lleguen los pedidos de Qmenut."),
  },
  currency: "EUR",
  noun: "carta",
  eyebrow: "Carta digital y web para restaurantes",
  hero: "Tu carta y tu web, a la altura de lo que sirves",
  subtitle:
    "Qmenut crea la web de tu restaurante con tu carta siempre al día: con tu marca y tu dominio, en el idioma de cada cliente.",
  description:
    "Qmenut es la plataforma para restaurantes que publica tu carta en tu propia web, con tu marca, tu dominio y en el idioma de cada cliente.",
  sections: [
    {
      stage: "domain",
      title: "Que te encuentren cuando buscan dónde comer",
      features: [
        [
          "Google y ChatGPT leen tu carta",
          "Cuando alguien pregunta a Google, ChatGPT o Claude dónde comer, leen tus platos, precios y horarios directamente de tu web, no de una foto ni de un PDF.",
        ],
        [
          "Tu web con tu nombre",
          "Tu carta en turestaurante.qmenut.app desde el primer día. Con Business, en tu propio dominio: turestaurante.com.",
        ],
      ],
    },
    languages,
    {
      stage: "templates",
      title: "Que se vea como tu restaurante, no como el de al lado",
      features: [
        ["Menos preguntas en la mesa", "Fotos, variantes, extras y alérgenos en una carta pensada para el móvil."],
        ["Tu marca, tus colores", "Cinco estilos base que adaptas al logo, los colores y las tipografías de tu local."],
        [
          "Vende más de lo que más te deja",
          "Destaca tu especialidad, lo nuevo o lo que más margen te deja, y muestra tus promociones.",
        ],
      ],
    },
    {
      stage: "stamps",
      title: "Que vuelvan, y que reserven",
      features: [
        [
          "Premia a los que vuelven",
          "Tus clientes acumulan sellos y los canjean por recompensas, sin app ni tarjeta de cartón.",
        ],
        [
          "En su pantalla de inicio",
          "Guardan tu web en la pantalla de inicio del móvil, sin descargar nada de una tienda.",
        ],
        [
          "Reservan sin llamarte",
          "Tus clientes reservan mesa desde tu web. Tú decides turnos, mesas y cierres, y les llega la confirmación y un recordatorio por correo.",
        ],
      ],
    },
    {
      stage: "soldOut",
      title: "Tu carta al día, sin depender de nadie",
      features: [
        [
          "Cambias tú, cuando quieras",
          "Edita platos, precios y horarios, y marca lo que se ha agotado. Se ve al momento, sin reimprimir nada.",
        ],
        [
          "Tu equipo y tus locales",
          "Tu equipo marca platos agotados sin acceso a la suscripción ni a los ajustes. Y llevas todos tus locales desde un mismo panel.",
        ],
      ],
    },
    {
      stage: "views",
      title: "Descubre qué platos miran antes de venir",
      features: [
        [
          "Qué miran y qué hacen",
          "Qué platos se consultan más, en qué idiomas y cuántos tocan para llamar o ver cómo llegar.",
        ],
        ["Un resumen en tu correo", "La actividad de tu web llega a tu correo, sin entrar al panel."],
      ],
    },
  ],
  delivery: {
    title: "Pedidos desde tu web, y el cliente sigue siendo tuyo",
    body: "Estamos construyendo pedidos para recoger y a domicilio desde tu propia web: con tu marca, con tus clientes y con el cobro directo a tu cuenta.",
  },
  pricing: {
    title: "Una sola vez, cada mes o gratis",
    intro:
      "Paga una vez y te entregamos la web montada y a tu nombre. Si prefieres no ocuparte del alojamiento, Business es una cuota mensual. Y Basic es gratis, sin tarjeta y sin fecha de fin.",
    note: "El pago único incluye todo lo de Business para un solo local.",
  },
  plans: [
    {
      name: "Pago único",
      description: "Tu web terminada, a tu nombre y sin cuota de Qmenut.",
      price: 1320,
      featured: true,
      once: { whatsapp: whatsapp("Hola, me interesa el pago único de Qmenut para mi restaurante.") },
      highlights: [
        "Mitad al empezar y mitad al entregar",
        "Todo lo de Business, para un local",
        "Cargamos tu carta y aplicamos tu marca",
        "Dominio, alojamiento y datos a tu nombre",
        "Sesión de traspaso y guía para usar la IA con tu carta",
        "14 días de correcciones tras la entrega",
        "Alojamiento y dominio se pagan aparte, a cada proveedor",
      ],
    },
    {
      name: "Business",
      description: "Tu web completa, con tu dominio y tu marca.",
      price: 55,
      highlights: [
        "Todo lo de Basic",
        "Fotos de platos y categorías",
        "Tu carta en 14 idiomas, traducida sola",
        "Tu dominio y tu marca",
        "Fidelización, promociones y estadísticas",
        "Reservas",
        "Pruébalo 14 días sin tarjeta desde el panel",
      ],
    },
    {
      name: "Basic",
      description: "Tu carta en línea, lista para compartir.",
      price: 0,
      highlights: ["Carta con variantes y alérgenos", "Logo y foto de portada", "Contacto completo", "Para un local"],
    },
  ],
  faq: [
    [
      "¿Qué pago aparte con el pago único?",
      "El alojamiento, desde 5 USD al mes, y el dominio, unos 15 € al año. Los pagas directamente a cada proveedor. Si usas mucho la traducción automática, los mapas o las reseñas, esos servicios también pueden tener coste.",
    ],
    [
      "¿Y si algo falla después del pago único?",
      "Durante 14 días corregimos lo que no funcione como acordamos. Después nos puedes contratar por encargo, a nosotros o a quien quieras.",
    ],
    [
      "¿Tengo que quitar la carta impresa?",
      "No. Puedes seguir ofreciéndola en tu local. Qmenut está donde se decide a qué restaurante ir: en el móvil, antes de llegar.",
    ],
    [
      "¿Por qué necesito una web si ya estoy en Instagram y Google?",
      "Instagram y Google ayudan a que te descubran. Tu web reúne tu carta, tus precios y tus horarios al día, sin que nadie tenga que buscarlos entre fotos de hace meses.",
    ],
    [
      "¿No me basta con un PDF?",
      "Un PDF hay que ampliarlo y volver a subirlo cada vez que cambia un precio. En Qmenut cambias el precio en el panel y ya está.",
    ],
    [
      "¿Quién carga mi carta?",
      "Tú, desde el panel: creas tu web gratis, cargas tus platos y se publican al momento. Con el pago único, la cargamos nosotros y tú la revisas antes de publicar.",
    ],
    [
      "¿Necesito conocimientos técnicos?",
      "No. Editas tu carta desde un panel sencillo y, si te atascas, te ayudamos por WhatsApp en horario laboral.",
    ],
    [
      "¿Quién traduce mi carta?",
      "Se traduce sola cada vez que guardas un cambio. Puedes corregir cualquier traducción y se queda como la dejes. Un idioma solo aparece cuando está completo.",
    ],
    [
      "¿Quién indica los alérgenos?",
      "Tú, desde el panel, plato por plato. Qmenut los muestra con su icono y en cada idioma.",
    ],
    [
      "¿De quién es el dominio?",
      "Tuyo. Con el pago único se registra a tu nombre desde el principio. En Business está incluido mientras tengas la suscripción, y si un día te vas, puedes llevártelo.",
    ],
    ["¿Puedo pasar de Basic a Business?", "Sí, cuando quieras y sin perder nada de lo que ya tienes publicado."],
    [
      "¿Tiene pedidos o delivery?",
      "Todavía no. Estamos construyendo pedidos para recoger y a domicilio desde tu propia web.",
    ],
  ],
  rows: [
    ["Carta con variantes y alérgenos", "yes", "yes"],
    ["Logo y foto de portada", "yes", "yes"],
    ["Fotos de platos, categorías y galería", "no", "yes"],
    ["Contacto, mapa, horarios y reseñas de Google", "yes", "yes"],
    ["Panel de edición", "yes", "yes"],
    ["Idiomas con traducción automática", "no", "yes"],
    ["Dominio propio", "no", "yes"],
    ["Estilos y colores de marca", "no", "yes"],
    ["Promociones y fidelización", "no", "yes"],
    ["Reservas", "no", "yes"],
    ["Estadísticas y resumen por correo", "no", "yes"],
    ["Equipo y varios locales", "no", "yes"],
  ],
};

const ve: Market = {
  country: "Venezuela",
  whatsapp: {
    contact: whatsapp("Hola, quiero saber más sobre Qmenut para mi restaurante."),
    waitlist: whatsapp("Hola, quiero que me avisen cuando lleguen los pedidos de Qmenut."),
  },
  currency: "USD",
  noun: "menú",
  eyebrow: "Menú digital y web para restaurantes",
  hero: "Tu menú y tu web, a la altura de lo que sirves",
  subtitle:
    "Qmenut crea la web de tu restaurante con tu menú siempre al día: con tu marca y tu dominio, en dólares y bolívares. Cambias un precio en diez segundos.",
  description:
    "Qmenut es la plataforma para restaurantes que publica tu menú en tu propia web, con tu marca, tu dominio y precios en dólares y bolívares.",
  sections: [
    exchangeRate,
    {
      stage: "domain",
      title: "Que te encuentren cuando buscan dónde comer",
      features: [
        [
          "Google y ChatGPT leen tu menú",
          "Cuando alguien pregunta a Google, ChatGPT o Claude dónde comer, leen tus platos, precios y horarios directamente de tu web, no de una foto ni de un PDF.",
        ],
        [
          "Tu web con tu nombre",
          "Tu menú en turestaurante.qmenut.app desde el primer día. Con Business, en tu propio dominio: turestaurante.com.",
        ],
      ],
    },
    {
      stage: "templates",
      title: "Que se vea como tu restaurante, no como el de al lado",
      features: [
        ["Menos preguntas en la mesa", "Fotos, variantes, extras y alérgenos en un menú pensado para el celular."],
        ["Tu marca, tus colores", "Cinco estilos base que adaptas al logo, los colores y las tipografías de tu local."],
        [
          "Vende más de lo que más te deja",
          "Destaca tu especialidad, lo nuevo o lo que más margen te deja, y muestra tus promociones.",
        ],
      ],
    },
    {
      stage: "stamps",
      title: "Que vuelvan, y que reserven",
      features: [
        [
          "Premia a los que vuelven",
          "Tus clientes acumulan sellos y los canjean por recompensas, sin app ni tarjeta de cartón.",
        ],
        [
          "En su pantalla de inicio",
          "Guardan tu web en la pantalla de inicio del celular, sin descargar nada de una tienda.",
        ],
        [
          "Reservan sin llamarte",
          "Tus clientes reservan mesa desde tu web. Tú decides turnos, mesas y cierres, y les llega la confirmación y un recordatorio por correo.",
        ],
      ],
    },
    {
      stage: "views",
      title: "Descubre qué platos miran antes de venir",
      features: [
        ["Qué miran y qué hacen", "Qué platos se consultan más y cuántos tocan para llamar o ver cómo llegar."],
        ["Un resumen en tu correo", "La actividad de tu web llega a tu correo, sin entrar al panel."],
      ],
    },
  ],
  delivery: {
    title: "Pedidos desde tu web, y el cliente sigue siendo tuyo",
    body: "Estamos construyendo pedidos para llevar y delivery desde tu propia web: con tu marca, con tus clientes y con el cobro directo a tu cuenta.",
  },
  pricing: {
    title: "Un precio fijo cada mes",
    intro:
      "Basic es gratis, sin tarjeta y sin fecha de fin. Business lo pruebas 14 días desde el panel, también sin tarjeta. Los 100 primeros restaurantes pagan precio founder el primer año.",
  },
  plans: [
    {
      name: "Basic",
      description: "Tu menú en línea, listo para compartir.",
      price: 0,
      highlights: [
        "Menú con variantes y alérgenos",
        "Logo y foto de portada",
        "Contacto completo",
        "Precios en dólares y bolívares",
        "Para un local",
      ],
    },
    {
      name: "Business",
      featured: true,
      description: "Tu web completa, con tu dominio y tu marca.",
      price: 55,
      highlights: [
        "Todo lo de Basic",
        "Fotos de platos y categorías",
        "Tu dominio y tu marca",
        "Fidelización y promociones",
        "Estadísticas e idiomas",
        "Reservas",
        "Pruébalo 14 días sin tarjeta desde el panel",
      ],
    },
  ],
  faq: [
    [
      "¿Tengo que quitar el menú impreso?",
      "No. Puedes seguir ofreciéndolo en tu local. Qmenut está donde se decide a qué restaurante ir: en el celular, antes de llegar.",
    ],
    [
      "¿Por qué necesito una web si ya estoy en Instagram y Google?",
      "Instagram y Google ayudan a que te descubran. Tu web reúne tu menú, tus precios y tus horarios al día, sin que nadie tenga que buscarlos entre fotos de hace meses.",
    ],
    [
      "¿No me basta con un PDF?",
      "Un PDF hay que ampliarlo y volver a subirlo cada vez que cambia un precio o la tasa. En Qmenut lo cambias en el panel y listo.",
    ],
    [
      "¿Quién carga mi menú?",
      "Tú, desde el panel: creas tu web gratis, cargas tus platos y se publican al momento. Si lo prefieres, te ayudamos por WhatsApp.",
    ],
    [
      "¿Necesito conocimientos técnicos?",
      "No. Editas tu menú desde un panel sencillo y, si te trancas, te ayudamos por WhatsApp en horario laboral.",
    ],
    [
      "¿Puedo tener mi menú en inglés?",
      "Sí, con Business. Se traduce solo cada vez que guardas un cambio, y puedes corregir cualquier texto.",
    ],
    [
      "¿De quién es el dominio?",
      "Tuyo. En Business está incluido mientras tengas la suscripción, y si un día te vas, puedes llevártelo.",
    ],
    ["¿Puedo pasar de Basic a Business?", "Sí, cuando quieras y sin perder nada de lo que ya tienes publicado."],
    [
      "¿Tiene pedidos o delivery?",
      "Todavía no. Estamos construyendo pedidos para llevar y delivery desde tu propia web.",
    ],
  ],
  rows: [
    ["Menú con variantes y alérgenos", "yes", "yes"],
    ["Logo y foto de portada", "yes", "yes"],
    ["Fotos de platos, categorías y galería", "no", "yes"],
    ["Contacto, mapa, horarios y reseñas de Google", "yes", "yes"],
    ["Panel de edición", "yes", "yes"],
    ["Precios en dólares y bolívares", "yes", "yes"],
    ["Dominio propio", "no", "yes"],
    ["Estilos y colores de marca", "no", "yes"],
    ["Promociones y fidelización", "no", "yes"],
    ["Reservas", "no", "yes"],
    ["Estadísticas y resumen por correo", "no", "yes"],
    ["Idiomas con traducción automática", "no", "yes"],
    ["Equipo y varios locales", "no", "yes"],
  ],
};

export const markets: Record<MarketId, Market> = { es, ve };

// Cloudflare sets CF-IPCountry at the edge; it is absent in local dev, so callers need a fallback.
export const marketFromRequest = (request: Request): MarketId | undefined => {
  const country = request.headers.get("cf-ipcountry");
  if (country === "ES") return "es";
  if (country === "VE") return "ve";
  return undefined;
};

export { showcaseTenants as demos } from "./showcase";
export const adminUrl = "https://admin.qmenut.app";
