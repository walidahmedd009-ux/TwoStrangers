import { createClient } from '@supabase/supabase-js';

// Paste your Supabase Project URL here (use the base project URL without "/rest/v1/")
const SUPABASE_URL = 'https://huiedsfxvyhyxgsxagut.supabase.co';

// Paste your Supabase Publishable (public) key here
const SUPABASE_PUBLIC_KEY = 'sb_publishable_DkCGBxkqNh0svNqaUFGmmQ_kGn1JInp';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
