import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { BIBLE_BOOKS } from '@/lib/bible-data';

interface Verse {
  number: number;
  text: string;
}

type BibleText = { abbrev: string; name: string; chapters: string[][] }[];
const bibleCache = new Map<string, Promise<BibleText>>();

// Utilitário para IndexedDB (Cache Offline de Elite)
const getDB = () => {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('BibleCache', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('versions');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Cache da Bíblia indisponível'));
  });
};

const saveToOffline = async (id: string, data: any) => {
  try {
    const db = await getDB();
    const tx = db.transaction('versions', 'readwrite');
    tx.objectStore('versions').put(data, id);
    db.close();
  } catch (e) { console.error("DB Save Error:", e); }
};

const getFromOffline = async (id: string) => {
  try {
    const db = await getDB();
    return new Promise<unknown>((resolve) => {
      const tx = db.transaction('versions', 'readonly');
      const req = tx.objectStore('versions').get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      db.close();
    });
  } catch (e) { return null; }
};

export function loadBibleVersion(id: string): Promise<BibleText> {
  const cached = bibleCache.get(id);
  if (cached) return cached;
  const pending = (async () => {
    const offline = await getFromOffline(id);
    if (Array.isArray(offline)) return offline as BibleText;
    const response = await fetch(`/bible/${id}.json`, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('Tradução indisponível');
    const data: BibleText = await response.json();
    void saveToOffline(id, data);
    return data;
  })().catch(error => {
    bibleCache.delete(id);
    throw error;
  });
  bibleCache.set(id, pending);
  return pending;
}

export function useBibleChapter(selectedBook: string, selectedChapter: number, selectedVersion: any, selectedBookName: string) {
  const [verses, setVerses] = useState<Verse[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    
    async function fetchChapter() {
      try {
        setLoading(true);
        const book = BIBLE_BOOKS.find(b => b.abbrev === selectedBook);
        if (!book) return null;

        const translation = await loadBibleVersion(selectedVersion.id);
        const bookData = translation.find(b => b.abbrev === selectedBook || b.name === selectedBookName);
        if (bookData && bookData.chapters[selectedChapter - 1]) {
          return bookData.chapters[selectedChapter - 1].map((v: string, index: number) => ({
            number: index + 1,
            text: v
          }));
        }
        return [];
      } catch (error) {
        console.error("Erro Crítico Bíblia:", error);
        if (!cancelled) toast.error("Erro ao carregar os manuscritos digitais.");
        return null;
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    async function loadData() {
      const data = await fetchChapter();
      if (!cancelled) setVerses(data ?? []);
    }
    
    loadData();
    
    return () => { cancelled = true; };
  }, [selectedBook, selectedChapter, selectedVersion, selectedBookName]);

  return { verses, loading };
}
