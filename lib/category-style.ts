import {
  BanknoteIcon,
  BrainIcon,
  BusIcon,
  CarIcon,
  CoffeeIcon,
  DumbbellIcon,
  FilmIcon,
  FuelIcon,
  Gamepad2Icon,
  GiftIcon,
  GraduationCapIcon,
  HeartPulseIcon,
  HomeIcon,
  LandmarkIcon,
  MusicIcon,
  PawPrintIcon,
  PillIcon,
  PlaneIcon,
  RepeatIcon,
  ScissorsIcon,
  ShirtIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  SmartphoneIcon,
  StoreIcon,
  TagIcon,
  TicketIcon,
  UtensilsIcon,
  WifiIcon,
  WineIcon,
  WrenchIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react";

export type TileColor =
  | "orange"
  | "blue"
  | "yellow"
  | "indigo"
  | "green"
  | "purple"
  | "red"
  | "pink"
  | "teal"
  | "gray";

/** Degradado 180deg, sombra y color del glifo de cada tile (seccion 2.6) */
export const TILE_COLORS: Record<
  TileColor,
  { from: string; to: string; shadow: string | null; glyph: string }
> = {
  orange: { from: "#FFB340", to: "#FF8A00", shadow: "rgba(255,138,0,.6)", glyph: "#fff" },
  blue: { from: "#5AC8FA", to: "#1E8FE0", shadow: "rgba(30,143,224,.6)", glyph: "#fff" },
  yellow: { from: "#FFE066", to: "#F5B800", shadow: "rgba(245,184,0,.5)", glyph: "#3A2A00" },
  indigo: { from: "#8C95FF", to: "#4F5BF0", shadow: "rgba(79,91,240,.6)", glyph: "#fff" },
  green: { from: "#5FE07F", to: "#24A846", shadow: "rgba(36,168,70,.6)", glyph: "#fff" },
  purple: { from: "#9A66F5", to: "#5B22C4", shadow: "rgba(91,34,196,.6)", glyph: "#fff" },
  red: { from: "#FF8E88", to: "#E5484D", shadow: "rgba(229,72,77,.6)", glyph: "#fff" },
  pink: { from: "#FF8FB3", to: "#E0457B", shadow: "rgba(224,69,123,.6)", glyph: "#fff" },
  teal: { from: "#4FD1C5", to: "#13969C", shadow: "rgba(19,150,156,.6)", glyph: "#fff" },
  gray: { from: "#6E6E75", to: "#48484E", shadow: null, glyph: "#fff" },
};

/** `color`: un tono del sistema ("orange") o cualquier hex elegido por el usuario */
export type CategoryStyle = { icon: LucideIcon | null; color: TileColor | string };

export const FALLBACK_CATEGORY_STYLE: CategoryStyle = { icon: null, color: "gray" };

/**
 * Estilo por categoria: el color y el icono del tile salen de aqui y de
 * ningun otro lado. Las categorias son texto libre del usuario, asi que se
 * empata por nombre normalizado (sin acentos, minusculas). Solo hay
 * entradas para categorias que ya existen en la app; una categoria nueva
 * sin entrada cae al tile gris con la inicial del comercio.
 */
const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  gasolina: { icon: FuelIcon, color: "blue" },
  desayunos: { icon: UtensilsIcon, color: "yellow" },
  salidas: { icon: WineIcon, color: "purple" },
  renta: { icon: HomeIcon, color: "indigo" },
  psicologa: { icon: BrainIcon, color: "indigo" },
  sueldo: { icon: BanknoteIcon, color: "green" },
  // Principales sugeridas (lib/category-catalog.ts)
  restaurantes: { icon: UtensilsIcon, color: "orange" },
  supermercado: { icon: ShoppingCartIcon, color: "green" },
  conveniencia: { icon: StoreIcon, color: "yellow" },
  transporte: { icon: BusIcon, color: "blue" },
  entretenimiento: { icon: TicketIcon, color: "purple" },
  suscripciones: { icon: RepeatIcon, color: "indigo" },
  compras: { icon: ShoppingBagIcon, color: "purple" },
  salud: { icon: HeartPulseIcon, color: "green" },
  hogar: { icon: HomeIcon, color: "indigo" },
  servicios: { icon: ZapIcon, color: "yellow" },
  viajes: { icon: PlaneIcon, color: "blue" },
  educacion: { icon: GraduationCapIcon, color: "orange" },
  mascotas: { icon: PawPrintIcon, color: "orange" },
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function getCategoryStyle(categoryName: string | null | undefined): CategoryStyle {
  if (!categoryName) return FALLBACK_CATEGORY_STYLE;
  return CATEGORY_STYLES[normalize(categoryName)] ?? FALLBACK_CATEGORY_STYLE;
}

// ---------------------------------------------------------------------------
// Color e icono elegidos por el usuario (categories.color / categories.icon)
// ---------------------------------------------------------------------------

/** Orden en que se ofrecen los colores al editar una categoria */
export const TILE_COLOR_OPTIONS: TileColor[] = [
  "orange", "yellow", "green", "teal", "blue", "indigo", "purple", "pink", "red", "gray",
];

/** Iconos que el usuario puede elegir; la clave es lo que se guarda */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  utensils: UtensilsIcon,
  coffee: CoffeeIcon,
  wine: WineIcon,
  cart: ShoppingCartIcon,
  store: StoreIcon,
  bag: ShoppingBagIcon,
  shirt: ShirtIcon,
  gift: GiftIcon,
  bus: BusIcon,
  car: CarIcon,
  fuel: FuelIcon,
  plane: PlaneIcon,
  home: HomeIcon,
  zap: ZapIcon,
  wifi: WifiIcon,
  phone: SmartphoneIcon,
  repeat: RepeatIcon,
  ticket: TicketIcon,
  film: FilmIcon,
  music: MusicIcon,
  game: Gamepad2Icon,
  health: HeartPulseIcon,
  pill: PillIcon,
  gym: DumbbellIcon,
  scissors: ScissorsIcon,
  paw: PawPrintIcon,
  school: GraduationCapIcon,
  brain: BrainIcon,
  wrench: WrenchIcon,
  bank: LandmarkIcon,
  cash: BanknoteIcon,
  tag: TagIcon,
};

/** Color valido para una categoria: un tono del sistema o un hex #RRGGBB */
export function isCategoryColor(value: unknown): value is string {
  return typeof value === "string" && (value in TILE_COLORS || /^#[0-9a-f]{6}$/i.test(value));
}

/** El color guardado tal cual (tono o hex); null si no es valido */
export function tileColorFrom(value: string | null | undefined): TileColor | string | null {
  return isCategoryColor(value) ? value : null;
}

/** Clave del icono de un estilo por defecto, para precargar el editor */
export function iconKeyOf(icon: LucideIcon | null): string | null {
  if (!icon) return null;
  return Object.entries(CATEGORY_ICONS).find(([, value]) => value === icon)?.[0] ?? null;
}

/**
 * Estilo final: lo que el usuario eligio gana al catalogo por nombre. Con
 * color pero sin icono, el tile muestra la inicial en ese color.
 */
export function resolveCategoryStyle(
  categoryName: string | null | undefined,
  custom?: { color?: string | null; icon?: string | null } | null
): CategoryStyle {
  const base = getCategoryStyle(categoryName);
  if (!custom) return base;
  const icon = custom.icon ? (CATEGORY_ICONS[custom.icon] ?? base.icon) : base.icon;
  const color = tileColorFrom(custom.color) ?? base.color;
  return { icon, color };
}

export function normalizeCategoryName(value: string): string {
  return normalize(value);
}
