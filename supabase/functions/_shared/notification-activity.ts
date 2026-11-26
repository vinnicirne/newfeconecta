export interface Activity {
  id?: string;
  type?: string | null;
  sender_id?: string | null;
  sender_name?: string | null;
  sender_username?: string | null;
  post_id?: string | null;
  story_id?: string | null;
  title?: string | null;
  content?: string | null;
  link?: string | null;
  url?: string | null;
  metadata?: Record<string, unknown> | null;
}

export const activityUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const defaultOrigin = 'https://newfeconecta.vercel.app';

function uuid(value: unknown) {
  return typeof value === 'string' && activityUuid.test(value) ? value : null;
}

function segment(value: unknown) {
  return typeof value === 'string' && /^[a-z0-9_.-]+$/i.test(value) && !/^\.+$/.test(value)
    ? encodeURIComponent(value) : null;
}

export function safeActivityLink(value: unknown, origin = defaultOrigin): string | null {
  if (typeof value !== 'string' || !value.trim() || /^[\/\\]{2}/.test(value.trim())) return null;
  if (!value.trim().startsWith('/') && !/^https?:\/\//i.test(value.trim())) return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== new URL(origin).origin && url.origin !== defaultOrigin) return null;
    const path = url.pathname.replace(/\/$/, '') || '/';
    if (/^\/(?:api|_next)(?:\/|$)/i.test(path)) return null;
    if (path === '/notificacoes') return '/notifications';
    const legacyStory = path.match(/^\/(?:story|status|stories)\/([^/]+)$/);
    if (legacyStory && uuid(legacyStory[1])) return `/stories/${legacyStory[1]}`;
    if (path === '/feed' || path === '/') {
      const post = uuid(url.searchParams.get('post'));
      return post ? `/post/${post}` : '/';
    }
    return `${path}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function activityLink(activity: Activity, origin?: string): string | null {
  const meta = activity.metadata;
  const story = uuid(activity.story_id) || uuid(meta?.story_id);
  const post = uuid(activity.post_id) || uuid(meta?.post_id);
  const comment = uuid(meta?.comment_id);
  const sender = uuid(activity.sender_id);
  const username = segment(activity.sender_username);
  const room = uuid(meta?.room_id);
  const church = segment(meta?.church_slug);
  const explicit = [activity.link, activity.url, meta?.link, meta?.url]
    .map((value) => safeActivityLink(value, origin)).find(Boolean);

  if (story) return `/stories/${story}`;
  if (activity.type === 'message' && sender) return `/messages?userId=${sender}`;
  if (activity.type === 'follow' && username) return `/profile/${username}`;
  if (activity.type === 'room_invite' || activity.type === 'new_room' || room) {
    return room ? `/room/${room}` : explicit || '/room';
  }
  if (activity.type === 'church_join_request' && church) return `/igreja/${church}/admin/membros`;
  if (activity.type === 'church_approved' && church) return `/igreja/${church}`;
  if (activity.type === 'church_rejected') return '/igreja';
  if (activity.type === 'church_group_request') {
    const group = segment(meta?.group_id);
    return church && group ? `/igreja/${church}/celula/${group}` : explicit || '/igreja';
  }
  if (activity.type === 'verse_day' || activity.type === 'bible') {
    const verse = meta?.bible_ref;
    return typeof verse === 'string' && verse ? `/bible?verse=${encodeURIComponent(verse)}` : explicit || '/bible';
  }
  if (explicit && explicit !== '/' && explicit !== '/notifications') {
    if (!post || !/^\/post\//.test(explicit) || (!comment && !['comment', 'mention'].includes(activity.type || ''))) return explicit;
  }
  if (post) {
    const target = comment ? `?activity=comments&comment=${comment}`
      : ['comment', 'mention'].includes(activity.type || '') ? '?activity=comments' : '';
    return `/post/${post}${target}`;
  }
  return explicit || null;
}

const labels: Record<string, string> = {
  like: 'curtiu sua publicação',
  comment: 'comentou na sua publicação',
  repost: 'republicou sua publicação',
  follow: 'começou a seguir você',
  mention: 'mencionou você',
  story_reaction: 'reagiu ao seu story',
  message: 'enviou uma mensagem',
  room_invite: 'convidou você para uma Sala de Guerra',
  new_room: 'abriu uma Sala de Guerra',
  new_post: 'publicou no Feed',
  hashtag: 'publicou com uma hashtag que você segue',
  church_join_request: 'solicitou entrada na igreja',
  church_approved: 'aprovou sua entrada na igreja',
  church_group_request: 'solicitou entrada no grupo',
  dating_match: 'conectou com você no FéNamoro',
  dating_message: 'enviou uma mensagem no FéNamoro',
  dating_view: 'visitou seu perfil no FéNamoro',
};

export function describeActivity(activity: Activity) {
  const type = activity.type || '';
  const author = activity.sender_name?.trim() || activity.sender_username || 'Um membro';
  const content = activity.content?.trim().replace(/\s+/g, ' ').slice(0, 200) || '';
  const reply = type === 'message' && activity.story_id;
  const action = reply ? 'respondeu ao seu story' : type === 'like' && /^curtiu seu comentário/i.test(content)
    ? 'curtiu seu comentário' : Object.hasOwn(labels, type) ? labels[type] : undefined;
  const title = action ? `${author} ${action}.`
    : activity.title?.trim() || ({ verse_day: 'Palavra de hoje', bible: 'Bíblia', broadcast: 'Comunicado', church_rejected: 'Solicitação de entrada recusada' }[type] ?? 'FéConecta');
  let excerpt = content;
  if (type === 'like' || type === 'follow' || type === 'repost' || content.toLowerCase() === title.toLowerCase()) excerpt = '';
  if (type === 'story_reaction') {
    excerpt = content.replace(/^(?:curtiu|reagiu ao) seu (?:status|story)\s*:?\s*/i, '');
  }
  if ((type === 'message' || type === 'dating_message') && /^https?:\/\/\S+$/i.test(content)) excerpt = 'Mídia anexada';
  return { title, excerpt };
}

export const pushPreferences: Record<string, string> = {
  like: 'notify_likes', story_reaction: 'notify_likes', comment: 'notify_comments',
  follow: 'notify_follows', new_post: 'notify_follows', new_room: 'notify_follows',
  repost: 'notify_reposts', mention: 'notify_mentions', hashtag: 'notify_hashtags',
};
