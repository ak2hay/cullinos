import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { isErpNavPathAllowed } from '@cullinos/shared';
import { useAuthStore } from '@/stores/auth';

const WS_URL = import.meta.env.VITE_WS_URL ?? 'http://localhost:3000';
// The API also emits "order:*" duplicates of these; listening to one spelling avoids double refetches.
const ORDER_EVENTS = ['order.created', 'order.updated', 'order.ready'];

/** Refetch every ['orders', …] query as soon as the API reports an order change for the
 *  selected outlet, instead of waiting for the 15–20 s poll. Polling stays as the fallback. */
export function useOrderLiveUpdates() {
  const queryClient = useQueryClient();
  const outletId = useAuthStore((s) => s.selectedOutletId);
  const accessToken = useAuthStore((s) => s.accessToken);
  const allowed = useAuthStore((s) => isErpNavPathAllowed(s.permissions, '/orders'));

  useEffect(() => {
    if (!outletId || !accessToken || !allowed) return;

    const socket = io(WS_URL, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
      auth: { token: accessToken },
      reconnectionDelay: 1500,
      reconnectionDelayMax: 15_000,
    });

    // A bulk status change fires one event per order: coalesce them into one refetch.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => queryClient.invalidateQueries({ queryKey: ['orders'] }), 300);
    };

    socket.on('connect', () => {
      socket.emit('join_outlet', outletId);
      refresh(); // catch up on anything missed while disconnected
    });
    for (const event of ORDER_EVENTS) socket.on(event, refresh);

    return () => {
      clearTimeout(timer);
      socket.disconnect();
    };
  }, [outletId, accessToken, allowed, queryClient]);
}
