import { FrameMaterial, FrameShape, FrameSize } from '@visto/contracts';

export interface SeedVariantData {
  colorName: string;
  colorHex: string;
  sku: string;
  stock: number;
  images: string[];
}

export interface SeedProductData {
  slug: string;
  name: string;
  description: string;
  shape: FrameShape;
  material: FrameMaterial;
  frameSize: FrameSize;
  lensWidth: number;
  bridgeWidth: number;
  templeLength: number;
  frameWidth: number;
  basePrice: number;
  model3dUrl: null;
  variants: SeedVariantData[];
}

export interface SeedCollectionData {
  slug: string;
  name: string;
  description: string;
  productSlugs: string[];
}

const COLORS = {
  NEGRO: { name: 'Negro', hex: '#1A1A1A', code: 'NEG', slug: 'negro' },
  CAREY: { name: 'Carey', hex: '#8B5A2B', code: 'CAR', slug: 'carey' },
  TRANSPARENTE: { name: 'Transparente', hex: '#E8EEF2', code: 'TRA', slug: 'transparente' },
  DORADO: { name: 'Dorado', hex: '#C9A24B', code: 'DOR', slug: 'dorado' },
  PLATEADO: { name: 'Plateado', hex: '#C0C4C8', code: 'PLA', slug: 'plateado' },
  AZUL_MARINO: { name: 'Azul marino', hex: '#1F2A44', code: 'AZU', slug: 'azul-marino' },
  VERDE_OLIVA: { name: 'Verde oliva', hex: '#5B6236', code: 'VER', slug: 'verde-oliva' },
  ROSA_NUDE: { name: 'Rosa nude', hex: '#E3B7A8', code: 'ROS', slug: 'rosa-nude' },
  GRIS_HUMO: { name: 'Gris humo', hex: '#6E7378', code: 'GRI', slug: 'gris-humo' },
  BORDO: { name: 'Bordó', hex: '#6D1F2F', code: 'BOR', slug: 'bordo' },
  COBRE: { name: 'Cobre', hex: '#B87333', code: 'COB', slug: 'cobre' },
} as const;

type ColorKey = keyof typeof COLORS;

function buildVariants(
  skuPrefix: string,
  productSlug: string,
  entries: [ColorKey, number][],
): SeedVariantData[] {
  return entries.map(([colorKey, stock]) => {
    const color = COLORS[colorKey];
    return {
      colorName: color.name,
      colorHex: color.hex,
      sku: `${skuPrefix}-${color.code}`,
      stock,
      images: [
        `/images/products/${productSlug}/${color.slug}-1.jpg`,
        `/images/products/${productSlug}/${color.slug}-2.jpg`,
      ],
    };
  });
}

export const SEED_PRODUCTS: SeedProductData[] = [
  {
    slug: 'aurora',
    name: 'Aurora',
    description:
      'Armazón redondo de acetato liviano con perfil delicado. Ideal para un look clásico y luminoso de todos los días.',
    shape: FrameShape.ROUND,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.S,
    lensWidth: 47,
    bridgeWidth: 20,
    templeLength: 138,
    frameWidth: 122,
    basePrice: 98900,
    model3dUrl: null,
    variants: buildVariants('VIS-ROU-001', 'aurora', [
      ['NEGRO', 42],
      ['CAREY', 28],
      ['TRANSPARENTE', 35],
    ]),
  },
  {
    slug: 'luna',
    name: 'Luna',
    description:
      'Aro redondo de metal con varillas finas y terminaciones suaves. Un diseño sobrio que acompaña cualquier rostro.',
    shape: FrameShape.ROUND,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.M,
    lensWidth: 50,
    bridgeWidth: 20,
    templeLength: 140,
    frameWidth: 128,
    basePrice: 129900,
    model3dUrl: null,
    variants: buildVariants('VIS-ROU-002', 'luna', [
      ['DORADO', 30],
      ['PLATEADO', 24],
    ]),
  },
  {
    slug: 'brisa',
    name: 'Brisa',
    description:
      'Armazón redondo de titanio ultraliviano e hipoalergénico. Casi no se siente puesto y resiste el uso diario.',
    shape: FrameShape.ROUND,
    material: FrameMaterial.TITANIUM,
    frameSize: FrameSize.S,
    lensWidth: 48,
    bridgeWidth: 19,
    templeLength: 140,
    frameWidth: 123,
    basePrice: 239900,
    model3dUrl: null,
    variants: buildVariants('VIS-ROU-003', 'brisa', [
      ['PLATEADO', 18],
      ['GRIS_HUMO', 22],
      ['AZUL_MARINO', 15],
    ]),
  },
  {
    slug: 'cuadro-urbano',
    name: 'Cuadro Urbano',
    description:
      'Frente cuadrado de acetato grueso con presencia y carácter. Pensado para quienes buscan un estilo audaz.',
    shape: FrameShape.SQUARE,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.L,
    lensWidth: 55,
    bridgeWidth: 18,
    templeLength: 148,
    frameWidth: 137,
    basePrice: 149900,
    model3dUrl: null,
    variants: buildVariants('VIS-SQU-004', 'cuadro-urbano', [
      ['NEGRO', 55],
      ['CAREY', 40],
      ['VERDE_OLIVA', 8],
    ]),
  },
  {
    slug: 'bruma',
    name: 'Bruma',
    description:
      'Armazón cuadrado de metal con doble puente y líneas limpias. Combina bien con looks formales e informales.',
    shape: FrameShape.SQUARE,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.M,
    lensWidth: 52,
    bridgeWidth: 18,
    templeLength: 142,
    frameWidth: 130,
    basePrice: 139900,
    model3dUrl: null,
    variants: buildVariants('VIS-SQU-005', 'bruma', [
      ['NEGRO', 33],
      ['PLATEADO', 27],
    ]),
  },
  {
    slug: 'onix',
    name: 'Ónix',
    description:
      'Armazón cuadrado de titanio de gran tamaño con acabado mate. Resistente, flexible y de una elegancia discreta.',
    shape: FrameShape.SQUARE,
    material: FrameMaterial.TITANIUM,
    frameSize: FrameSize.L,
    lensWidth: 56,
    bridgeWidth: 18,
    templeLength: 150,
    frameWidth: 140,
    basePrice: 329900,
    model3dUrl: null,
    variants: buildVariants('VIS-SQU-006', 'onix', [
      ['NEGRO', 20],
      ['GRIS_HUMO', 16],
      ['AZUL_MARINO', 5],
    ]),
  },
  {
    slug: 'horizonte',
    name: 'Horizonte',
    description:
      'Armazón rectangular de acetato con líneas horizontales marcadas. Un clásico versátil para la oficina y el día a día.',
    shape: FrameShape.RECTANGLE,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.M,
    lensWidth: 52,
    bridgeWidth: 17,
    templeLength: 145,
    frameWidth: 130,
    basePrice: 119900,
    model3dUrl: null,
    variants: buildVariants('VIS-REC-007', 'horizonte', [
      ['NEGRO', 48],
      ['AZUL_MARINO', 36],
      ['CAREY', 25],
      ['GRIS_HUMO', 0],
    ]),
  },
  {
    slug: 'estudio',
    name: 'Estudio',
    description:
      'Rectangular de metal con aro fino y puente alto. Aporta un aire intelectual y moderno.',
    shape: FrameShape.RECTANGLE,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.L,
    lensWidth: 54,
    bridgeWidth: 17,
    templeLength: 148,
    frameWidth: 134,
    basePrice: 159900,
    model3dUrl: null,
    variants: buildVariants('VIS-REC-008', 'estudio', [
      ['PLATEADO', 22],
      ['NEGRO', 31],
    ]),
  },
  {
    slug: 'pluma',
    name: 'Pluma',
    description:
      'Armazón rectangular de titanio con peso mínimo y varillas flexibles. Pensado para usar todo el día sin molestias.',
    shape: FrameShape.RECTANGLE,
    material: FrameMaterial.TITANIUM,
    frameSize: FrameSize.M,
    lensWidth: 51,
    bridgeWidth: 18,
    templeLength: 143,
    frameWidth: 128,
    basePrice: 289900,
    model3dUrl: null,
    variants: buildVariants('VIS-REC-009', 'pluma', [
      ['PLATEADO', 17],
      ['DORADO', 19],
    ]),
  },
  {
    slug: 'vuelo',
    name: 'Vuelo',
    description:
      'Aviador de metal con doble puente y lentes amplios. Un estilo atemporal con aire aventurero.',
    shape: FrameShape.AVIATOR,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.L,
    lensWidth: 57,
    bridgeWidth: 16,
    templeLength: 149,
    frameWidth: 138,
    basePrice: 169900,
    model3dUrl: null,
    variants: buildVariants('VIS-AVI-010', 'vuelo', [
      ['DORADO', 45],
      ['PLATEADO', 38],
      ['NEGRO', 21],
    ]),
  },
  {
    slug: 'cielo-alto',
    name: 'Cielo Alto',
    description:
      'Aviador de titanio con acabado satinado y almohadillas ajustables. Liviano, durable y con mucho estilo.',
    shape: FrameShape.AVIATOR,
    material: FrameMaterial.TITANIUM,
    frameSize: FrameSize.M,
    lensWidth: 53,
    bridgeWidth: 17,
    templeLength: 142,
    frameWidth: 132,
    basePrice: 349900,
    model3dUrl: null,
    variants: buildVariants('VIS-AVI-011', 'cielo-alto', [
      ['DORADO', 15],
      ['PLATEADO', 24],
      ['NEGRO', 10],
    ]),
  },
  {
    slug: 'dalia',
    name: 'Dalia',
    description:
      'Ojo de gato de acetato con puntas elevadas y colores suaves. Un toque femenino y sofisticado.',
    shape: FrameShape.CAT_EYE,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.M,
    lensWidth: 51,
    bridgeWidth: 19,
    templeLength: 142,
    frameWidth: 129,
    basePrice: 134900,
    model3dUrl: null,
    variants: buildVariants('VIS-CAT-012', 'dalia', [
      ['ROSA_NUDE', 36],
      ['CAREY', 44],
      ['BORDO', 29],
    ]),
  },
  {
    slug: 'mariposa',
    name: 'Mariposa',
    description:
      'Ojo de gato de metal con frente delicado y varillas finas. Liviano y fácil de combinar.',
    shape: FrameShape.CAT_EYE,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.S,
    lensWidth: 48,
    bridgeWidth: 18,
    templeLength: 138,
    frameWidth: 122,
    basePrice: 124900,
    model3dUrl: null,
    variants: buildVariants('VIS-CAT-013', 'mariposa', [
      ['DORADO', 26],
      ['PLATEADO', 19],
    ]),
  },
  {
    slug: 'selva',
    name: 'Selva',
    description:
      'Ojo de gato de acetato en tamaño grande con tonos profundos. Una opción de carácter para quienes quieren destacar.',
    shape: FrameShape.CAT_EYE,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.L,
    lensWidth: 55,
    bridgeWidth: 18,
    templeLength: 147,
    frameWidth: 137,
    basePrice: 154900,
    model3dUrl: null,
    variants: buildVariants('VIS-CAT-014', 'selva', [
      ['VERDE_OLIVA', 23],
      ['NEGRO', 52],
      ['CAREY', 3],
    ]),
  },
  {
    slug: 'niebla',
    name: 'Niebla',
    description:
      'Armazón oval de acetato liviano con bordes redondeados. Suave en el rostro y muy cómodo.',
    shape: FrameShape.OVAL,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.S,
    lensWidth: 46,
    bridgeWidth: 21,
    templeLength: 136,
    frameWidth: 121,
    basePrice: 94900,
    model3dUrl: null,
    variants: buildVariants('VIS-OVA-015', 'niebla', [
      ['TRANSPARENTE', 60],
      ['ROSA_NUDE', 34],
      ['GRIS_HUMO', 41],
    ]),
  },
  {
    slug: 'olivo',
    name: 'Olivo',
    description:
      'Oval de metal con aro fino y acabado brillante. Un diseño simple que se adapta a cualquier ocasión.',
    shape: FrameShape.OVAL,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.M,
    lensWidth: 50,
    bridgeWidth: 19,
    templeLength: 140,
    frameWidth: 127,
    basePrice: 114900,
    model3dUrl: null,
    variants: buildVariants('VIS-OVA-016', 'olivo', [
      ['DORADO', 21],
      ['COBRE', 17],
    ]),
  },
  {
    slug: 'cobre',
    name: 'Cobre',
    description:
      'Armazón oval de titanio grande con tonos cálidos. Combina resistencia, ligereza y un acabado artesanal.',
    shape: FrameShape.OVAL,
    material: FrameMaterial.TITANIUM,
    frameSize: FrameSize.L,
    lensWidth: 54,
    bridgeWidth: 19,
    templeLength: 147,
    frameWidth: 136,
    basePrice: 259900,
    model3dUrl: null,
    variants: buildVariants('VIS-OVA-017', 'cobre', [
      ['COBRE', 16],
      ['PLATEADO', 18],
      ['NEGRO', 25],
    ]),
  },
  {
    slug: 'trigal',
    name: 'Trigal',
    description:
      'Rectangular de acetato en tamaño chico, con frente fino y varillas curvas. Ideal para rostros pequeños.',
    shape: FrameShape.RECTANGLE,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.S,
    lensWidth: 49,
    bridgeWidth: 17,
    templeLength: 138,
    frameWidth: 123,
    basePrice: 104900,
    model3dUrl: null,
    variants: buildVariants('VIS-REC-018', 'trigal', [
      ['CAREY', 39],
      ['NEGRO', 50],
      ['AZUL_MARINO', 27],
      ['BORDO', 7],
    ]),
  },
  {
    slug: 'costa',
    name: 'Costa',
    description:
      'Aviador de metal en tamaño chico con lentes ligeramente caídos. Un estilo relajado, de verano.',
    shape: FrameShape.AVIATOR,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.S,
    lensWidth: 49,
    bridgeWidth: 17,
    templeLength: 139,
    frameWidth: 123,
    basePrice: 149900,
    model3dUrl: null,
    variants: buildVariants('VIS-AVI-019', 'costa', [
      ['DORADO', 0],
      ['PLATEADO', 0],
    ]),
  },
  {
    slug: 'tinta',
    name: 'Tinta',
    description:
      'Oval de titanio con varillas finas y puente ergonómico. Sobrio, liviano y pensado para durar.',
    shape: FrameShape.OVAL,
    material: FrameMaterial.TITANIUM,
    frameSize: FrameSize.M,
    lensWidth: 52,
    bridgeWidth: 19,
    templeLength: 143,
    frameWidth: 132,
    basePrice: 269900,
    model3dUrl: null,
    variants: buildVariants('VIS-OVA-020', 'tinta', [
      ['AZUL_MARINO', 19],
      ['NEGRO', 22],
    ]),
  },
];

export const SEED_COLLECTIONS: SeedCollectionData[] = [
  {
    slug: 'destacados',
    name: 'Destacados',
    description: 'Una selección de nuestros armazones preferidos, para empezar a probarte.',
    productSlugs: [
      'luna',
      'onix',
      'aurora',
      'cielo-alto',
      'dalia',
      'cuadro-urbano',
      'brisa',
      'vuelo',
    ],
  },
  {
    slug: 'novedades',
    name: 'Novedades',
    description: 'Los últimos modelos que llegaron a la óptica.',
    productSlugs: ['niebla', 'trigal', 'tinta', 'mariposa', 'selva', 'olivo'],
  },
  {
    slug: 'titanio',
    name: 'Titanio',
    description: 'Armazones de titanio: livianos, resistentes e hipoalergénicos.',
    productSlugs: ['brisa', 'onix', 'pluma', 'cielo-alto', 'cobre', 'tinta'],
  },
];
