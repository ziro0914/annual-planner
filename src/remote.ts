import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Remote, Row } from './sync'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined

/** 설정값이 없으면 null. 그때는 이 기기에만 저장한다 */
export const supabase: SupabaseClient | null =
  url && key && import.meta.env.MODE !== 'preview' ? createClient(url.replace(/\/+$/, ''), key) : null

export const remoteFor = (db: SupabaseClient): Remote => ({
  async pull(after, limit) {
    const { data, error } = await db.from('items').select('kind,id,body,deleted,rev').gt('rev', after).order('rev').limit(limit)
    if (error) throw error
    return data as Row[]
  },
  async push(rows) {
    const { error } = await db.from('items').upsert(rows, { onConflict: 'user_id,kind,id' })
    if (error) throw error
  },
})
