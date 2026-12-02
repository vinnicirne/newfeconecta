import { MetadataRoute } from 'next';
import { supabase } from '@/lib/supabase';
import { SITE_URL } from '@/lib/seo';
import { bibleChapterPath, bibleVersePath, parseBibleReference, publicBibleBooks } from '@/lib/public-bible';
import { bibleStudies, dailyBibleReferences } from '@/lib/public-bible-studies';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_URL;
  const biblePaths = publicBibleBooks.flatMap((book) => [
    `/biblia/${book.slug}`,
    ...Array.from({ length: book.chapters }, (_, index) => bibleChapterPath(book, index + 1)),
  ]);
  const featuredVerses = dailyBibleReferences.flatMap((reference) => {
    const reading = parseBibleReference(reference);
    if (!reading || reading.firstVerse === null) return [];
    return [bibleVersePath(reading.book, reading.chapter, reading.firstVerse)];
  });
  const routes = [
    '', '/about', '/terms', '/privacy', '/biblia', '/versiculo', '/biblia/estudos',
    ...biblePaths,
    ...featuredVerses,
    ...bibleStudies.map(({ slug }) => `/biblia/estudos/${slug}`),
  ].map((route) => ({ url: `${baseUrl}${route}` }));

  try {
    const pageSize = 1000;
    const postRoutes: MetadataRoute.Sitemap = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data: posts, error } = await supabase
        .from('posts')
        .select('id, created_at')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const post of posts || []) {
        postRoutes.push({
          url: `${baseUrl}/post/${post.id}`,
          lastModified: new Date(post.created_at),
        });
      }
      if (!posts || posts.length < pageSize) break;
    }

    return [...routes, ...postRoutes];
  } catch (err) {
    console.error('Erro ao gerar sitemap:', err);
    return routes;
  }
}
