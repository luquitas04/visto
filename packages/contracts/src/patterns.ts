export const AUTH_PATTERNS = {
  REGISTER: 'auth.register',
  LOGIN: 'auth.login',
  REFRESH: 'auth.refresh',
  LOGOUT: 'auth.logout',
  GET_PROFILE: 'auth.get-profile',
  UPDATE_PROFILE: 'auth.update-profile',
} as const;

export const CATALOG_PATTERNS = {
  LIST_PRODUCTS: 'catalog.list-products',
  GET_PRODUCT: 'catalog.get-product',
  GET_COLLECTION: 'catalog.get-collection',
  CREATE_PRODUCT: 'catalog.create-product',
  UPDATE_PRODUCT: 'catalog.update-product',
  DELETE_PRODUCT: 'catalog.delete-product',
  GET_VARIANTS: 'catalog.get-variants',
  RESERVE_STOCK: 'catalog.reserve-stock',
  RELEASE_STOCK: 'catalog.release-stock',
  CONFIRM_STOCK: 'catalog.confirm-stock',
} as const;

export const CART_PATTERNS = {
  GET: 'cart.get',
  ADD_ITEM: 'cart.add-item',
  UPDATE_ITEM: 'cart.update-item',
  REMOVE_ITEM: 'cart.remove-item',
  CLEAR: 'cart.clear',
  GET_WISHLIST: 'cart.get-wishlist',
  ADD_WISHLIST_ITEM: 'cart.add-wishlist-item',
  REMOVE_WISHLIST_ITEM: 'cart.remove-wishlist-item',
} as const;

export const ORDER_PATTERNS = {
  CREATE: 'order.create',
  LIST_MINE: 'order.list-mine',
  GET_MINE: 'order.get-mine',
  LIST_ALL: 'order.list-all',
  UPDATE_STATUS: 'order.update-status',
} as const;

export const PAYMENT_PATTERNS = {
  CREATE_CHECKOUT_SESSION: 'payment.create-checkout-session',
  HANDLE_WEBHOOK: 'payment.handle-webhook',
} as const;

export const PATTERNS = {
  AUTH: AUTH_PATTERNS,
  CATALOG: CATALOG_PATTERNS,
  CART: CART_PATTERNS,
  ORDER: ORDER_PATTERNS,
  PAYMENT: PAYMENT_PATTERNS,
} as const;
