import { supabase } from './supabase';

interface PushAudienceMember {
  profile_id: string;
  installation_count: number;
}

export async function getPushAudience(): Promise<PushAudienceMember[]> {
  const members: PushAudienceMember[] = [];
  const pageSize = 500;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase.rpc('get_push_audience')
      .order('profile_id').range(start, start + pageSize - 1).returns<PushAudienceMember[]>();
    if (error || !Array.isArray(data)) throw error || new Error('Invalid push audience');
    members.push(...data);
    if (data.length < pageSize) return members;
  }
}
