'use client';
import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { PublicData, Product } from '../../lib/shop/types';
import { cartKey, type CartItem } from '../../lib/shop/product-options';
export const money = (n: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(n);
export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Có lỗi xảy ra. Vui lòng thử lại.';
}
export async function api<T = unknown>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const start = performance.now();
  const r = await fetch('/api/store/' + path, {
    signal,
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (path === 'admin' && (r.status === 401 || r.status === 403)) {
    throw Object.assign(new Error('Phiên đã hết hạn hoặc quyền truy cập đã đổi.'), { code: 'session_expired' });
  }
  const d: unknown = await r.json();
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent('commo:api-timing', { detail: { duration: performance.now() - start } }));
  if (!r.ok) {
    const failure = d as { error?: string; code?: string; fieldErrors?: Record<string, string> } | null;
    throw Object.assign(new Error(failure?.error || 'Có lỗi xảy ra. Vui lòng thử lại.'), {
      code: failure?.code,
      fieldErrors: failure?.fieldErrors,
    });
  }
  return d as T;
}
export function track(name: string) {
  void api('event', { name, source: sessionStorage.getItem('mocvi-source') || 'direct' }).catch(() => {});
}
type ShopContext = {
  data: PublicData;
  cart: CartItem[];
  add: (p: Product, q?: number, optionIds?: string[], note?: string) => boolean;
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  toast: (text: string) => void;
  drawer: boolean;
  setDrawer: (b: boolean) => void;
};
const Context = createContext<ShopContext | null>(null);
export function useShop() {
  const shop = useContext(Context);
  if (!shop) throw new Error('useShop requires ShopProvider');
  return shop;
}

const subscribeHydration = () => () => {};
const emptyCart: CartItem[] = [];
function readCart(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const items: unknown = JSON.parse(localStorage.getItem('mocvi-cart') || '[]');
    if (Array.isArray(items))
      return items.filter(
        (i) =>
          i &&
          typeof i.id === 'string' &&
          Number.isInteger(i.quantity) &&
          i.quantity > 0 &&
          i.quantity <= 99 &&
          (!('optionIds' in i) ||
            (Array.isArray(i.optionIds) &&
              i.optionIds.length <= 100 &&
              i.optionIds.every((v: unknown) => typeof v === 'string'))) &&
          (!('note' in i) || (typeof i.note === 'string' && i.note.length <= 1000)),
      );
  } catch {
    /* Storage may be unavailable or contain a malformed cart. */
  }
  return [];
}

export function ShopProvider({ data, children }: { data: PublicData; children: React.ReactNode }) {
  const [items, setCart] = useState(readCart),
    [message, setMessage] = useState(''),
    [drawer, setDrawer] = useState(false);
  // Match the empty server snapshot until React finishes hydration.
  const ready = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
  const cart = ready ? items : emptyCart;
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('utm_source')) sessionStorage.setItem('mocvi-source', (q.get('utm_source') || '').slice(0, 100));
  }, []);
  useEffect(() => {
    if (ready) {
      try {
        localStorage.setItem('mocvi-cart', JSON.stringify(cart));
      } catch {
        /* Keep the cart in memory when storage is blocked. */
      }
    }
  }, [cart, ready]);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => setMessage(''), 3500);
      return () => clearTimeout(t);
    }
  }, [message]);
  const add = (p: Product, q = 1, optionIds: string[] = [], note = '') => {
    if (p.mode === 'quote' || !p.stock) {
      setMessage('Sản phẩm cần liên hệ tư vấn.');
      return false;
    }
    const total = cart.filter((i) => i.id === p.id).reduce((n, i) => n + i.quantity, 0);
    if (total + q > Math.min(p.stock, 99)) {
      setMessage('Số lượng trong giỏ đã đạt giới hạn tồn kho.');
      return false;
    }
    setCart((old) => {
      const item: CartItem = { id: p.id, quantity: q, optionIds: [...optionIds].sort(), note: note.trim() };
      const key = cartKey(item);
      const current = old.find((i) => cartKey(i) === key);
      const other = old.filter((i) => i.id === p.id && cartKey(i) !== key).reduce((n, i) => n + i.quantity, 0);
      const quantity = Math.min(Math.max(0, p.stock - other), 99 - other, (current?.quantity || 0) + q);
      if (quantity < 1) return old;
      return current ? old.map((i) => (cartKey(i) === key ? { ...i, quantity } : i)) : [...old, { ...item, quantity }];
    });
    setMessage('Đã thêm ' + p.name + ' vào giỏ.');
    track('add_to_cart');
    return true;
  };
  return (
    <Context.Provider value={{ data, cart, setCart, add, toast: setMessage, drawer, setDrawer }}>
      {children}
      {message && (
        <div className="toast" role="status">
          ✓ {message}
        </div>
      )}
    </Context.Provider>
  );
}
