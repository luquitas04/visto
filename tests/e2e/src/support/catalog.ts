import { api, bearer } from './api';
import { MIN_STOCK, PRODUCT_SLUG, RESTOCK_LEVEL } from './env';

export interface PurchasableVariant {
  productId: string;
  variantId: string;
}

interface AdminVariant {
  id: string;
  isActive: boolean;
  stock: number;
}

interface AdminProduct {
  variants: AdminVariant[];
}

async function getAdminProduct(adminToken: string, productId: string): Promise<AdminProduct> {
  const response = await api()
    .get(`/admin/products/${productId}`)
    .set('authorization', bearer(adminToken))
    .expect(200);
  return response.body as AdminProduct;
}

export async function findPurchasableVariant(adminToken: string): Promise<PurchasableVariant> {
  const publicProduct = await api().get(`/products/${PRODUCT_SLUG}`).expect(200);
  const productId = (publicProduct.body as { id: string }).id;
  const product = await getAdminProduct(adminToken, productId);
  const variant = product.variants
    .filter((candidate) => candidate.isActive)
    .sort((a, b) => b.stock - a.stock)[0];
  if (!variant) {
    throw new Error(`No active variant in product ${PRODUCT_SLUG}`);
  }
  if (variant.stock < MIN_STOCK) {
    await api()
      .patch(`/admin/products/${productId}/variants/${variant.id}`)
      .set('authorization', bearer(adminToken))
      .send({ stock: RESTOCK_LEVEL })
      .expect(200);
  }
  return { productId, variantId: variant.id };
}

export async function readStock(adminToken: string, target: PurchasableVariant): Promise<number> {
  const product = await getAdminProduct(adminToken, target.productId);
  const variant = product.variants.find((candidate) => candidate.id === target.variantId);
  if (!variant) {
    throw new Error(`Variant ${target.variantId} not found`);
  }
  return variant.stock;
}
