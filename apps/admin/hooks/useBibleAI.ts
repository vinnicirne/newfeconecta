import { useState, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';

interface Verse {
  number: number;
  text: string;
}

// Cache local (memória) de estudos IA para economizar requisições e dinheiro.
// Chave: book-chapter-verseNumber-version
const aiStudyCache = new Map<string, string>();

export function useBibleAI(selectedBookName: string, selectedChapter: number, selectedVersionName: string) {
  const [isStudying, setIsStudying] = useState(false);
  const [aiStudyResult, setAiStudyResult] = useState<string | null>(null);
  const [studyVerse, setStudyVerse] = useState<Verse | null>(null);
  const [aiOperational, setAiOperational] = useState(false);
  const studyRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    checkAIStatus();
    return () => studyRequest.current?.abort();
  }, []);

  async function checkAIStatus() {
    try {
      const res = await fetch('/api/ai/bible-study');
      const data = await res.json();
      setAiOperational(!!data.operational);
    } catch (err) {
      setAiOperational(false);
    }
  }

  const handleAIStudy = async (verse: Verse, chapterVerses: Verse[]) => {
    studyRequest.current?.abort();
    setStudyVerse(verse);
    setIsStudying(true);
    setAiStudyResult(null);

    const cacheKey = `${selectedBookName}-${selectedChapter}-${verse.number}-${selectedVersionName}`;
    
    if (aiStudyCache.has(cacheKey)) {
      setAiStudyResult(aiStudyCache.get(cacheKey) || null);
      setIsStudying(false);
      return;
    }

    const request = new AbortController();
    studyRequest.current = request;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      const res = await fetch('/api/ai/bible-study', {
        method: 'POST', 
        headers,
        signal: request.signal,
        body: JSON.stringify({ 
          verse: verse.text, 
          book: selectedBookName, 
          chapter: selectedChapter, 
          verseNumber: verse.number, 
          version: selectedVersionName,
          context: chapterVerses.filter(({ number }) => number !== verse.number && Math.abs(number - verse.number) <= 4),
        })
      });
      const data = await res.json();
      if (request.signal.aborted) return;
      
      if (!res.ok) throw new Error(data.details || data.error || "Falha na API");
      
      setAiStudyResult(data.study);
      aiStudyCache.set(cacheKey, data.study); // Salva no cache

    } catch (error) {
      if (request.signal.aborted) return;
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar a análise bíblica.");
      setStudyVerse(null);
    } finally {
      if (studyRequest.current === request) {
        studyRequest.current = null;
        if (!request.signal.aborted) setIsStudying(false);
      }
    }
  };

  const closeStudy = () => {
    studyRequest.current?.abort();
    studyRequest.current = null;
    setIsStudying(false);
    setStudyVerse(null);
    setAiStudyResult(null);
  };

  return {
    isStudying,
    aiStudyResult,
    studyVerse,
    aiOperational,
    handleAIStudy,
    closeStudy
  };
}
