import { useEffect } from 'react';
import useSWR from 'swr';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import type { Activity } from '@/lib/notification-activity';

export interface NotificationItem extends Activity {
  id: string;
  is_read: boolean;
  created_at: string;
  sender?: { full_name: string | null; username: string | null; avatar_url: string | null } | null;
}

const fields = 'id, type, sender_id, post_id, story_id, title, content, metadata, is_read, created_at, sender:profiles!notifications_sender_id_fkey(full_name, username, avatar_url)';

export function withActivitySender(notification: NotificationItem): Activity {
  return {
    ...notification,
    sender_name: notification.sender?.full_name,
    sender_username: notification.sender?.username,
  };
}

export async function readNotification(id: string, userId: string) {
  const { data, error } = await supabase.from('notifications').select(fields)
    .eq('id', id).eq('recipient_id', userId).maybeSingle<NotificationItem>();
  if (error) throw error;
  return data;
}

export async function markNotificationRead(id: string, userId: string) {
  const { error } = await supabase.from('notifications')
    .update({ is_read: true, opened_at: new Date().toISOString() })
    .eq('recipient_id', userId).eq('id', id).eq('is_read', false);
  if (error) throw error;
}

async function fetchNotifications([, userId, limit, unreadOnly]: [string, string, number, boolean]) {
  const query = supabase.from('notifications').select(fields).eq('recipient_id', userId);
  if (unreadOnly) query.eq('is_read', false);
  const { data, error } = await query.order('created_at', { ascending: false })
    .order('id', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data || []) as unknown as NotificationItem[];
}

export function useNotifications(userId: string | null, limit: number, unreadOnly: boolean) {
  const { data, mutate, error, isLoading, isValidating } = useSWR(
    userId ? ['notifications', userId, limit, unreadOnly] : null,
    fetchNotifications,
    { dedupingInterval: 60_000 },
  );

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const channel = supabase.channel(`activity-list-${userId}-${limit}-${crypto.randomUUID()}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}`,
      }, (change) => {
        if (change.eventType === 'INSERT' && typeof change.new.id === 'string') {
          void readNotification(change.new.id, userId).then((item) => {
            if (item && active && (!unreadOnly || !item.is_read)) void mutate(items =>
              [item, ...(items || []).filter(other => other.id !== item.id)].slice(0, limit), false);
          }).catch(() => { if (active) void mutate(); });
        } else if (change.eventType === 'UPDATE') {
          void mutate(items => unreadOnly && change.new.is_read
            ? items?.filter(item => item.id !== change.new.id)
            : items?.map(item => item.id === change.new.id ? { ...item, is_read: change.new.is_read } : item), false);
        }
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'notifications' }, (change) => {
        void mutate(items => items?.filter(item => item.id !== change.old.id), false);
      })
      .subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [userId, limit, unreadOnly, mutate]);

  const markAsRead = async (id: string) => {
    if (!userId) return;
    try {
      await markNotificationRead(id, userId);
      await mutate(items => unreadOnly ? items?.filter(item => item.id !== id)
        : items?.map(item => item.id === id ? { ...item, is_read: true } : item), false);
    } catch {
      toast.error('Não foi possível marcar a notificação como lida.');
    }
  };

  const markAllAsRead = async () => {
    if (!userId) return;
    try {
      const { error } = await supabase.from('notifications').update({ is_read: true })
        .eq('recipient_id', userId).eq('is_read', false);
      if (error) throw error;
      await mutate();
    } catch {
      toast.error('Não foi possível marcar todas como lidas.');
    }
  };

  const deleteNotification = async (id: string) => {
    if (!userId) return;
    try {
      const { error } = await supabase.from('notifications').delete().eq('recipient_id', userId).eq('id', id);
      if (error) throw error;
      await mutate(items => items?.filter(item => item.id !== id), false);
    } catch {
      toast.error('Não foi possível excluir a notificação.');
    }
  };

  const clearHistory = async () => {
    if (!userId) return;
    try {
      const { error } = await supabase.from('notifications').delete().eq('recipient_id', userId);
      if (error) throw error;
      await mutate([], false);
      toast.success('Histórico limpo.');
    } catch {
      toast.error('Não foi possível limpar o histórico.');
    }
  };

  return { notifications: data ?? [], isLoading, isValidating, error, markAsRead, markAllAsRead, deleteNotification, clearHistory, refresh: mutate };
}
